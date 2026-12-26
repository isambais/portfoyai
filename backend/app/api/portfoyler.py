"""Sanal portföy uç noktaları (UC-12, UC-13 · FR-028 – FR-032 · NFR-012).

Her uç nokta giriş ister. Başka bir kullanıcının portföyüne erişim → 403 (NFR-012).
"""
import uuid
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.guvenlik import simdi
from app.core.veritabani import oturum_al
from app.emir.hesap import bugun
from app.modeller import Kullanici, NakitHareketi, Portfoy, PortfoyEvreni, SanalKart, Varlik
from app.portfoy.otomatik import sonraki_odeme

router = APIRouter(prefix='/api/v1/portfoyler', tags=['portföy'])

EN_AZ_SERMAYE = Decimal('1000')          # FR-029
EN_AZ_VARLIK = 2                          # FR-029
EN_FAZLA_EKLEME = Decimal('1000000')     # cash_movements CHECK


# ── Şemalar ───────────────────────────────────────────────────────────────────
class PortfoyIstegi(BaseModel):
    ad: str = Field(min_length=1, max_length=40, examples=['Ana portföy'])
    baslangic_sermayesi: Decimal = Field(examples=[100000])
    varliklar: list[str] = Field(examples=[['THYAO', 'XAU_G', 'USDTRY']])


class VarlikIstegi(BaseModel):
    varliklar: list[str] = Field(examples=[['THYAO', 'XAU_G', 'USDTRY', 'BIMAS']])


class AdIstegi(BaseModel):
    ad: str = Field(min_length=1, max_length=40)


class ParaIstegi(BaseModel):
    tutar: Decimal = Field(gt=0, le=EN_FAZLA_EKLEME, examples=[5000])


class OtomatikParaIstegi(BaseModel):
    tutar: Decimal = Field(gt=0, le=EN_FAZLA_EKLEME, examples=[2000])
    gun: int = Field(ge=1, le=28, description='Ayın kaçında (1–28: her ayda olan günler)', examples=[1])


class OtomatikPara(BaseModel):
    tutar: Decimal
    gun: int
    sonraki: date


class PortfoyOzeti(BaseModel):
    id: uuid.UUID
    ad: str
    tur: str                    # FR-039: her zaman etiketli (sanal / gerçek)
    nakit: Decimal
    baslangic_sermayesi: Decimal | None
    olusturma: datetime
    otomatik_para: OtomatikPara | None = None   # FR-032


class NakitHareketiYaniti(BaseModel):
    tur: str                    # baslangic | ekleme | otomatik_ekleme
    tutar: Decimal
    zaman: datetime
    kart: str | None = None     # v1.4: sanal kartla yüklendiyse kartın adı
    kart_id: uuid.UUID | None = None


TURLER = {'initial': 'baslangic', 'topup': 'ekleme', 'auto_topup': 'otomatik_ekleme',
          'transfer_in': 'aktarim_gelen', 'transfer_out': 'aktarim_giden'}


class PortfoyDetayi(PortfoyOzeti):
    varliklar: list[str]


def _ozet(p: Portfoy) -> PortfoyOzeti:
    plan = None
    if p.auto_topup_amount is not None and p.auto_topup_day and p.auto_topup_since:
        plan = OtomatikPara(tutar=p.auto_topup_amount, gun=p.auto_topup_day,
                            sonraki=sonraki_odeme(p.auto_topup_since, p.auto_topup_day, bugun()))
    return PortfoyOzeti(id=p.id, ad=p.name, tur='sanal' if p.kind == 'virtual' else 'gerçek', nakit=p.cash,
                        baslangic_sermayesi=p.initial_capital, olusturma=p.created_at, otomatik_para=plan)


async def _sahip_olunan(db: AsyncSession, portfoy_id: uuid.UUID, k: Kullanici) -> Portfoy:
    """Portföy yoksa 404, başkasınınsa 403 (NFR-012)."""
    p = await db.get(Portfoy, portfoy_id)
    if p is None or p.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Portföy bulunamadı')
    if p.user_id != k.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, 'Bu portföye erişim yetkiniz yok')
    return p


