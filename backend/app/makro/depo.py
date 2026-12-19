"""Makro tabloların okunup yazılması.

Her gözlem İKİ tarih taşır: ait olduğu dönem (period) ve açıklandığı an (released_at). Uygulama bir günü
değerlendirirken yalnız o günün 18:30'unda açıklanmış değerleri kullanır (defter 06 ile aynı kural, NFR-027).
Ör. Kasım TÜFE'si 3 Aralık'ta açıklanır; released_at = 5 Aralık 00:00 (tatil payı) → 4 Aralık'ta hâlâ Ekim TÜFE'si.
"""
from datetime import date, datetime, time, timedelta
from decimal import Decimal

import asyncpg
import pandas as pd

from app.emir.hesap import ISTANBUL

# kısa ad → (EVDS kodu, görünen ad, birim, yayın gecikmesi)
SERILER = {
    'tufe': ('TP.FG.J0', 'TÜFE (2003=100) — arşiv, Ocak 2026\'da durdu', 'endeks',
             lambda d: d + pd.offsets.MonthBegin(1) + pd.Timedelta(days=4)),
    # TÜİK 2026'dan itibaren TÜFE'yi 2025=100 bazlı yeni seriyle yayımlıyor; aylık/yıllık değişimler aynı
    'tufe2025': ('TP.TUKFIY2025.GENEL', 'TÜFE (2025=100) genel endeks', 'endeks',
                 lambda d: d + pd.offsets.MonthBegin(1) + pd.Timedelta(days=4)),
    'fonlama': ('TP.APIFON4', 'TCMB ağırlıklı ortalama fonlama maliyeti', '% yıllık', lambda d: d + pd.Timedelta(days=1)),
    'usdtry_tcmb': ('TP.DK.USD.S.YTL', 'TCMB USD/TRY döviz alış', 'TL', lambda d: d + pd.Timedelta(hours=15, minutes=30)),
}
KARAR_ANI = time(18, 30)


async def seri_idleri(b: asyncpg.Connection) -> dict[str, int]:
    """Üç seriyi macro_series'e ekler (yoksa) ve {kısa ad: id} döner."""
    ids = {}
    for ad, (kod, isim, birim, _) in SERILER.items():
        ids[ad] = await b.fetchval(
            "INSERT INTO macro_series (code, name, unit, source) VALUES ($1, $2, $3, 'evds') "
            'ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id', kod, isim, birim)
    return ids


def yayin_ani(ad: str, donem: pd.Timestamp) -> datetime:
    """Gözlemin kullanılabilir olduğu an (İstanbul saati)."""
    return SERILER[ad][3](donem).to_pydatetime().replace(tzinfo=ISTANBUL)


async def yaz(b: asyncpg.Connection, ids: dict[str, int], uzun: pd.DataFrame, run_id: int) -> int:
    """uzun: seri, gozlem, deger, available_at (İstanbul, saat dilimsiz) → macro_values. Var olan dönem değişmez."""
    kayit = [(ids[r.seri], r.gozlem.date(), r.available_at.to_pydatetime().replace(tzinfo=ISTANBUL),
              Decimal(f'{r.deger:.6f}'), run_id) for r in uzun.itertuples()]
    if not kayit:
        return 0
    sonuc = await b.fetch(
        'INSERT INTO macro_values (series_id, period, released_at, value, fetch_run_id) '
        'SELECT * FROM unnest($1::smallint[], $2::date[], $3::timestamptz[], $4::numeric[], $5::bigint[]) '
        'ON CONFLICT (series_id, period, version) DO NOTHING RETURNING 1',
        *[list(x) for x in zip(*kayit)])
    return len(sonuc)


def bilinen(degerler: list[tuple[datetime, float]], gunler: list[date]) -> list[float | None]:
    """Her gün 18:30'da bilinen son değer. degerler: (released_at, değer) — released_at'e göre sıralı."""
    sonuc, i, son = [], 0, None
    for g in gunler:
        an = datetime.combine(g, KARAR_ANI, ISTANBUL)
        while i < len(degerler) and degerler[i][0] <= an:
            son = degerler[i][1]
            i += 1
        sonuc.append(son)
    return sonuc


async def _gozlemler(db, ad: str, son_gun: date) -> list[tuple[date, datetime, float]]:
    from sqlalchemy import text
    rows = await db.execute(text(
        'SELECT v.period, v.released_at, v.value FROM macro_values v JOIN macro_series s ON s.id = v.series_id '
        'WHERE s.code = :k AND v.released_at <= :t ORDER BY v.period, v.version'),
        {'k': SERILER[ad][0], 't': datetime.combine(son_gun + timedelta(days=1), time(0), ISTANBUL)})
    return [(r[0], r[1], float(r[2])) for r in rows]


def zincirle_tufe(eski: list[tuple[date, datetime, float]], yeni: list[tuple[date, datetime, float]]
                  ) -> list[tuple[datetime, float]]:
    """Eski (2003=100) seriyi yeni (2025=100) seriyle sürdürür: ortak SON dönemde oran = eski / yeni.

    Yeni serinin o dönemden sonraki her değeri bu oranla çarpılır; böylece aylık değişimler TÜİK'in
    yayımladığıyla birebir aynı kalır, seviye eski seriden devam eder. Ortak dönem yoksa yalnız eski seri döner.
    Örnek: Ocak 2026 eski 3.684,0, yeni 104,84 → oran 35,14; Şubat yeni 107,94 → zincirli 3.793,0 (+%2,96).
    """
    e = {p: v for p, _, v in eski}
    y = {p: v for p, _, v in yeni}
    ortak = sorted(set(e) & set(y))
    sonuc = [(r, v) for _, r, v in eski]
    if ortak:
        p0 = ortak[-1]
        oran = e[p0] / y[p0]
        sonuc += [(r, v * oran) for p, r, v in yeni if p > p0]
    return sorted(sonuc)


async def tufe_degerleri(db, son_gun: date) -> list[tuple[datetime, float]]:
    """Kesintisiz TÜFE (2003=100 seviyesinde): eski arşiv seri + zincirlenmiş yeni seri."""
    return zincirle_tufe(await _gozlemler(db, 'tufe', son_gun), await _gozlemler(db, 'tufe2025', son_gun))


async def seri_degerleri(db, ad: str, son_gun: date) -> list[tuple[datetime, float]]:
    """SQLAlchemy oturumundan: bir serinin son güne kadar açıklanmış bütün değerleri."""
    from sqlalchemy import text
    rows = await db.execute(text(
        'SELECT v.released_at, v.value FROM macro_values v JOIN macro_series s ON s.id = v.series_id '
        'WHERE s.code = :k AND v.released_at <= :t ORDER BY v.released_at, v.version'),
        {'k': SERILER[ad][0], 't': datetime.combine(son_gun + timedelta(days=1), time(0), ISTANBUL)})
    return [(r[0], float(r[1])) for r in rows]
