"""Profil · /auth/ben: üyelik tarihi, KVKK onayı, iki adımlı doğrulama (FR-005, FR-007)."""
import pytest

from test_emir import ali, istemci  # noqa: F401

pytestmark = pytest.mark.db


def test_ben_profil_bilgileri(istemci, ali):  # noqa: F811
    assert istemci.get('/api/v1/auth/ben').status_code == 401
    b = istemci.get('/api/v1/auth/ben', headers=ali).json()
    assert b['uye_tarihi'] and b['iki_adim'] is True
    assert b['kvkk_surum'] and b['kvkk_tarih']                 # kayıtta KVKK metni onaylanır


def test_ad_guncelle(istemci, ali):  # noqa: F811
    r = istemci.patch('/api/v1/auth/ben', headers=ali, json={'ad_soyad': '  Ali   Yılmaz  '})
    assert r.status_code == 200 and r.json()['ad_soyad'] == 'Ali Yılmaz'
    assert istemci.get('/api/v1/auth/ben', headers=ali).json()['ad_soyad'] == 'Ali Yılmaz'
    assert istemci.patch('/api/v1/auth/ben', headers=ali, json={'ad_soyad': 'A'}).status_code == 422
    assert istemci.patch('/api/v1/auth/ben', json={'ad_soyad': 'Ali Veli'}).status_code == 401
