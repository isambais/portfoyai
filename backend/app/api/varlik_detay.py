"""Varlık sayfası: profesyonel fiyat grafiği (çizgi + mum), getiri/risk özeti, pozisyonun, temettü ve AI önerisi.

Fiyatlar gün sonu (prices_daily). Mum için açılış / en yüksek / en düşük de kullanılır; TL dışı fiyatlı varlıkta
o günün close_try / close oranıyla TL'ye çevrilir. Pozisyon ve öneri yalnız portföy verilirse (sahibi isteyen) gelir.
"""
import math
import uuid
from datetime import date, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.core.veritabani import oturum_al
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/varliklar', tags=['varlık'])
DONEM_GUN = {'1H': 7, '1A': 31, '3A': 92, '1Y': 366, '5Y': 1830}


class Mum(BaseModel):
    g: date
    a: float | None          # açılış
    y: float | None          # en yüksek
    d: float | None          # en düşük
    k: float                 # kapanış


class Islem(BaseModel):
    gun: date
    yon: Literal['al', 'sat']
    miktar: float
    fiyat: float


class Pozisyon(BaseModel):
    miktar: float
    ort_maliyet: float | None
    deger: float | None
    kar_zarar: float | None
    kar_zarar_yuzde: float | None
    pay: float | None
    islemler: list[Islem]


class Getiri(BaseModel):
    donem: str
    varlik: float | None
    xu100: float | None


class Risk(BaseModel):
    oynaklik: float | None       # yıllık
    en_buyuk_dusus: float | None  # son 1 yıl
    yuksek_52: float | None
    dusuk_52: float | None


class TemettuSatiri(BaseModel):
    gun: date
    tutar: float


class OneriPayi(BaseModel):
    tarih: date
    durum: str
    simdi: float                 # yüzde
    oneri: float


class Detay(BaseModel):
    sembol: str
    ad: str
    tur: str
    sektor: str | None
    son_fiyat: float | None
    son_gun: date | None
    degisim_1g: float | None
    seri: list[Mum]
    getiriler: list[Getiri]
    risk: Risk
    pozisyon: Pozisyon | None
    temettuler: list[TemettuSatiri]
    temettu_verimi: float | None
    oneri: OneriPayi | None
    alarm_sayisi: int


def _getiri(seri: list[tuple[date, float]], gun: int) -> float | None:
    if len(seri) < 2:
        return None
    hedef = seri[-1][0] - timedelta(days=gun)
    once = [k for g, k in seri if g <= hedef]
    return round(seri[-1][1] / once[-1] - 1, 4) if once else None