async def _detay(db: AsyncSession, p: Portfoy) -> PortfoyDetayi:
    semboller = await db.scalars(select(Varlik.symbol).join(PortfoyEvreni, PortfoyEvreni.asset_id == Varlik.id)
                                 .where(PortfoyEvreni.portfolio_id == p.id).order_by(Varlik.symbol))
    return PortfoyDetayi(**_ozet(p).model_dump(), varliklar=list(semboller))


# ── Uç noktalar ───────────────────────────────────────────────────────────────
@router.post('', response_model=PortfoyDetayi, status_code=status.HTTP_201_CREATED,
             summary='Sanal portföy oluştur (FR-028, FR-029)')
async def olustur(istek: PortfoyIstegi, k: Kullanici = Depends(aktif_kullanici),
                  db: AsyncSession = Depends(oturum_al)):
    eksik = []
    if istek.baslangic_sermayesi < EN_AZ_SERMAYE:
        eksik.append('başlangıç sermayesi en az 1.000 TL')
    semboller = sorted({s.strip().upper() for s in istek.varliklar})
    if len(semboller) < EN_AZ_VARLIK:
        eksik.append('en az 2 farklı varlık')
    if eksik:
        raise HTTPException(422, {'mesaj': 'Portföy kurala uymuyor', 'eksik': eksik})

    bulunan = (await db.scalars(select(Varlik).where(Varlik.symbol.in_(semboller), Varlik.tradable))).all()
    bilinmeyen = sorted(set(semboller) - {v.symbol for v in bulunan})
    if bilinmeyen:
        raise HTTPException(422, {'mesaj': 'Bilinmeyen ya da işlem görmeyen varlık', 'varliklar': bilinmeyen})

    p = Portfoy(user_id=k.id, name=istek.ad.strip(), kind='virtual',
                initial_capital=istek.baslangic_sermayesi, cash=istek.baslangic_sermayesi)
    db.add(p)
    await db.flush()
    db.add(NakitHareketi(portfolio_id=p.id, kind='initial', amount=istek.baslangic_sermayesi))
    db.add_all([PortfoyEvreni(portfolio_id=p.id, asset_id=v.id) for v in bulunan])
    await db.commit()
    await db.refresh(p)
    return await _detay(db, p)


