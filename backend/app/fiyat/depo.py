"""Fiyat tablolarının okunup yazılması (asyncpg; toplu yükleme SQLAlchemy'den çok daha hızlı)."""
import csv
import json
from datetime import date
from decimal import Decimal
from pathlib import Path

import asyncpg
import pandas as pd

from app.core.ayarlar import ayarlar

PROJE = Path(__file__).resolve().parents[3]
VARLIK_CSV = PROJE / 'config' / 'varliklar.csv'


async def baglan() -> asyncpg.Connection:
    a = ayarlar()
    return await asyncpg.connect(user=a.postgres_user, password=a.postgres_password, host=a.postgres_host,
                                 port=a.postgres_port, database=a.postgres_db,
                                 **{**a.baglanti_ek, 'timeout': max(5, a.baglanti_ek['timeout'])})


def yahoo_kodlari() -> dict[str, dict]:
    """config/varliklar.csv → {sembol: {yahoo, tur, para}}."""
    with VARLIK_CSV.open(encoding='utf-8') as f:
        return {r['sembol']: dict(yahoo=r['yahoo'], tur=r['tur'], para=r['para_birimi']) for r in csv.DictReader(f)}


async def varlik_haritasi(b: asyncpg.Connection) -> pd.DataFrame:
    """Yahoo kodu → asset_id, tür, para birimi (index = yahoo)."""
    ids = {r['symbol']: r['id'] for r in await b.fetch('SELECT id, symbol FROM assets')}
    satir = [dict(yahoo=v['yahoo'], asset_id=ids[s], tur=v['tur'], para=v['para'])
             for s, v in yahoo_kodlari().items() if s in ids]
    return pd.DataFrame(satir).set_index('yahoo')


def ondalik(x: float) -> Decimal:
    return Decimal(f'{x:.6f}')


async def cekim_ac(b: asyncpg.Connection, raw_path: str | None = None) -> int:
    return await b.fetchval("INSERT INTO fetch_runs (source, raw_path) VALUES ('yfinance', $1) RETURNING id", raw_path)


async def cekim_kapat(b, run_id: int, durum: str, satir: int, deneme: int = 1, hata: str | None = None,
                      raw_path: str | None = None):
    await b.execute('UPDATE fetch_runs SET finished_at = now(), status = $2, rows_loaded = $3, attempt = $4, '
                    'error = $5, raw_path = COALESCE($6, raw_path) WHERE id = $1',
                    run_id, durum, satir, deneme, hata, raw_path)


async def satirlari_yaz(b: asyncpg.Connection, kayitlar: list[tuple]) -> int:
    """kayitlar: (asset_id, trade_date, close, close_try, quality, fetch_run_id).

    Geçici tabloya COPY, sonra INSERT … ON CONFLICT. Var olan bir gün yalnız tek durumda değişir: kayıt
    'filled' (gerçek fiyat yoktu, son bilinen fiyatla doldurulmuştu) ve yeni gelen değer gerçek fiyatsa.
    (ya da doldurulmuş değeri yeni bilgiyle değişmişse). Bu bir düzeltme değil, boşluğun doldurulmasıdır;
    gerçek fiyatlı ('ok', 'suspect') günler hiç değişmez.
    Tekrar çalıştırmak güvenlidir. Döner: eklenen + doldurulan satır sayısı.
    """
    if not kayitlar:
        return 0
    async with b.transaction():
        await b.execute('CREATE TEMP TABLE IF NOT EXISTS gecici_fiyat '
                        '(asset_id smallint, trade_date date, close numeric(18,6), close_try numeric(18,6), '
                        'quality text, fetch_run_id bigint) ON COMMIT DELETE ROWS')
        await b.copy_records_to_table('gecici_fiyat', records=kayitlar,
                                      columns=['asset_id', 'trade_date', 'close', 'close_try', 'quality',
                                               'fetch_run_id'])
        sonuc = await b.execute(
            'INSERT INTO prices_daily (asset_id, trade_date, close, close_try, quality, fetch_run_id) '
            'SELECT asset_id, trade_date, close, close_try, quality, fetch_run_id FROM gecici_fiyat '
            'ON CONFLICT (asset_id, trade_date) WHERE is_current DO UPDATE SET '
            'close = EXCLUDED.close, close_try = EXCLUDED.close_try, quality = EXCLUDED.quality, '
            'fetch_run_id = EXCLUDED.fetch_run_id '
            "WHERE prices_daily.quality = 'filled' "
            "AND (EXCLUDED.quality <> 'filled' OR EXCLUDED.close_try <> prices_daily.close_try)")
    return int(sonuc.split()[-1])


async def sorun_yaz(b: asyncpg.Connection, run_id: int, sorunlar: list[tuple]):
    """sorunlar: (asset_id, day, rule, detail dict)."""
    if sorunlar:
        await b.executemany('INSERT INTO data_quality_issues (fetch_run_id, asset_id, day, rule, detail) '
                            'VALUES ($1, $2, $3, $4, $5::jsonb)',
                            [(run_id, a, d, k, json.dumps(det, ensure_ascii=False)) for a, d, k, det in sorunlar])


async def son_gun(b: asyncpg.Connection) -> date | None:
    return await b.fetchval('SELECT max(trade_date) FROM prices_daily WHERE is_current')


async def kayitli(b: asyncpg.Connection, harita: pd.DataFrame, bas: date) -> tuple[pd.DataFrame, pd.DataFrame]:
    """bas'tan itibaren kayıtlı fiyatlar: (orijinal para birimi değeri, gerçek fiyat mı) geniş tablolar."""
    rows = await b.fetch('SELECT asset_id, trade_date, close, quality FROM prices_daily '
                         'WHERE is_current AND trade_date >= $1', bas)
    if not rows:
        bos = pd.DataFrame(columns=harita.index, dtype=float)
        return bos, bos.astype(bool)
    ters = {v: k for k, v in harita.asset_id.items()}
    df = pd.DataFrame([dict(date=pd.Timestamp(r['trade_date']), ticker=ters.get(r['asset_id']),
                            close=float(r['close']), ok=r['quality'] == 'ok') for r in rows]).dropna(subset=['ticker'])
    deger = df.pivot(index='date', columns='ticker', values='close').sort_index()
    gercek = df.pivot(index='date', columns='ticker', values='ok').reindex_like(deger)
    return deger, gercek.astype('boolean').fillna(False).astype(bool)


async def son_gercek_gunler(b: asyncpg.Connection) -> dict[int, date]:
    """Her varlığın gerçek fiyatlı ('ok') son günü."""
    rows = await b.fetch("SELECT asset_id, max(trade_date) AS d FROM prices_daily "
                         "WHERE is_current AND quality = 'ok' GROUP BY asset_id")
    return {r['asset_id']: r['d'] for r in rows}
