"""Gerçek hesaplarım: ekle / listele / bakiyeyi güncelle / sil; başkasının hesabı; sınırlar."""
import pytest

from test_emir import ali, istemci  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
Y = '/api/v1/gercek-hesaplar'


def test_hesaplar(istemci, ali):  # noqa: F811
    assert istemci.get(Y, headers=ali).json() == []
    r = istemci.post(Y, headers=ali, json={'ad': ' Maaş hesabım ', 'tur': 'vadesiz', 'bakiye': '18450.50'})
    assert r.status_code == 201
    h = r.json()[0]
    assert h['ad'] == 'Maaş hesabım' and h['tur'] == 'vadesiz' and float(h['bakiye']) == 18450.5 and h['not_'] is None
    istemci.post(Y, headers=ali, json={'ad': 'Vadeli', 'tur': 'vadeli', 'bakiye': 120000, 'not_': 'Yıllık %42'})
    # yalnız bakiye güncellenir, not kalır
    vid = istemci.get(Y, headers=ali).json()[1]['id']
    liste = istemci.patch(f'{Y}/{vid}', headers=ali, json={'bakiye': 125000}).json()
    assert float(liste[1]['bakiye']) == 125000 and liste[1]['not_'] == 'Yıllık %42'
    # not silinebilir
    assert istemci.patch(f'{Y}/{vid}', headers=ali, json={'not_': ''}).json()[1]['not_'] is None
    # geçersizler
    assert istemci.post(Y, headers=ali, json={'ad': '  ', 'tur': 'vadesiz', 'bakiye': 1}).status_code == 422
    assert istemci.post(Y, headers=ali, json={'ad': 'x', 'tur': 'kredi', 'bakiye': 1}).status_code == 422
    assert istemci.post(Y, headers=ali, json={'ad': 'x', 'tur': 'vadesiz', 'bakiye': -1}).status_code == 422
    # başkası göremez, değiştiremez
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(Y, headers=ayse).json() == []
    assert istemci.patch(f'{Y}/{vid}', headers=ayse, json={'bakiye': 1}).status_code == 404
    assert istemci.delete(f'{Y}/{vid}', headers=ayse).status_code == 404
    assert len(istemci.delete(f'{Y}/{vid}', headers=ali).json()) == 1


def test_en_fazla_20(istemci, ali):  # noqa: F811
    for i in range(20):
        assert istemci.post(Y, headers=ali, json={'ad': f'H{i}', 'tur': 'doviz', 'bakiye': 1}).status_code == 201
    assert istemci.post(Y, headers=ali, json={'ad': 'fazla', 'tur': 'doviz', 'bakiye': 1}).status_code == 409
