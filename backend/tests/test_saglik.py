"""Backend iskelet testleri: sunucu gerçekten açılmadan, TestClient ile istek atılır."""
from fastapi.testclient import TestClient

from app.main import app

istemci = TestClient(app)


def test_saglik_200_ve_ayakta():
    r = istemci.get('/health')
    assert r.status_code == 200
    v = r.json()
    assert v['durum'] == 'ayakta'
    assert v['surum'] and v['ortam'] and v['zaman_utc']


def test_swagger_health_iceriyor():
    """Swagger dokümanı otomatik üretiliyor ve /health içinde (NFR-049)."""
    r = istemci.get('/openapi.json')
    assert r.status_code == 200
    assert '/health' in r.json()['paths']


def test_olmayan_yol_404():
    assert istemci.get('/boyle-bir-yol-yok').status_code == 404
