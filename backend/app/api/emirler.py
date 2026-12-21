"""Serbest al / sat, pozisyonlar ve işlem geçmişi (UC-54 · FR-035, FR-036, FR-129 · NFR-012).

Akış: emir verilir → 'bekliyor' → ertesi işlem günü kapanış fiyatı gelince gerçekleşir (app.emir.gerceklestir).
Emir verilirken nakit ve miktar, bekleyen emirler düşülerek kontrol edilir; tahmini maliyet son kapanışla gösterilir.
"""
import uuid
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.core.guvenlik import simdi
from app.core.veritabani import oturum_al
from app.emir import hesap
from app.modeller import Emir, Islem, Kullanici, PortfoyEvreni, Pozisyon, Uygulama, Varlik

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}', tags=['al-sat'])

YON = {'al': 'buy', 'sat': 'sell'}
YON_TR = {v: k for k, v in YON.items()}
DURUM_TR = {'pending': 'bekliyor', 'executed': 'gerçekleşti', 'cancelled': 'iptal', 'rejected': 'reddedildi'}
TUR_TR = {'manual': 'manuel', 'applied': 'öneri', 'edited': 'düzenlendi'}


# ── Şemalar ───────────────────────────────────────────────────────────────────
class EmirIstegi(BaseModel):
    varlik: str = Field(examples=['THYAO'])
    yon: Literal['al', 'sat']
    tutar: Decimal | None = Field(None, gt=0, le=Decimal('1000000'), description='Alışta harcanacak TL (maliyet dahil)')
    miktar: Decimal | None = Field(None, gt=0, description='Satışta satılacak miktar')

    @model_validator(mode='after')
    def _bir_alan(self):
        if self.yon == 'al' and (self.tutar is None or self.miktar is not None):
            raise ValueError('Alış emrinde yalnız "tutar" (TL) verilir')
        if self.yon == 'sat' and (self.miktar is None or self.tutar is not None):
            raise ValueError('Satış emrinde yalnız "miktar" verilir')
        return self


class Tahmin(BaseModel):
    son_fiyat: Decimal
    son_fiyat_gunu: date
    tahmini_miktar: Decimal | None = None     # alış
    tahmini_tutar: Decimal | None = None      # satış (eline geçecek)
    tahmini_maliyet: Decimal
    gerceklesme: str = 'Ertesi işlem günü kapanış fiyatıyla (fiyat değişebilir)'
    tahmini_gun: date


class EmirYaniti(BaseModel):
    id: uuid.UUID
    varlik: str
    yon: str
    tutar: Decimal | None
    miktar: Decimal | None
    durum: str
    verildi: datetime
    gerceklesme_gunu: date | None
    red_nedeni: str | None
    tahmin: Tahmin | None = None


class PozisyonYaniti(BaseModel):
    varlik: str
    ad: str
    tur: str                    # stock | gold | silver | fx | commodity | crypto | index (dağılım halkası için)
    miktar: Decimal
    ort_maliyet: Decimal | None
    son_fiyat: Decimal | None
    son_fiyat_gunu: date | None
    deger: Decimal | None
    kar_zarar: Decimal | None
    kar_zarar_yuzde: float | None
    agirlik: float | None


class PozisyonlarYaniti(BaseModel):
    nakit: Decimal
    kullanilabilir_nakit: Decimal
    toplam_deger: Decimal
    pozisyonlar: list[PozisyonYaniti]


class IslemSatiri(BaseModel):
    varlik: str
    yon: str
    miktar: Decimal
    fiyat: Decimal
    komisyon: Decimal
    kayma: Decimal


class IslemGecmisi(BaseModel):
    id: uuid.UUID
    tur: str                    # manuel | öneri | düzenlendi (FR-129: manuel etiketi)
    gun: date
    onay: datetime
    deger_oncesi: Decimal
    maliyet: Decimal
    eski_agirliklar: dict
    yeni_agirliklar: dict
    islemler: list[IslemSatiri]


