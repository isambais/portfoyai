"""/health testleri. Veritabanı durumu SAHTE fonksiyonla verilir (mock):
böylece iki dal da (bağlı / bağlantı yok) veritabanı olmadan test edilir."""
import pytest
from fastapi.testclient import TestClient

from app.core import veritabani
from app.main import app


def _sahte(sonuc):
    async def kontrol():
        return sonuc
    return kontrol


def test_saglik_veritabani_bagli(monkeypatch):
    monkeypatch.setattr(veritabani, 'veritabani_kontrol', _sahte(True))
    with TestClient(app) as istemci:
        r = istemci.get('/health')
    assert r.status_code == 200
    assert r.json()['durum'] == 'ayakta' and r.json()['veritabani'] == 'bağlı'


def test_saglik_veritabani_yok_503(monkeypatch):
    monkeypatch.setattr(veritabani, 'veritabani_kontrol', _sahte(False))
    with TestClient(app) as istemci:
        r = istemci.get('/health')
    assert r.status_code == 503
    assert r.json()['durum'] == 'veritabani_yok'


def test_swagger_health_iceriyor():
    with TestClient(app) as istemci:
        r = istemci.get('/openapi.json')
    assert r.status_code == 200 and '/health' in r.json()['paths']


def test_olmayan_yol_404():
    with TestClient(app) as istemci:
        assert istemci.get('/boyle-bir-yol-yok').status_code == 404
