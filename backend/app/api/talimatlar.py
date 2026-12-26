"""Düzenli yatırım talimatı, şartlı emirler (limit al/sat, zarar durdur, kâr al) ve temettü ayarı (v1.15).

Emirleri günlük zincir verir (app.emir.talimatlar); burada yalnız kurulur, listelenir, durdurulur.
"""
import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.core.veritabani import oturum_al
from app.emir import hesap
from app.emir.talimatlar import sonraki_gun
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}', tags=['talimatlar'])
SIKLIK = {'haftalik': 'weekly', 'aylik': 'monthly'}
SIKLIK_TR = {v: k for k, v in SIKLIK.items()}
TUR = {'limit_al': 'limit_buy', 'limit_sat': 'limit_sell', 'zarar_durdur': 'stop_loss', 'kar_al': 'take_profit'}
TUR_TR = {v: k for k, v in TUR.items()}
DURUM_TR = {'active': 'bekliyor', 'triggered': 'tetiklendi', 'cancelled': 'iptal', 'failed': 'başarısız'}
MOD = {'kapali': 'off', 'nakit': 'cash', 'yeniden': 'reinvest'}
MOD_TR = {v: k for k, v in MOD.items()}


async def _sanal(db, portfoy_id, k):
    p = await _sahip_olunan(db, portfoy_id, k)
    if p.kind != 'virtual':
        raise HTTPException(422, 'Yalnız sanal portföyde kullanılır')
    return p


async def _evrendeki(db, p, sembol: str) -> int:
    a = await db.scalar(text(
        'SELECT a.id FROM assets a JOIN portfolio_universe u ON u.asset_id = a.id WHERE u.portfolio_id = :p '
        'AND a.symbol = :s AND a.tradable'), {'p': p.id, 's': sembol.strip().upper()})
    if a is None:
        raise HTTPException(422, 'Bu varlık portföyünün yatırım evreninde değil')
    return a


# ── Düzenli yatırım ──
class DuzenliIstek(BaseModel):
    varlik: str
    tutar: Decimal = Field(ge=10, le=1_000_000)
    siklik: Literal['haftalik', 'aylik']
    gun: int = Field(ge=1, le=28)

    @model_validator(mode='after')
    def _gun(self):
        if self.siklik == 'haftalik' and self.gun > 5:
            raise ValueError('Haftalıkta gün 1 (Pazartesi) ile 5 (Cuma) arasında olmalı')
        return self


class Duzenli(BaseModel):
    id: uuid.UUID
    varlik: str
    ad: str
    tutar: Decimal
    siklik: str
    gun: int
    sonraki: date
    aktif: bool
    son_calisma: date | None
    son_sonuc: str | None
    toplam_emir: int                 # bu talimatla bugüne dek verilen emir (bilgi)


async def _duzenli_liste(db, pid) -> list[Duzenli]:
    rows = (await db.execute(text(
        'SELECT r.*, a.symbol, a.name FROM recurring_orders r JOIN assets a ON a.id = r.asset_id '
        'WHERE r.portfolio_id = :p ORDER BY r.created_at'), {'p': pid})).mappings().all()
    return [Duzenli(id=r['id'], varlik=r['symbol'], ad=r['name'], tutar=r['amount_try'], siklik=SIKLIK_TR[r['frequency']],
                    gun=r['day'], sonraki=r['next_date'], aktif=r['active'], son_calisma=r['last_run'],
                    son_sonuc=r['last_result'], toplam_emir=0) for r in rows]


