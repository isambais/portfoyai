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
