"""Var olan veritabanını yeni şema sürümüne taşır (docs/database/gocler/*.sql).

Çalıştırma (backend/ klasöründe):  python -m app.sema_guncelle
Her göç yalnız bir kez uygulanır: göçün oluşturduğu tablo zaten varsa atlanır. Tekrar çalıştırmak güvenlidir.
Yeni kurulumlarda gerekmez: docker compose ilk açılışta güncel schema.sql'i uygular.
"""
import asyncio
from pathlib import Path

from app.fiyat.depo import baglan

GOCLER = Path(__file__).resolve().parents[2] / 'docs' / 'database' / 'gocler'
# göç dosyası → uygulandığını gösteren tablo
KONTROL = {'v1.2_orders.sql': 'orders'}


async def _ana():
    b = await baglan()
    try:
        for dosya, tablo in KONTROL.items():
            var = await b.fetchval('SELECT to_regclass($1) IS NOT NULL', f'public.{tablo}')
            if var:
                print(f'✓ {dosya}: zaten uygulanmış ({tablo} var)')
                continue
            await b.execute((GOCLER / dosya).read_text(encoding='utf-8'))
            print(f'✅ {dosya} uygulandı')
    finally:
        await b.close()


if __name__ == '__main__':
    asyncio.run(_ana())
