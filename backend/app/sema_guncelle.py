"""Var olan veritabanını yeni şema sürümüne taşır (docs/database/gocler/*.sql).

Çalıştırma (backend/ klasöründe):  python -m app.sema_guncelle
Her göç yalnız bir kez uygulanır: göçün oluşturduğu tablo zaten varsa atlanır. Tekrar çalıştırmak güvenlidir.
Yeni kurulumlarda gerekmez: docker compose ilk açılışta güncel schema.sql'i uygular.
"""
import asyncio
from pathlib import Path

from app.fiyat.depo import baglan

GOCLER = Path(__file__).resolve().parents[2] / 'docs' / 'database' / 'gocler'
# göç dosyası → uygulandığını gösteren (tablo, sütun); sütun None ise tablonun varlığına bakılır
KONTROL = {'v1.2_orders.sql': ('orders', None), 'v1.3_auto_topup_since.sql': ('portfolios', 'auto_topup_since')}


async def _ana():
    b = await baglan()
    try:
        for dosya, (tablo, sutun) in KONTROL.items():
            if sutun is None:
                var = await b.fetchval('SELECT to_regclass($1) IS NOT NULL', f'public.{tablo}')
            else:
                var = await b.fetchval('SELECT EXISTS (SELECT 1 FROM information_schema.columns '
                                       'WHERE table_name = $1 AND column_name = $2)', tablo, sutun)
            if var:
                print(f'✓ {dosya}: zaten uygulanmış')
                continue
            await b.execute((GOCLER / dosya).read_text(encoding='utf-8'))
            print(f'✅ {dosya} uygulandı')
    finally:
        await b.close()


if __name__ == '__main__':
    asyncio.run(_ana())
