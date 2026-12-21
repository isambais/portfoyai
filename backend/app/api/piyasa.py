"""Piyasa özeti: kurlar, makro göstergeler, kriz uyarısı ve veri güncelliği (FR-041, FR-091, FR-102, FR-104).

Ana sayfadaki para birimi seçici, makro kartı ve "son güncelleme" satırı buradan beslenir. Yalnız o gün bilinen
değerler kullanılır (makro: yayın anına göre).
"""
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.bagimliliklar import aktif_kullanici
from app.core.veritabani import oturum_al
from app.emir.hesap import ISTANBUL, bugun
from app.makro.depo import seri_degerleri, tufe_degerleri
from app.modeller import Kullanici

router = APIRouter(prefix='/api/v1/piyasa', tags=['piyasa'])
KRIZ_ESIGI = 0.03           # USD/TRY bir günde %3'ten fazla yükselirse (FR-102)
ESKI_GUN = 4                # son fiyat bundan eskiyse "veri güncel değil" (FR-104; hafta sonu payı)
AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık']


class Kur(BaseModel):
    kod: str
    etiket: str
    ad: str
    deger: float            # 1 birim = kaç TL
    gun: date | None


class Gosterge(BaseModel):
    ad: str
    deger: float | None
    birim: str              # '%' | '₺'
    not_: str
    yon: str                # up | down | flat


class Ozet(BaseModel):
    kurlar: list[Kur]
    reel_baz: str
    makro: list[Gosterge]
    kriz: str | None
    son_fiyat_gunu: date | None
    son_guncelleme: datetime | None
    veri_eski: bool


async def _son_iki(db, sembol: str) -> list[tuple[date, float]]:
    rows = (await db.execute(text(
        "SELECT p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE a.symbol = :s AND p.is_current AND p.quality = 'ok' ORDER BY p.trade_date DESC LIMIT 2"), {'s': sembol})).all()
    return [(d, float(v)) for d, v in rows]


def _yon(a, b, esik=1e-9):
    return 'flat' if a is None or b is None or abs(a - b) <= esik else ('up' if a > b else 'down')


_ONBELLEK: dict = {}          # herkes için aynı veri: 60 sn bellekte tutulur (yük testi, İP9)
ONBELLEK_SN = 60


@router.get('/ozet', response_model=Ozet, summary='Kurlar, makro göstergeler, kriz uyarısı, veri güncelliği')
async def ozet(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    import time
    simdi_ = time.monotonic()
    if _ONBELLEK.get('t', -1e9) > simdi_ - ONBELLEK_SN:
        return _ONBELLEK['v']
    v = await _hesapla(db)
    _ONBELLEK.update(t=simdi_, v=v)
    return v


async def _hesapla(db) -> Ozet:
    gun = bugun()
    usd_tcmb = await seri_degerleri(db, 'usdtry_tcmb', gun)
    usd = await _son_iki(db, 'USDTRY')
    eur = await _son_iki(db, 'EURTRY')
    usd_deger = usd_tcmb[-1][1] if usd_tcmb else (usd[0][1] if usd else None)
    usd_gun = usd_tcmb[-1][0].astimezone(ISTANBUL).date() if usd_tcmb else (usd[0][0] if usd else None)

    tufe = await tufe_degerleri(db, gun)
    yil_basi = datetime(gun.year, 1, 1, tzinfo=ISTANBUL)
    baz = [v for r, v in tufe if r < yil_basi + timedelta(days=40)]          # Ocak TÜFE'si Şubat başında açıklanır
    reel_oran = tufe[-1][1] / baz[-1] if tufe and baz else 1.0
    kurlar = [Kur(kod='TRY', etiket='TL', ad='Türk lirası', deger=1, gun=None)]
    if usd_deger:
        kurlar.append(Kur(kod='USD', etiket='$', ad='ABD doları', deger=usd_deger, gun=usd_gun))
    if eur:
        kurlar.append(Kur(kod='EUR', etiket='€', ad='Euro', deger=eur[0][1], gun=eur[0][0]))
    kurlar.append(Kur(kod='REEL', etiket='Reel TL', ad='Enflasyondan arındırılmış TL', deger=reel_oran, gun=None))

    enf = enf_once = None
    if len(tufe) >= 14:
        enf, enf_once = tufe[-1][1] / tufe[-13][1] - 1, tufe[-2][1] / tufe[-14][1] - 1
    ay = AYLAR[(tufe[-1][0].astimezone(ISTANBUL).month - 2) % 12] if tufe else ''
    faiz = await seri_degerleri(db, 'fonlama', gun)
    makro = [Gosterge(ad='Yıllık enflasyon', deger=None if enf is None else round(enf * 100, 1), birim='%', not_=f'TÜİK · {ay}',
                      yon=_yon(enf, enf_once, 1e-4)),
             Gosterge(ad='Politika faizi', deger=faiz[-1][1] if faiz else None, birim='%', not_='TCMB fonlama',
                      yon=_yon(faiz[-1][1], faiz[-2][1]) if len(faiz) > 1 else 'flat'),
             Gosterge(ad='Dolar/TL', deger=usd_deger, birim='₺', not_='TCMB' if usd_tcmb else 'piyasa',
                      yon=_yon(usd_tcmb[-1][1], usd_tcmb[-2][1]) if len(usd_tcmb) > 1 else 'flat')]

    kriz = None
    if len(usd_tcmb) > 1 and usd_tcmb[-1][1] / usd_tcmb[-2][1] - 1 > KRIZ_ESIGI:
        kriz = f'Kriz uyarısı: USD/TRY son günde %{100 * (usd_tcmb[-1][1] / usd_tcmb[-2][1] - 1):.1f} yükseldi.'.replace('.', ',', 1)

    son_gun = await db.scalar(text("SELECT max(trade_date) FROM prices_daily WHERE is_current AND quality = 'ok'"))
    son_cekim = await db.scalar(text("SELECT max(finished_at) FROM fetch_runs WHERE status IN ('ok', 'partial')"))
    return Ozet(kurlar=kurlar, reel_baz=f'Ocak {gun.year}', makro=makro, kriz=kriz, son_fiyat_gunu=son_gun,
                son_guncelleme=son_cekim, veri_eski=son_gun is None or (gun - son_gun).days > ESKI_GUN)