@router.get('', response_model=list[PortfoyOzeti], summary='Portföylerim (FR-030)')
async def listele(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    sonuc = await db.scalars(select(Portfoy).where(Portfoy.user_id == k.id, Portfoy.deleted_at.is_(None))
                             .order_by(Portfoy.created_at))
    return [_ozet(p) for p in sonuc]


@router.get('/{portfoy_id}', response_model=PortfoyDetayi, summary='Portföy detayı')
async def detay(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                db: AsyncSession = Depends(oturum_al)):
    return await _detay(db, await _sahip_olunan(db, portfoy_id, k))


@router.patch('/{portfoy_id}', response_model=PortfoyDetayi, summary='Yeniden adlandır (FR-030)')
async def adlandir(portfoy_id: uuid.UUID, istek: AdIstegi, k: Kullanici = Depends(aktif_kullanici),
                   db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    p.name = istek.ad.strip()
    await db.commit()
    return await _detay(db, p)


@router.delete('/{portfoy_id}', status_code=status.HTTP_204_NO_CONTENT, summary='Sil (FR-030)')
async def sil(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    p.deleted_at = simdi()                    # yumuşak silme: geçmiş öneriler ve işlemler kaybolmaz
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post('/{portfoy_id}/para-ekle', response_model=PortfoyDetayi, summary='Sanal bakiyeye para ekle (FR-031)')
async def para_ekle(portfoy_id: uuid.UUID, istek: ParaIstegi, k: Kullanici = Depends(aktif_kullanici),
                    db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    p.cash += istek.tutar
    db.add(NakitHareketi(portfolio_id=p.id, kind='topup', amount=istek.tutar))
    await db.commit()
    return await _detay(db, p)


@router.put('/{portfoy_id}/otomatik-para', response_model=PortfoyDetayi,
            summary='Otomatik para ekleme planı kur / değiştir (FR-032)')
async def otomatik_para(portfoy_id: uuid.UUID, istek: OtomatikParaIstegi, k: Kullanici = Depends(aktif_kullanici),
                        db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    if p.kind != 'virtual':
        raise HTTPException(422, 'Otomatik para ekleme yalnız sanal portföyde kullanılabilir')
    p.auto_topup_amount, p.auto_topup_day, p.auto_topup_since = istek.tutar, istek.gun, bugun()
    await db.commit()
    return await _detay(db, p)


@router.delete('/{portfoy_id}/otomatik-para', response_model=PortfoyDetayi, summary='Otomatik para eklemeyi durdur')
async def otomatik_para_durdur(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                               db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    p.auto_topup_amount = p.auto_topup_day = p.auto_topup_since = None
    await db.commit()
    return await _detay(db, p)


@router.get('/{portfoy_id}/nakit-hareketleri', response_model=list[NakitHareketiYaniti],
            summary='Sanal bakiye hareketleri, yeniden eskiye (FR-031)')
async def nakit_hareketleri(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                            db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    sonuc = await db.execute(select(NakitHareketi, SanalKart.name)
                             .outerjoin(SanalKart, SanalKart.id == NakitHareketi.card_id)
                             .where(NakitHareketi.portfolio_id == p.id)
                             .order_by(NakitHareketi.created_at.desc(), NakitHareketi.id))
    return [NakitHareketiYaniti(tur=TURLER.get(h.kind, h.kind), tutar=h.amount, zaman=h.created_at, kart=ad,
                                kart_id=h.card_id) for h, ad in sonuc.all()]


@router.put('/{portfoy_id}/varliklar', response_model=PortfoyDetayi,
            summary='Yatırım yapılabilecek varlıkları değiştir (FR-028, FR-029)')
async def varliklari_degistir(portfoy_id: uuid.UUID, istek: VarlikIstegi, k: Kullanici = Depends(aktif_kullanici),
                              db: AsyncSession = Depends(oturum_al)):
    """Elde tutulan ya da bekleyen emri olan varlık çıkarılamaz. Değişince bekleyen model önerisi geçersiz olur."""
    p = await _sahip_olunan(db, portfoy_id, k)
    semboller = sorted({s.strip().upper() for s in istek.varliklar})
    if len(semboller) < EN_AZ_VARLIK:
        raise HTTPException(422, {'mesaj': 'Portföy kurala uymuyor', 'eksik': ['en az 2 farklı varlık']})
    bulunan = (await db.scalars(select(Varlik).where(Varlik.symbol.in_(semboller), Varlik.tradable))).all()
    bilinmeyen = sorted(set(semboller) - {v.symbol for v in bulunan})
    if bilinmeyen:
        raise HTTPException(422, {'mesaj': 'Bilinmeyen ya da işlem görmeyen varlık', 'varliklar': bilinmeyen})

    yeni = {v.id for v in bulunan}
    kilitli = (await db.execute(text(
        "SELECT a.symbol FROM assets a WHERE a.id <> ALL(:yeni) AND (a.id IN (SELECT asset_id FROM holdings "
        "WHERE portfolio_id = :p AND quantity > 0) OR a.id IN (SELECT asset_id FROM orders WHERE portfolio_id = :p "
        "AND status = 'pending')) ORDER BY a.symbol"), {'yeni': list(yeni), 'p': p.id})).scalars().all()
    if kilitli:
        raise HTTPException(422, {'mesaj': 'Elinde olan ya da bekleyen emri olan varlık çıkarılamaz', 'varliklar': list(kilitli)})

    eski = set(await db.scalars(select(PortfoyEvreni.asset_id).where(PortfoyEvreni.portfolio_id == p.id)))
    if eski != yeni:
        await db.execute(delete(PortfoyEvreni).where(PortfoyEvreni.portfolio_id == p.id,
                                                     PortfoyEvreni.asset_id.not_in(yeni)))
        db.add_all([PortfoyEvreni(portfolio_id=p.id, asset_id=a) for a in yeni - eski])
        await db.execute(text("UPDATE recommendations SET status = 'expired' WHERE portfolio_id = :p "
                              "AND status = 'pending'"), {'p': p.id})
    await db.commit()
    return await _detay(db, p)
