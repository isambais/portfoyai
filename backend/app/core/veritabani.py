"""PostgreSQL bağlantısı: SQLAlchemy 2 (asenkron) + asyncpg.

motor   : bağlantı havuzu — uygulama boyunca BİR tane
Oturum  : her istek için yeni bir oturum üretir
"""
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.ayarlar import ayarlar

motor = create_async_engine(
    ayarlar().veritabani_url,
    # Yük testi (İP9): her bağlantı alımında SELECT 1 (pool_pre_ping) yük altında gecikmeyi artırıyordu; onun yerine
    # bağlantılar 30 dk'da bir yenilenir. Havuz: süreç başına 10 + 10 (4 süreç × 20 < PostgreSQL'in 100 bağlantı sınırı).
    pool_size=10,
    max_overflow=10,
    pool_recycle=1800,
    pool_timeout=10,
    connect_args={'timeout': 3},          # veritabanı yoksa 3 sn'de vazgeç (istek asılı kalmasın)
)
Oturum = async_sessionmaker(motor, expire_on_commit=False)


async def oturum_al():
    """FastAPI bağımlılığı: istek başında oturum açar, istek bitince kapatır."""
    async with Oturum() as oturum:
        yield oturum


async def veritabani_kontrol() -> bool:
    """Veritabanına gerçekten sorgu atılabiliyor mu? (SELECT 1)"""
    try:
        async with motor.connect() as baglanti:
            await baglanti.execute(text('SELECT 1'))
        return True
    except Exception:
        return False