@router.get('/{sembol}/detay', response_model=Detay, summary='Varlık sayfası: grafik, getiri/risk, pozisyon, temettü, öneri')
async def detay(sembol: str, donem: Literal['1H', '1A', '3A', '1Y', '5Y'] = '3A', portfoy: uuid.UUID | None = None,
                k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    v = (await db.execute(text('SELECT id, symbol, name, asset_type, sector FROM assets WHERE symbol = :s'),
                          {'s': sembol.strip().upper()})).first()
    if v is None:
        raise HTTPException(404, 'Varlık bulunamadı')
    rows = (await db.execute(text(
        'SELECT trade_date, open, high, low, close, close_try FROM prices_daily WHERE asset_id = :a AND is_current '
        "AND quality <> 'suspect' AND trade_date >= current_date - interval '1835 days' ORDER BY trade_date"), {'a': v.id})).all()
    tum = [(r.trade_date, float(r.close_try)) for r in rows]
    bas = (tum[-1][0] if tum else date.today()) - timedelta(days=DONEM_GUN[donem])
    seri = []
    for r in rows:
        if r.trade_date < bas:
            continue
        oran = float(r.close_try) / float(r.close) if r.close else 1.0
        y, d, a = (round(float(x) * oran, 6) if x is not None else None for x in (r.high, r.low, r.open))
        kk = float(r.close_try)
        if y is not None:
            y = max(y, kk, a or kk)
        if d is not None:
            d = min(d, kk, a or kk)
        seri.append(Mum(g=r.trade_date, a=a, y=y, d=d, k=kk))
    xu = [(g, float(c)) for g, c in (await db.execute(text(
        "SELECT p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id WHERE a.symbol = 'XU100' "
        "AND p.is_current AND p.trade_date >= current_date - interval '1835 days' ORDER BY p.trade_date"))).all()]
    getiriler = [Getiri(donem=dn, varlik=_getiri(tum, g), xu100=_getiri(xu, g))
                 for dn, g in (('1A', 30), ('3A', 91), ('1Y', 365), ('5Y', 1825))]
    yil = [c for g, c in tum if tum and g >= tum[-1][0] - timedelta(days=365)]
    oyn = dusus = None
    if len(yil) >= 21:
        r_ = [yil[i] / yil[i - 1] - 1 for i in range(1, len(yil))]
        ort = sum(r_) / len(r_)
        oyn = round(math.sqrt(sum((x - ort) ** 2 for x in r_) / (len(r_) - 1)) * math.sqrt(252), 4)
        tepe, en = yil[0], 0.0
        for c in yil:
            tepe = max(tepe, c)
            en = min(en, c / tepe - 1)
        dusus = round(en, 4)
    risk = Risk(oynaklik=oyn, en_buyuk_dusus=dusus, yuksek_52=max(yil) if yil else None, dusuk_52=min(yil) if yil else None)
    son = tum[-1] if tum else None
    d1 = round(tum[-1][1] / tum[-2][1] - 1, 4) if len(tum) >= 2 else None

    temettu = [TemettuSatiri(gun=g, tutar=float(t)) for g, t in (await db.execute(text(
        'SELECT ex_date, amount_try FROM dividends WHERE asset_id = :a ORDER BY ex_date DESC LIMIT 6'), {'a': v.id})).all()]
    son12 = sum(t.tutar for t in temettu if son and (son[0] - t.gun).days <= 365)
    verim = round(son12 / son[1], 4) if son and son12 else None

    poz = oneri = None
    alarm = await db.scalar(text('SELECT count(*) FROM alarms WHERE user_id = :u AND asset_id = :a AND is_active'),
                            {'u': k.id, 'a': v.id})
    if portfoy is not None:
        p = await _sahip_olunan(db, portfoy, k)
        h = (await db.execute(text('SELECT quantity, avg_cost_try FROM holdings WHERE portfolio_id = :p AND asset_id = :a'),
                              {'p': p.id, 'a': v.id})).first()
        islem = [Islem(gun=g, yon='al' if s_ == 'buy' else 'sat', miktar=float(q), fiyat=float(f)) for g, s_, q, f in (await db.execute(text(
            'SELECT r.executed_on, t.side, t.quantity, t.price_try FROM trades t JOIN rebalances r ON r.id = t.rebalance_id '
            'WHERE r.portfolio_id = :p AND t.asset_id = :a ORDER BY r.executed_on'), {'p': p.id, 'a': v.id})).all()]
        if h or islem:
            from app.api.hedefler import _portfoy_degeri
            toplam = float(await _portfoy_degeri(db, p.id))
            miktar = float(h.quantity) if h else 0.0
            deger = round(miktar * son[1], 2) if son and h else None
            ort = float(h.avg_cost_try) if h and h.avg_cost_try else None
            kz = round(deger - miktar * ort, 2) if deger is not None and ort else None
            poz = Pozisyon(miktar=miktar, ort_maliyet=ort, deger=deger, kar_zarar=kz,
                           kar_zarar_yuzde=round(kz / (miktar * ort), 4) if kz is not None and ort and miktar else None,
                           pay=round(deger / toplam, 4) if deger is not None and toplam > 0 else None, islemler=islem)
        r = (await db.execute(text(
            'SELECT r.rec_date, r.status, w.prev_weight, w.weight FROM recommendations r LEFT JOIN recommendation_weights w '
            'ON w.recommendation_id = r.id AND w.asset_id = :a WHERE r.portfolio_id = :p '
            "ORDER BY (r.status = 'pending') DESC, r.rec_date DESC LIMIT 1"), {'p': p.id, 'a': v.id})).first()
        if r:
            durum = {'pending': 'bekliyor', 'applied': 'uygulandı', 'edited': 'düzenlendi', 'rejected': 'reddedildi',
                     'expired': 'süresi doldu'}.get(r.status, r.status)
            oneri = OneriPayi(tarih=r.rec_date, durum=durum, simdi=float(r.prev_weight or Decimal(0)), oneri=float(r.weight or Decimal(0)))
    return Detay(sembol=v.symbol, ad=v.name, tur=v.asset_type, sektor=v.sector, son_fiyat=son[1] if son else None,
                 son_gun=son[0] if son else None, degisim_1g=d1, seri=seri, getiriler=getiriler, risk=risk, pozisyon=poz,
                 temettuler=temettu, temettu_verimi=verim, oneri=oneri, alarm_sayisi=alarm or 0)
