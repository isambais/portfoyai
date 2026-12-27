"""Veri hattının makro verisini (data/clean/makro_uzun.parquet, 2010–2025) veritabanına yükler.

Çalıştırma (backend/ klasöründe):  python -m app.makro.gecmis_yukle
Tekrar çalıştırmak güvenlidir: var olan dönemler değişmez.
"""
import asyncio

import pandas as pd

from app.fiyat import depo as fdepo
from app.makro import depo

DOSYA = fdepo.PROJE / 'data' / 'clean' / 'makro_uzun.parquet'


async def yukle(b, uzun: pd.DataFrame, kaynak: str = 'data/clean/makro_uzun.parquet') -> int:
    ids = await depo.seri_idleri(b)
    run_id = await b.fetchval("INSERT INTO fetch_runs (source, raw_path) VALUES ('evds', $1) RETURNING id", kaynak)
    n = await depo.yaz(b, ids, uzun, run_id)
    await fdepo.cekim_kapat(b, run_id, 'ok', n)
    return n


async def _ana():
    uzun = pd.read_parquet(DOSYA)
    b = await fdepo.baglan()
    try:
        n = await yukle(b, uzun)
        ozet = await b.fetch('SELECT s.code, count(*) AS n, max(v.period) AS son FROM macro_values v '
                             'JOIN macro_series s ON s.id = v.series_id GROUP BY s.code ORDER BY 1')
    finally:
        await b.close()
    print(f'Yeni eklenen: {n:,} gözlem')
    for r in ozet:
        print(f"  {r['code']:<16} {r['n']:>5} gözlem · son dönem {r['son']}")


if __name__ == '__main__':
    asyncio.run(_ana())
