"""Bağlantı hataları: veritabanı kapalıyken 500 değil 503 + kod; beklenmeyen hata 500 + kod; /health 503."""
import socket

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.main import uygulama_olustur, veritabani_hatasi_mi


def _istemci():
    app = uygulama_olustur()

    @app.get('/_db_yok')
    async def db_yok():
        try:
            raise ConnectionRefusedError(111, 'Connect call failed')
        except ConnectionRefusedError as e:
            raise OperationalError('SELECT 1', {}, e) from e

    @app.get('/_bozuk')
    async def bozuk():
        raise ValueError('hata')

    return TestClient(app, raise_server_exceptions=False)


def test_hata_siniflama():
    assert veritabani_hatasi_mi(ConnectionRefusedError(111, 'x'))
    assert veritabani_hatasi_mi(socket.timeout())
    assert not veritabani_hatasi_mi(ValueError('x')) and not veritabani_hatasi_mi(KeyError('a'))


def test_db_yok_503():
    c = _istemci()
    y = c.get('/_db_yok')
    assert y.status_code == 503 and y.headers['Retry-After'] == '5'
    assert y.json()['kod'] == 'veritabani_yok' and 'tekrar dene' in y.json()['detail']
    en = c.get('/_db_yok', headers={'Accept-Language': 'en'}).json()
    assert en['detail'] == "The server can't reach its data right now. Try again shortly."


def test_beklenmeyen_500():
    y = _istemci().get('/_bozuk')
    assert y.status_code == 500 and y.json()['kod'] == 'sunucu_hatasi' and y.json()['istek']