def _sonraki_is_gunu(g: date) -> date:
    g += timedelta(days=1)
    while g.weekday() >= 5:
        g += timedelta(days=1)
    return g


def _yanit(e: Emir, sembol: str, tahmin: Tahmin | None = None) -> EmirYaniti:
    return EmirYaniti(id=e.id, varlik=sembol, yon=YON_TR[e.side], tutar=e.amount_try, miktar=e.quantity,
                      durum=DURUM_TR[e.status], verildi=e.created_at, gerceklesme_gunu=e.executed_on,
                      red_nedeni=e.reject_reason, tahmin=tahmin)


# ── Uç noktalar ───────────────────────────────────────────────────────────────
@router.post('/emirler', response_model=EmirYaniti, status_code=status.HTTP_201_CREATED,
             summary='Al / sat emri ver (FR-129, t+1 kapanış — FR-035)')
async def emir_ver(portfoy_id: uuid.UUID, istek: EmirIstegi, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    if p.kind != 'virtual':
        raise HTTPException(422, 'Al / sat yalnız sanal portföyde yapılır')
    sembol = istek.varlik.strip().upper()
    v = await db.scalar(select(Varlik).join(PortfoyEvreni, PortfoyEvreni.asset_id == Varlik.id)
                        .where(PortfoyEvreni.portfolio_id == p.id, Varlik.symbol == sembol))
    if v is None or not v.tradable:
        raise HTTPException(422, {'mesaj': 'Bu varlık portföyün yatırım evreninde değil', 'varlik': sembol})
    fiyat = (await hesap.son_fiyatlar(db, [v.id])).get(v.id)
    if fiyat is None:
        raise HTTPException(409, 'Bu varlığın fiyatı henüz yok; emir verilemez')

    nakit, eldeki = await hesap.kullanilabilir(db, p.id, p.cash)
    gun, son, _ = fiyat
    if istek.yon == 'al':
        if istek.tutar < hesap.EN_AZ_TUTAR:
            raise HTTPException(422, 'Alış tutarı en az 10 TL olmalı')
        if istek.tutar > nakit:
            raise HTTPException(422, {'mesaj': 'Yetersiz nakit', 'kullanilabilir_nakit': str(nakit)})
        s = hesap.alis(istek.tutar, son)
        tahmin = Tahmin(son_fiyat=son, son_fiyat_gunu=gun, tahmini_miktar=s.miktar, tahmini_maliyet=s.maliyet,
                        tahmini_gun=_sonraki_is_gunu(hesap.bugun()))
    else:
        var = eldeki.get(v.id, Decimal('0'))
        if istek.miktar > var:
            raise HTTPException(422, {'mesaj': 'Yetersiz miktar', 'satilabilir': str(var)})
        s = hesap.satis(istek.miktar, son)
        tahmin = Tahmin(son_fiyat=son, son_fiyat_gunu=gun, tahmini_tutar=s.nakit_degisimi, tahmini_maliyet=s.maliyet,
                        tahmini_gun=_sonraki_is_gunu(hesap.bugun()))

    e = Emir(portfolio_id=p.id, asset_id=v.id, side=YON[istek.yon], amount_try=istek.tutar,
             quantity=istek.miktar, order_date=hesap.bugun())
    db.add(e)
    await db.commit()
    await db.refresh(e)
    return _yanit(e, sembol, tahmin)


@router.get('/emirler', response_model=list[EmirYaniti], summary='Emirler, yeniden eskiye')
async def emirler(portfoy_id: uuid.UUID, durum: Literal['bekliyor', 'tumu'] = 'tumu',
                  k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    q = select(Emir, Varlik.symbol).join(Varlik, Varlik.id == Emir.asset_id).where(Emir.portfolio_id == p.id)
    if durum == 'bekliyor':
        q = q.where(Emir.status == 'pending')
    rows = await db.execute(q.order_by(Emir.created_at.desc()))
    return [_yanit(e, s) for e, s in rows]


@router.delete('/emirler/{emir_id}', status_code=status.HTTP_204_NO_CONTENT, summary='Bekleyen emri iptal et')
async def emir_iptal(portfoy_id: uuid.UUID, emir_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                     db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    e = await db.get(Emir, emir_id, with_for_update=True)
    if e is None or e.portfolio_id != p.id:
        raise HTTPException(404, 'Emir bulunamadı')
    if e.status != 'pending':
        raise HTTPException(409, f'Bu emir artık iptal edilemez ({DURUM_TR[e.status]})')
    e.status, e.closed_at = 'cancelled', simdi()
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get('/pozisyonlar', response_model=PozisyonlarYaniti, summary='Varlıklar, değerleri ve kâr/zarar')
async def pozisyonlar(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                      db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    rows = (await db.execute(select(Pozisyon, Varlik).join(Varlik, Varlik.id == Pozisyon.asset_id)
                             .where(Pozisyon.portfolio_id == p.id).order_by(Varlik.symbol))).all()
    fiyat = await hesap.son_fiyatlar(db, [x.Pozisyon.asset_id for x in rows])
    nakit_serbest, _ = await hesap.kullanilabilir(db, p.id, p.cash)
    liste, toplam = [], p.cash
    for poz, v in rows:
        f = fiyat.get(v.id)
        deger = (poz.quantity * f[1]).quantize(hesap.KURUS) if f else None
        maliyet = poz.quantity * poz.avg_cost_try if poz.avg_cost_try else None
        kz = (deger - maliyet).quantize(hesap.KURUS) if deger is not None and maliyet else None
        liste.append(PozisyonYaniti(varlik=v.symbol, ad=v.name, tur=v.asset_type, miktar=poz.quantity, ort_maliyet=poz.avg_cost_try,
                                    son_fiyat=f[1] if f else None, son_fiyat_gunu=f[0] if f else None, deger=deger,
                                    kar_zarar=kz, kar_zarar_yuzde=round(float(kz / maliyet) * 100, 2) if kz is not None else None,
                                    agirlik=None))
        toplam += deger or 0
    for x in liste:
        x.agirlik = round(float(x.deger / toplam), 4) if x.deger is not None and toplam > 0 else None
    return PozisyonlarYaniti(nakit=p.cash, kullanilabilir_nakit=nakit_serbest, toplam_deger=toplam.quantize(hesap.KURUS),
                             pozisyonlar=liste)


@router.get('/islemler', response_model=list[IslemGecmisi], summary='İşlem geçmişi, yeniden eskiye (FR-036)')
async def islemler(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    uyg = list(await db.scalars(select(Uygulama).where(Uygulama.portfolio_id == p.id)
                                .order_by(Uygulama.executed_on.desc(), Uygulama.confirmed_at.desc())))
    satir = (await db.execute(select(Islem, Varlik.symbol).join(Varlik, Varlik.id == Islem.asset_id)
                              .where(Islem.rebalance_id.in_([u.id for u in uyg])))).all() if uyg else []
    grup: dict = {}
    for i, s in satir:
        grup.setdefault(i.rebalance_id, []).append(IslemSatiri(varlik=s, yon=YON_TR[i.side], miktar=i.quantity,
                                                               fiyat=i.price_try, komisyon=i.commission_try,
                                                               kayma=i.slippage_try))
    return [IslemGecmisi(id=u.id, tur=TUR_TR.get(u.kind, u.kind), gun=u.executed_on, onay=u.confirmed_at,
                         deger_oncesi=u.value_before_try, maliyet=u.total_cost_try, eski_agirliklar=u.old_weights,
                         yeni_agirliklar=u.new_weights, islemler=grup.get(u.id, [])) for u in uyg]