@router.get('/duzenli', response_model=list[Duzenli], summary='Düzenli yatırım talimatları')
async def duzenli_liste(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    return await _duzenli_liste(db, p.id)


@router.post('/duzenli', response_model=Duzenli, status_code=201, summary='Düzenli yatırım talimatı kur')
async def duzenli_kur(portfoy_id: uuid.UUID, istek: DuzenliIstek, k: Kullanici = Depends(aktif_kullanici),
                      db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    a = await _evrendeki(db, p, istek.varlik)
    n = await db.scalar(text('SELECT count(*) FROM recurring_orders WHERE portfolio_id = :p'), {'p': p.id})
    if n >= 20:
        raise HTTPException(422, 'Bir portföyde en fazla 20 talimat olabilir')
    siklik = SIKLIK[istek.siklik]
    rid = await db.scalar(text(
        'INSERT INTO recurring_orders (portfolio_id, asset_id, amount_try, frequency, day, next_date) '
        'VALUES (:p, :a, :t, :f, :d, :n) RETURNING id'),
        {'p': p.id, 'a': a, 't': istek.tutar, 'f': siklik, 'd': istek.gun, 'n': sonraki_gun(siklik, istek.gun, hesap.bugun())})
    await db.commit()
    return next(x for x in await _duzenli_liste(db, p.id) if x.id == rid)


class DuzenliGuncelle(BaseModel):
    aktif: bool


@router.patch('/duzenli/{talimat_id}', response_model=Duzenli, summary='Duraklat / sürdür')
async def duzenli_guncelle(portfoy_id: uuid.UUID, talimat_id: uuid.UUID, istek: DuzenliGuncelle,
                           k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    r = (await db.execute(text('SELECT frequency, day FROM recurring_orders WHERE id = :i AND portfolio_id = :p'),
                          {'i': talimat_id, 'p': p.id})).first()
    if r is None:
        raise HTTPException(404, 'Talimat bulunamadı')
    await db.execute(text('UPDATE recurring_orders SET active = :a, next_date = CASE WHEN :a THEN :n ELSE next_date END '
                          'WHERE id = :i'), {'a': istek.aktif, 'n': sonraki_gun(r.frequency, r.day, hesap.bugun()), 'i': talimat_id})
    await db.commit()
    return next(x for x in await _duzenli_liste(db, p.id) if x.id == talimat_id)


@router.delete('/duzenli/{talimat_id}', status_code=204, summary='Talimatı sil')
async def duzenli_sil(portfoy_id: uuid.UUID, talimat_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                      db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    n = (await db.execute(text('DELETE FROM recurring_orders WHERE id = :i AND portfolio_id = :p'),
                          {'i': talimat_id, 'p': p.id})).rowcount
    if not n:
        raise HTTPException(404, 'Talimat bulunamadı')
    await db.commit()
    return Response(status_code=204)


# ── Şartlı emirler: limit al/sat, zarar durdur, kâr al ──
class SartliIstek(BaseModel):
    varlik: str
    tur: Literal['limit_al', 'limit_sat', 'zarar_durdur', 'kar_al']
    fiyat: Decimal | None = Field(None, gt=0)       # limit_al / limit_sat: eşik fiyat
    yuzde: Decimal | None = Field(None, gt=0, le=90)  # zarar_durdur / kar_al: ortalama maliyete göre %
    tutar: Decimal | None = Field(None, ge=10, le=1_000_000)   # limit_al
    miktar: Decimal | None = Field(None, gt=0)      # satışlarda; boşsa tamamı

    @model_validator(mode='after')
    def _alanlar(self):
        if self.tur.startswith('limit') and self.fiyat is None:
            raise ValueError('Eşik fiyatı gir')
        if self.tur in ('zarar_durdur', 'kar_al') and self.fiyat is None and self.yuzde is None:
            raise ValueError('Yüzde ya da fiyat gir')
        if self.tur == 'limit_al' and self.tutar is None:
            raise ValueError('Alış tutarını gir')
        return self


class Sartli(BaseModel):
    id: uuid.UUID
    varlik: str
    ad: str
    tur: str
    esik: Decimal
    yuzde: Decimal | None
    tutar: Decimal | None
    miktar: Decimal | None            # boşsa tamamı
    durum: str
    son_fiyat: Decimal | None
    uzaklik: float | None             # son fiyat eşiğe yüzde kaç uzak (+ yukarıda)
    tetiklendi: date | None
    not_: str | None
    kuruldu: datetime


async def _sartli_liste(db, pid) -> list[Sartli]:
    rows = (await db.execute(text(
        'SELECT c.*, a.symbol, a.name FROM conditional_orders c JOIN assets a ON a.id = c.asset_id '
        "WHERE c.portfolio_id = :p ORDER BY (c.status = 'active') DESC, c.created_at DESC LIMIT 100"), {'p': pid})).mappings().all()
    fiyat = await hesap.son_fiyatlar(db, list({r['asset_id'] for r in rows}))
    out = []
    for r in rows:
        f = fiyat.get(r['asset_id'])
        son = f[1] if f else None
        out.append(Sartli(id=r['id'], varlik=r['symbol'], ad=r['name'], tur=TUR_TR[r['kind']], esik=r['trigger_price'],
                          yuzde=r['pct'], tutar=r['amount_try'], miktar=r['quantity'], durum=DURUM_TR[r['status']],
                          son_fiyat=son, uzaklik=round(float(son / r['trigger_price'] - 1), 4) if son else None,
                          tetiklendi=r['triggered_on'], not_=r['note'], kuruldu=r['created_at']))
    return out


@router.get('/sartli-emirler', response_model=list[Sartli], summary='Şartlı emirler')
async def sartli_liste(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    return await _sartli_liste(db, p.id)


@router.post('/sartli-emirler', response_model=Sartli, status_code=201, summary='Şartlı emir kur')
async def sartli_kur(portfoy_id: uuid.UUID, istek: SartliIstek, k: Kullanici = Depends(aktif_kullanici),
                     db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    a = await _evrendeki(db, p, istek.varlik)
    son = (await hesap.son_fiyatlar(db, [a])).get(a)
    if son is None:
        raise HTTPException(409, 'Bu varlığın fiyatı henüz yok')
    son = son[1]
    esik, yuzde = istek.fiyat, istek.yuzde
    if istek.tur != 'limit_al':
        poz = (await db.execute(text('SELECT quantity, avg_cost_try FROM holdings WHERE portfolio_id = :p AND asset_id = :a'),
                                {'p': p.id, 'a': a})).first()
        if poz is None or poz.quantity <= 0:
            raise HTTPException(422, 'Bu varlık elinde yok; satış şartı kurulamaz')
        if istek.miktar is not None and istek.miktar > poz.quantity:
            raise HTTPException(422, 'Elindekinden fazla miktar girdin')
        if esik is None:                                     # yüzdeden: ortalama maliyete göre
            if not poz.avg_cost_try:
                raise HTTPException(422, 'Ortalama maliyet yok; eşik fiyatı gir')
            carpan = (1 - yuzde / 100) if istek.tur == 'zarar_durdur' else (1 + yuzde / 100)
            esik = (poz.avg_cost_try * carpan).quantize(Decimal('0.000001'))
    # Hemen tetiklenecek şart kurulmasın (kullanıcı yanlışlıkla ters yönde girmiş olabilir)
    if istek.tur in ('limit_al', 'zarar_durdur') and son <= esik:
        raise HTTPException(422, f'Son fiyat ({son:.2f} ₺) zaten eşiğin altında; eşiği son fiyatın altına koy')
    if istek.tur in ('limit_sat', 'kar_al') and son >= esik:
        raise HTTPException(422, f'Son fiyat ({son:.2f} ₺) zaten eşiğin üstünde; eşiği son fiyatın üstüne koy')
    n = await db.scalar(text("SELECT count(*) FROM conditional_orders WHERE portfolio_id = :p AND status = 'active'"), {'p': p.id})
    if n >= 30:
        raise HTTPException(422, 'En fazla 30 bekleyen şartlı emir olabilir')
    cid = await db.scalar(text(
        'INSERT INTO conditional_orders (portfolio_id, asset_id, kind, trigger_price, amount_try, quantity, pct) '
        'VALUES (:p, :a, :k, :e, :t, :q, :y) RETURNING id'),
        {'p': p.id, 'a': a, 'k': TUR[istek.tur], 'e': esik, 't': istek.tutar if istek.tur == 'limit_al' else None,
         'q': istek.miktar if istek.tur != 'limit_al' else None, 'y': yuzde})
    await db.commit()
    return next(x for x in await _sartli_liste(db, p.id) if x.id == cid)


@router.delete('/sartli-emirler/{emir_id}', status_code=204, summary='Şartlı emri iptal et')
async def sartli_iptal(portfoy_id: uuid.UUID, emir_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici),
                       db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    n = (await db.execute(text("UPDATE conditional_orders SET status = 'cancelled' WHERE id = :i AND portfolio_id = :p "
                               "AND status = 'active'"), {'i': emir_id, 'p': p.id})).rowcount
    if not n:
        raise HTTPException(404, 'Bekleyen şartlı emir bulunamadı')
    await db.commit()
    return Response(status_code=204)


# ── Temettü: nakde ekle / yeniden yatır ──
class TemettuOdemesi(BaseModel):
    varlik: str
    gun: date
    adet: Decimal
    tutar: Decimal
    yeniden: bool


class TemettuAyari(BaseModel):
    mod: Literal['kapali', 'nakit', 'yeniden']
    baslangic: date | None
    toplam: Decimal
    odemeler: list[TemettuOdemesi]


class TemettuIstek(BaseModel):
    mod: Literal['kapali', 'nakit', 'yeniden']


async def _temettu_ayari(db, pid) -> TemettuAyari:
    r = (await db.execute(text('SELECT dividend_mode, dividend_since FROM portfolios WHERE id = :p'), {'p': pid})).first()
    od = (await db.execute(text(
        'SELECT a.symbol, d.ex_date, d.quantity, d.amount_try, d.order_id FROM dividend_payments d JOIN assets a ON a.id = d.asset_id '
        'WHERE d.portfolio_id = :p ORDER BY d.ex_date DESC LIMIT 50'), {'p': pid})).all()
    return TemettuAyari(mod=MOD_TR[r.dividend_mode], baslangic=r.dividend_since,
                        toplam=sum((x.amount_try for x in od), Decimal(0)),
                        odemeler=[TemettuOdemesi(varlik=x.symbol, gun=x.ex_date, adet=x.quantity, tutar=x.amount_try,
                                                 yeniden=x.order_id is not None) for x in od])


@router.get('/temettu-ayari', response_model=TemettuAyari, summary='Temettü ayarı ve eklenen temettüler')
async def temettu_ayari(portfoy_id: uuid.UUID, k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    return await _temettu_ayari(db, p.id)


@router.put('/temettu-ayari', response_model=TemettuAyari, summary='Temettü: kapalı · nakde ekle · yeniden yatır')
async def temettu_ayari_kaydet(portfoy_id: uuid.UUID, istek: TemettuIstek, k: Kullanici = Depends(aktif_kullanici),
                               db: AsyncSession = Depends(oturum_al)):
    p = await _sanal(db, portfoy_id, k)
    await db.execute(text(
        "UPDATE portfolios SET dividend_since = CASE WHEN :m = 'off' THEN NULL "
        "WHEN dividend_mode = 'off' OR dividend_since IS NULL THEN CAST(:b AS date) ELSE dividend_since END, "
        'dividend_mode = :m WHERE id = :p'), {'m': MOD[istek.mod], 'b': hesap.bugun(), 'p': p.id})
    await db.commit()
    return await _temettu_ayari(db, p.id)
