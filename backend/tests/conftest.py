"""Backend test ayarları: 'db' testleri, veritabanına ulaşılamıyorsa atlanır."""
import asyncio
import pytest

from app.core import veritabani


@pytest.fixture(scope='session')
def db_var():
    if not asyncio.run(_dene()):
        pytest.skip('PostgreSQL yok — önce proje kökünde: docker compose up -d')


async def _dene():
    ok = await veritabani.veritabani_kontrol()
    await veritabani.motor.dispose()       # bu döngüde açılan bağlantıları kapat
    return ok
