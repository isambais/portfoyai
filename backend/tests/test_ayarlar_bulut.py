"""Bulut ayarı: DATABASE_URL tek satırdan bağlantı parçaları ve SSL çıkarılır."""
from app.core.ayarlar import Ayarlar


def test_database_url_ayristirma():
    a = Ayarlar(database_url='postgresql://neon_kul:s%40fre@ep-x.eu-central-1.aws.neon.tech/portfoyai?sslmode=require&channel_binding=require')
    assert (a.postgres_user, a.postgres_password, a.postgres_host, a.postgres_port, a.postgres_db) == (
        'neon_kul', 's@fre', 'ep-x.eu-central-1.aws.neon.tech', 5432, 'portfoyai')
    assert a.postgres_ssl and a.baglanti_ek == {'ssl': 'require', 'timeout': 10}
    assert a.veritabani_url.startswith('postgresql+asyncpg://neon_kul:')


def test_yerel_varsayilan():
    a = Ayarlar(database_url='', postgres_ssl=False)
    assert a.baglanti_ek == {'timeout': 3}


def test_yanlis_yapistirma_toleransi():
    for d in ['  "postgresql://k:s@h.neon.tech/db?sslmode=require"\n',
              'NEON_DATABASE_URL=postgresql://k:s@h.neon.tech/db?sslmode=require',
              'postgres://k:s@h.neon.tech/db?sslmode=require']:
        a = Ayarlar(database_url=d)
        assert (a.postgres_host, a.postgres_user, a.postgres_db, a.postgres_ssl) == ('h.neon.tech', 'k', 'db', True)


def test_ic_ice_yapistirma():
    a = Ayarlar(database_url='postgresql://k:s@h.c-9.eu-central-postgresql://k:s@h.c-9.eu-central-1.aws.neon.tech/db?sslmode=require')
    assert (a.postgres_host, a.postgres_db) == ('h.c-9.eu-central-1.aws.neon.tech', 'db')


def test_neon_pooler_dogrudan_adrese():
    a = Ayarlar(database_url='postgresql://k:s@ep-a-pooler.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=require')
    assert a.postgres_host == 'ep-a.c-9.eu-central-1.aws.neon.tech'
