"""Gizlilik tercihleri: varsayılan hepsi kapalı; yalnız gönderilen değişir; kişiye özel."""
import pytest

from test_emir import ali, istemci  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
G = '/api/v1/auth/gizlilik'


def test_gizlilik(istemci, ali):  # noqa: F811
    g = istemci.get(G, headers=ali).json()
    assert g == {'tutarlari_gizle': False, 'kullanim_istatistigi': False, 'modele_katki': False, 'kampanya_eposta': False, 'guncelleme': None}
    g = istemci.patch(G, headers=ali, json={'tutarlari_gizle': True}).json()
    assert g['tutarlari_gizle'] is True and g['kampanya_eposta'] is False and g['guncelleme']
    g = istemci.patch(G, headers=ali, json={'kampanya_eposta': True, 'modele_katki': True}).json()
    assert g['tutarlari_gizle'] is True and g['kampanya_eposta'] is True and g['modele_katki'] is True
    g = istemci.patch(G, headers=ali, json={'tutarlari_gizle': False}).json()
    assert g['tutarlari_gizle'] is False and g['kampanya_eposta'] is True
    assert istemci.get(G, headers=ali).json() == g
    # boş istek bir şey değiştirmez; bilinmeyen alan yok sayılır
    assert istemci.patch(G, headers=ali, json={}).json() == g
    # başkasınınki ayrı
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(G, headers=ayse).json()['kampanya_eposta'] is False
