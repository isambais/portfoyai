"""Verilerimi indir (FR-012): kişisel veriler tek JSON; gizli alanlar yok; yalnız kendi verin."""
import json

import pytest

from test_emir import ali, istemci  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
V = '/api/v1/auth/verilerim'


def test_verilerim(istemci, ali):  # noqa: F811
    istemci.post('/api/v1/gercek-hesaplar', headers=ali, json={'ad': 'Maaş', 'tur': 'vadesiz', 'bakiye': 1500})
    istemci.patch('/api/v1/auth/gizlilik', headers=ali, json={'kampanya_eposta': True})
    r = istemci.get(V, headers=ali)
    assert r.status_code == 200
    d = r.json()
    assert d['profil']['eposta'] == 'ali@ornek.com'
    assert '*' not in d['profil']['telefon']                       # kendi verisi: maskesiz
    assert len(d['oturumlar']) == 1 and d['gercek_hesaplar'][0]['name'] == 'Maaş'
    assert d['gizlilik_tercihleri'][0]['marketing_email'] is True
    assert {o['belge'] for o in d['onaylar']} >= {'kvkk'}
    assert d['ozet']['gercek_hesaplar'] == 1
    metin = json.dumps(d)
    for gizli in ('password_hash', 'refresh_token_hash', 'code_hash', 'email_enc', 'pin_anahtari', 'expo_token'):
        assert gizli not in metin
    # başkasının verisi karışmaz
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    d2 = istemci.get(V, headers=ayse).json()
    assert d2['gercek_hesaplar'] == [] and d2['profil']['eposta'] == 'ayse@ornek.com'
    assert istemci.get(V).status_code == 401
