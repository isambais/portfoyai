"""Hisse temettüleri: Yahoo Finance'ten son 5 yılın ödemeleri (hisse başı TL) → dividends tablosu (v1.14).

Çalıştırma (backend/ klasöründe):  python -m app.fiyat.temettu
Günlük güncellemede kendiliğinden çalışır, ama haftada bir çeker (temettüler sık değişmez). Tekrar güvenli (upsert).
Bir hissede hata olursa o hisse atlanır; zincirin kalanı etkilenmez.
"""
import asyncio
import csv
import time
from datetime import date, timedelta
from pathlib import Path

from sqlalchemy import text

ESKI_GUN = 6
YIL = 5
VARLIKLAR = Path(__file__).resolve().parents[3] / 'config' / 'varliklar.csv'


def yahoo_kodlari() -> dict[str, str]:
    with VARLIKLAR.open(encoding='utf-8') as f:
        return {r['sembol']: r['yahoo'] for r in csv.DictReader(f) if r['tur'] == 'stock' and r['yahoo']}


def _indir(yahoo: str) -> list[tuple[date, float]]:
    import yfinance as yf
    s = yf.Ticker(yahoo).dividends
    if s is None or s.empty:
        return []
    bas = date.today() - timedelta(days=365 * YIL)
    return [(d.date(), float(v)) for d, v in s.items() if d.date() >= bas and float(v) > 0]


async def guncelle(db, indir=_indir, zorla: bool = False) -> dict:
    son = await db.scalar(text('SELECT max(fetched_at) FROM dividends'))
    if son is not None and not zorla and (await db.scalar(text("SELECT now() - interval '%d days' < :s" % ESKI_GUN), {'s': son})):
        return {'durum': 'guncel', 'hisse': 0, 'satir': 0}
    ids = dict((await db.execute(text("SELECT symbol, id FROM assets WHERE asset_type = 'stock'"))).all())
    sayac = {'durum': 'cekildi', 'hisse': 0, 'satir': 0, 'hata': 0}
    for sembol, yahoo in yahoo_kodlari().items():
        if sembol not in ids:
            continue
        try:
            satir = await asyncio.to_thread(indir, yahoo)
        except Exception:                                  # noqa: BLE001 — tek hisse zinciri bozmasın
            sayac['hata'] += 1
            continue
        for gun, tutar in satir:
            await db.execute(text(
                'INSERT INTO dividends (asset_id, ex_date, amount_try) VALUES (:a, :g, :t) '
                'ON CONFLICT (asset_id, ex_date) DO UPDATE SET amount_try = EXCLUDED.amount_try, fetched_at = now()'),
                {'a': ids[sembol], 'g': gun, 't': round(tutar, 6)})
        sayac['hisse'] += 1
        sayac['satir'] += len(satir)
        if indir is _indir:
            time.sleep(0.3)
    await db.commit()
    return sayac


async def _ana():
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool

    from app.core.ayarlar import ayarlar
    motor = create_async_engine(ayarlar().veritabani_url, poolclass=NullPool, connect_args=ayarlar().baglanti_ek)
    try:
        async with async_sessionmaker(motor, expire_on_commit=False)() as db:
            s = await guncelle(db)
    finally:
        await motor.dispose()
    print(f"Temettü · {s['durum']} · hisse: {s['hisse']} · satır: {s['satir']}", flush=True)


if __name__ == '__main__':
    asyncio.run(_ana())
