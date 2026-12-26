"""Hesabımı sil (FR-013): şifre + SİL onayı; her şey silinir; token artık çalışmaz; başkası etkilenmez."""
import pytest

from conftest import sorgu
from test_emir import ali, istemci  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
S = '/api/v1/auth/hesap-sil'


def test_hesap_sil(istemci, ali):  # noqa: F811
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    istemci.post('/api/v1/gercek-hesaplar', headers=ali, json={'ad': 'Maaş', 'tur': 'vadesiz', 'bakiye': 1500})
    istemci.post('/api/v1/gercek-hesaplar', headers=ayse, json={'ad': 'Ayşe', 'tur': 'vadesiz', 'bakiye': 10})
    pf = istemci.get('/api/v1/portfoyler', headers=ali).json()
    assert istemci.post(S, headers=ali, json={'sifre': 'Portfoy2026', 'onay': 'sil değil'}).status_code == 422
    assert istemci.post(S, headers=ali, json={'sifre': 'yanlis', 'onay': 'SİL'}).status_code == 400
    assert sorgu("SELECT count(*) FROM users") == 2
    assert istemci.post(S, headers=ali, json={'sifre': 'Portfoy2026', 'onay': 'sil'}).status_code == 204
    assert sorgu("SELECT count(*) FROM users") == 1
    assert sorgu("SELECT count(*) FROM tracked_accounts") == 1                 # yalnız Ayşe'ninki kaldı
    if pf:
        assert sorgu(f"SELECT count(*) FROM portfolios WHERE id = '{pf[0]['id']}'") == 0
    assert sorgu("SELECT count(*) FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.full_name IS NULL") == 0
    assert istemci.get('/api/v1/auth/ben', headers=ali).status_code == 401    # token artık geçersiz
    assert istemci.post('/api/v1/auth/giris', json={'kimlik': 'ali@ornek.com', 'sifre': 'Portfoy2026'}).status_code == 401
    assert istemci.get('/api/v1/auth/ben', headers=ayse).status_code == 200
