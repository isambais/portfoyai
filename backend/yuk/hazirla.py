"""Yük testi veritabanı (İP9 · NFR-042): ayrı bir 'portfoyai_yuk' veritabanı kurar, gerçek veriye dokunmaz.

İçerik: güncel şema · 68 varlık · 300 iş günü sentetik fiyat (bugüne kadar) · makro · N kullanıcı, her birine
3–6 varlıklı bir sanal portföy, birkaç gerçekleşmiş alım (pozisyon) ve günlük değerler. Her kullanıcı için 2 saatlik
erişim token'ı yuk/tokenlar.json dosyasına yazılır (dosya .gitignore'da).

Çalıştırma (backend/):  python -m yuk.hazirla [kullanıcı sayısı, varsayılan 200]
"""
import asyncio
import json
import os
import random
import sys
from datetime import timedelta
from pathlib import Path

DB = 'portfoyai_yuk'
os.environ['POSTGRES_DB'] = DB
os.environ.setdefault('ISTEK_SINIRI', '0')

import numpy as np                                     # noqa: E402
import pandas as pd                                    # noqa: E402

from app.core.ayarlar import ayarlar                   # noqa: E402
from app.core.guvenlik import eposta_normal, erisim_token_uret, ozet, sifre_hashle, sifrele, telefon_normal  # noqa: E402
from app.varlik_yukle import satirlar                  # noqa: E402

SEMA = Path(__file__).resolve().parents[2] / 'docs' / 'database' / 'schema.sql'
TOKENLAR = Path(__file__).with_name('tokenlar.json')


async def _baglan(veritabani):
    import asyncpg
    a = ayarlar()
    return await asyncpg.connect(user=a.postgres_user, password=a.postgres_password, host=a.postgres_host,
                                 port=a.postgres_port, database=veritabani)


async def kur(n: int):
    y = await _baglan('postgres')
    await y.execute(f'DROP DATABASE IF EXISTS "{DB}" WITH (FORCE)')
    await y.execute(f'CREATE DATABASE "{DB}"')
    await y.close()
    b = await _baglan(DB)
    try:
        await b.execute(SEMA.read_text(encoding='utf-8'))
        await b.executemany('INSERT INTO assets (symbol, name, asset_type, sector, quote_currency, tradable) '
                            'VALUES ($1, $2, $3, $4, $5, $6)',
                            [(r['symbol'], r['name'], r['asset_type'], r['sector'], r['quote_currency'], r['tradable'])
                             for r in satirlar()])
        run = await b.fetchval("INSERT INTO fetch_runs (source, finished_at, status) VALUES ('yfinance', now(), 'ok') RETURNING id")
        varlik = await b.fetch('SELECT id, symbol, tradable FROM assets')
        gunler = pd.bdate_range(end=pd.Timestamp.today().normalize(), periods=300)
        rng = np.random.default_rng(0)
        kayit = []
        for v in varlik:
            seri = 100 * np.exp(np.cumsum(rng.normal(0.0004, 0.015, len(gunler))))
            kayit += [(v['id'], g.date(), float(x), float(x), 'ok', run) for g, x in zip(gunler, seri)]
        await b.copy_records_to_table('prices_daily', records=kayit,
                                      columns=['asset_id', 'trade_date', 'close', 'close_try', 'quality', 'fetch_run_id'])
        islem = [v for v in varlik if v['tradable']]
        tokenlar = []
        for i in range(n):
            e, t = eposta_normal(f'yuk{i}@ornek.com'), telefon_normal(f'0530 {i // 10000:03d} {(i // 100) % 100:02d} {i % 100:02d}')
            uid = await b.fetchval(
                'INSERT INTO users (full_name, email_enc, email_hash, phone_enc, phone_hash, password_hash, status, '
                "email_verified_at) VALUES ($1, $2, $3, $4, $5, $6, 'active', now()) RETURNING id",
                f'Yük {i}', sifrele(e), ozet(e), sifrele(t), ozet(t), sifre_hashle('Portfoy2026') if i == 0 else 'x')
            pid = await b.fetchval("INSERT INTO portfolios (user_id, name, kind, cash, initial_capital) "
                                   "VALUES ($1, 'Yük testi', 'virtual', 100000, 100000) RETURNING id", uid)
            sec = random.Random(i).sample(islem, random.Random(i).randint(3, 6))
            await b.executemany('INSERT INTO portfolio_universe (portfolio_id, asset_id) VALUES ($1, $2)', [(pid, v['id']) for v in sec])
            await b.execute("INSERT INTO cash_movements (portfolio_id, kind, amount) VALUES ($1, 'initial', 100000)", pid)
            await b.executemany('INSERT INTO holdings (portfolio_id, asset_id, quantity, avg_cost_try) VALUES ($1, $2, 50, 100)',
                                [(pid, v['id']) for v in sec[:2]])
            tokenlar.append(dict(token=erisim_token_uret(uid, 'user', sure=timedelta(hours=2)), portfoy=str(pid)))
        TOKENLAR.write_text(json.dumps(tokenlar), encoding='utf-8')
    finally:
        await b.close()
    print(f'{DB} hazır · {n} kullanıcı/portföy · {len(gunler)} gün × {len(varlik)} varlık fiyat · tokenlar: {TOKENLAR.name}')


if __name__ == '__main__':
    asyncio.run(kur(int(sys.argv[1]) if len(sys.argv) > 1 else 200))
