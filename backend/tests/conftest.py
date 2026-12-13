"""Backend test ayarları.

- Testler AYRI bir veritabanında çalışır (portfoyai_test): geliştirme verin silinmez.
- Anahtarlar test için rastgele üretilir; .env'deki gerçek anahtarlar kullanılmaz.
- 'db' testleri PostgreSQL yoksa atlanır.
"""
import asyncio
import base64
import os
import secrets
from pathlib import Path

# Uygulama içe aktarılmadan ÖNCE: test ortamı, test veritabanı, test anahtarları
os.environ['ORTAM'] = 'test'
os.environ['POSTGRES_DB'] = os.environ.get('POSTGRES_TEST_DB', 'portfoyai_test')
for _ad in ('VERI_ANAHTARI', 'HMAC_ANAHTARI', 'JWT_ANAHTARI'):
    os.environ[_ad] = base64.b64encode(secrets.token_bytes(32)).decode()

import asyncpg                       # noqa: E402
import pytest                        # noqa: E402

from app.core import bildirim        # noqa: E402
from app.core.ayarlar import ayarlar  # noqa: E402

SEMA = Path(__file__).resolve().parents[2] / 'docs' / 'database' / 'schema.sql'


async def _baglan(veritabani):
    a = ayarlar()
    return await asyncpg.connect(user=a.postgres_user, password=a.postgres_password, host=a.postgres_host,
                                 port=a.postgres_port, database=veritabani, timeout=3)


async def _test_db_hazirla() -> bool:
    """portfoyai_test yoksa oluşturur ve schema.sql'i yükler."""
    ad = ayarlar().postgres_db
    try:
        yonetim = await _baglan('postgres')
    except Exception:
        return False
    try:
        if not await yonetim.fetchval('SELECT 1 FROM pg_database WHERE datname = $1', ad):
            await yonetim.execute(f'CREATE DATABASE "{ad}"')
    finally:
        await yonetim.close()
    b = await _baglan(ad)
    try:
        tablo = await b.fetchval("SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")
        if tablo == 0:
            await b.execute(SEMA.read_text(encoding='utf-8'))
    finally:
        await b.close()
    return True


async def _calistir(sql):
    b = await _baglan(ayarlar().postgres_db)
    try:
        return await b.fetchval(sql)
    finally:
        await b.close()


def sorgu(sql):
    """Testlerden veritabanına doğrudan tek değerlik sorgu."""
    return asyncio.run(_calistir(sql))


@pytest.fixture(scope='session')
def db_var():
    if not asyncio.run(_test_db_hazirla()):
        pytest.skip('PostgreSQL yok — önce proje kökünde: docker compose up -d')


@pytest.fixture
def temiz_db(db_var):
    """Her test boş tablolarla başlar."""
    sorgu('TRUNCATE users, consent_documents RESTART IDENTITY CASCADE')
    bildirim.GIDEN.clear()
