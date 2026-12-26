"""Piyasa özeti: kurlar, makro göstergeler, kriz uyarısı ve veri güncelliği (FR-041, FR-091, FR-102, FR-104).

Ana sayfadaki para birimi seçici, makro kartı ve "son güncelleme" satırı buradan beslenir. Yalnız o gün bilinen
değerler kullanılır (makro: yayın anına göre).
"""
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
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


# ── Piyasa sekmesi: bütün varlıkların fiyat listesi (FR-041, FR-048) ──
class Fiyat(BaseModel):
    sembol: str
    ad: str
    tur: str
    sektor: str | None
    fiyat: float | None          # son kapanış (TL; endekste puan)
    gun: date | None
    degisim_1g: float | None     # yüzde
    degisim_1h: float | None     # 5 işlem günü
    degisim_1a: float | None     # 21 işlem günü
    degisim_1y: float | None     # 252 işlem günü
    seri: list[float]            # son 30 kapanış


_LISTE: dict = {}
SIRA = {'index': 0, 'stock': 1, 'gold': 2, 'silver': 3, 'commodity': 4, 'fx': 5, 'crypto': 6}


def _degisim(s: list[float], geri: int) -> float | None:
    return round((s[-1] / s[-1 - geri] - 1) * 100, 2) if len(s) > geri and s[-1 - geri] > 0 else None


@router.get('/fiyatlar', response_model=list[Fiyat], summary='Bütün varlıkların son fiyatı, değişimi ve 30 günlük çizgisi')
async def fiyatlar(k: Kullanici = Depends(aktif_kullanici), db: AsyncSession = Depends(oturum_al)):
    import time
    simdi_ = time.monotonic()
    if _LISTE.get('t', -1e9) > simdi_ - ONBELLEK_SN:
        return _LISTE['v']
    varliklar = (await db.execute(text('SELECT id, symbol, name, asset_type, sector FROM assets'))).all()
    son = await db.scalar(text("SELECT max(trade_date) FROM prices_daily WHERE is_current AND quality <> 'suspect'"))
    seriler: dict[int, list[tuple[date, float]]] = {}
    if son:
        for a, d, p in (await db.execute(text(
                "SELECT asset_id, trade_date, close_try FROM prices_daily WHERE is_current AND quality <> 'suspect' "
                'AND trade_date > :b ORDER BY trade_date'), {'b': son - timedelta(days=380)})).all():
            seriler.setdefault(a, []).append((d, float(p)))
    v = []
    for i, s, ad, tur, sektor in varliklar:
        x = seriler.get(i, [])
        f = [p for _, p in x]
        v.append(Fiyat(sembol=s, ad=ad, tur=tur, sektor=sektor, fiyat=f[-1] if f else None, gun=x[-1][0] if x else None,
                       degisim_1g=_degisim(f, 1), degisim_1h=_degisim(f, 5), degisim_1a=_degisim(f, 21),
                       degisim_1y=_degisim(f, 252), seri=[round(p, 4) for p in f[-30:]]))
    v.sort(key=lambda r: (SIRA.get(r.tur, 9), r.sembol))
    _LISTE.update(t=simdi_, v=v)
    return v



# ── İki yatırımı karşılaştır (FR-049): gerçek günlük kapanışlar, ikisi de 100'den başlar ──
class KarsilastirmaSerisi(BaseModel):
    kod: str
    ad: str
    seri: list[float]              # 100'den başlar
    getiri: float                  # dönem getirisi (oran)


class Karsilastirma(BaseModel):
    tarihler: list[date]
    a: KarsilastirmaSerisi
    b: KarsilastirmaSerisi


@router.get('/karsilastir', response_model=Karsilastirma, summary='İki yatırımın son N işlem günü (ikisi de 100\'den başlar)')
async def karsilastir(a: str, b: str, gun: int = Query(22, ge=2, le=2600), k: Kullanici = Depends(aktif_kullanici),
                      db: AsyncSession = Depends(oturum_al)):
    if a == b:
        raise HTTPException(422, 'İki farklı yatırım seç.')
    adlar = dict((await db.execute(text('SELECT symbol, name FROM assets WHERE symbol = ANY(:s)'), {'s': [a, b]})).all())
    eksik = [x for x in (a, b) if x not in adlar]
    if eksik:
        raise HTTPException(404, f'Bilinmeyen yatırım: {", ".join(eksik)}')
    rows = (await db.execute(text(
        "SELECT a.symbol, p.trade_date, p.close_try FROM prices_daily p JOIN assets a ON a.id = p.asset_id "
        "WHERE p.is_current AND p.quality <> 'suspect' AND a.symbol = ANY(:s) "
        "AND p.trade_date >= (SELECT min(t) FROM (SELECT DISTINCT p2.trade_date AS t FROM prices_daily p2 JOIN assets a2 "
        "ON a2.id = p2.asset_id WHERE a2.symbol = ANY(:s) AND p2.is_current ORDER BY t DESC LIMIT :n) q) "
        "ORDER BY p.trade_date"), {'s': [a, b], 'n': gun + 1})).all()
    fiyat: dict[date, dict[str, float]] = {}
    for s_, d, c in rows:
        fiyat.setdefault(d, {})[s_] = float(c)
    gunler = sorted(fiyat)
    son = {a: None, b: None}
    seri: dict[str, list[float | None]] = {a: [], b: []}
    for d in gunler:                                          # boş günü bir önceki fiyatla doldur
        for x in (a, b):
            son[x] = fiyat[d].get(x, son[x])
            seri[x].append(son[x])
    ilk = next((i for i in range(len(gunler)) if seri[a][i] and seri[b][i]), None)
    if ilk is None or len(gunler) - ilk < 2:
        raise HTTPException(409, 'Bu iki yatırım için yeterli ortak fiyat geçmişi yok.')
    out = {}
    for x in (a, b):
        v = seri[x][ilk:]
        out[x] = KarsilastirmaSerisi(kod=x, ad=adlar[x], seri=[round(y / v[0] * 100, 2) for y in v], getiri=round(v[-1] / v[0] - 1, 4))
    return Karsilastirma(tarihler=gunler[ilk:], a=out[a], b=out[b])
