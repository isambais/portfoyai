"""Portföy performansı ve risk ölçüleri (UC-16, UC-17 · FR-040, FR-042, FR-043, FR-045).

Her istekte günlük değerler kayıtlardan yeniden hesaplanır ve portfolio_snapshots'a yazılır: yeni bir işlem ya da
para ekleme hemen grafiğe yansır. Enflasyon ve risksiz getiri (TCMB fonlama) o gün 18:30'da bilinen değerdir (NFR-027).
"""
import uuid
from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.api.portfoyler import _sahip_olunan
from app.core.veritabani import oturum_al
from app.makro.depo import bilinen, seri_degerleri, tufe_degerleri
from app.modeller import Kullanici, Varlik
from app.portfoy.deger import EN_AZ_GUN, anlik_yaz, performans, yogunlasma

router = APIRouter(prefix='/api/v1/portfoyler/{portfoy_id}', tags=['performans'])
DONEM_GUN = {'1H': 7, '1A': 30, '3A': 91, '1Y': 365, 'tumu': None}


class Yogunlasma(BaseModel):
    en_buyuk_varlik: str | None
    en_buyuk_pay: float
    en_buyuk_sektor: str | None
    sektor_payi: float
    uyari: bool


class Performans(BaseModel):
    donem: str
    gunler: list[date]
    portfoy: list[float]            # zaman ağırlıklı getiri endeksi, ilk gün = 100
    xu100: list[float | None]       # aynı ilk günde 100 (FR-042)
    enflasyon: list[float | None]   # TÜFE, aynı ilk günde 100 (FR-042)
    getiri: float | None            # dönem getirisi (0.012 = %1,2), nominal TL
    xu100_getiri: float | None
    enflasyon_getiri: float | None
    reel_getiri: float | None       # enflasyondan arındırılmış (FR-041)
    sharpe: float | None            # risksiz getiri: TCMB fonlama (FR-043); en az 20 gün
    sortino: float | None
    oynaklik: float | None          # yıllık; en az 20 günlük getiri gerekir
    en_buyuk_dusus: float | None    # −0.08 = %8 düşüş
    riskteki_deger_95: float | None  # TL, günlük, tarihsel %95
    gun_sayisi: int
    en_az_gun: int = EN_AZ_GUN
    son_deger: float | None
    yatirilan: float                # toplam eklenen para (başlangıç dahil)
    kazanc: float | None            # son değer − yatırılan
    yogunlasma: Yogunlasma


@router.get('/performans', response_model=Performans, summary='Değer grafiği ve risk ölçüleri (FR-040 – FR-045)')
async def performans_al(portfoy_id: uuid.UUID, donem: Literal['1H', '1A', '3A', '1Y', 'tumu'] = '3A',
                        k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    p = await _sahip_olunan(db, portfoy_id, k)
    seri = await anlik_yaz(db, p)
    await db.commit()
    if seri and DONEM_GUN[donem]:
        bas = seri[-1]['gun'] - timedelta(days=DONEM_GUN[donem])
        seri = [x for x in seri if x['gun'] >= bas]
    xu = dict((await db.execute(text(
        "SELECT p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE a.symbol = 'XU100' AND p.is_current AND p.trade_date >= :b"),
        {'b': seri[0]['gun'] if seri else date.max})).all())
    gunler = [x['gun'] for x in seri]
    son_gun = gunler[-1] if gunler else date.min
    tufe = bilinen(await tufe_degerleri(db, son_gun), gunler) if gunler else []
    fon = bilinen(await seri_degerleri(db, 'fonlama', son_gun), gunler) if gunler else []
    perf = performans(seri, {d: float(v) for d, v in xu.items()}, tufe, fon)
    yatirilan = float(await db.scalar(text('SELECT coalesce(sum(amount), 0) FROM cash_movements WHERE portfolio_id = :p'),
                                      {'p': p.id}))
    sektor = dict((await db.execute(select(Varlik.symbol, Varlik.sector))).all())
    son = seri[-1] if seri else None
    return Performans(donem=donem, **perf, son_deger=float(son['deger']) if son else None, yatirilan=yatirilan,
                      kazanc=float(son['deger']) - yatirilan if son else None,
                      yogunlasma=yogunlasma(son['agirlik'] if son else {}, sektor))
