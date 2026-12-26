"""Simülatör · Ya şöyle yapsaydım?: gerçek portföyden başlangıç, gerçek fiyatlarla geçmiş, kayıtlı denemeler."""
import pytest

from app.api import simulasyon
from test_emir import ali, istemci  # noqa: F401
from test_portfoy import giris_basligi
from test_simulasyon import fiyat_gecmisi

pytestmark = pytest.mark.db
Y = '/api/v1/simulasyon/ikiz'
PF = '/api/v1/portfoyler'


@pytest.fixture(autouse=True)
def onbellek_temiz():
    simulasyon._ONBELLEK.clear()


def test_portfoy_ve_hesap(istemci, ali):  # noqa: F811
    assert istemci.get(f'{Y}/portfoy').status_code == 401
    bos = istemci.get(f'{Y}/portfoy', headers=ali).json()
    assert bos['portfoy_id'] is None and sum(bos['agirliklar'].values()) == 100
    pid = istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000, varliklar=['THYAO', 'XAU_G', 'USDTRY'])).json()['id']
    p = istemci.get(f'{Y}/portfoy', headers=ali, params={'portfoy_id': pid}).json()
    assert p['portfoy_id'] == pid and sum(p['agirliklar'].values()) == 100 and p['deger'] > 0
    v = {x['kod']: x for x in istemci.get(f'{Y}/varliklar', headers=ali).json()}
    assert v['XAU_G']['grup'] == 'Altın ve gümüş' and v['MEVDUAT']['grup'] == 'Faiz ve fon' and 'XU100' not in v

    deneme = {'XAU_G': 40, 'USDTRY': 30, 'MEVDUAT': 30}
    assert istemci.post(f'{Y}/hesapla', headers=ali, json=dict(agirliklar=deneme, yil=1)).status_code == 409   # fiyat yok
    fiyat_gecmisi()
    r = istemci.post(f'{Y}/hesapla', headers=ali, json=dict(agirliklar=deneme, karsilastir={'XU100': 0, 'XAU_G': 40, 'XAG_G': 30, 'NAKIT': 30},
                                                          yil=1, baslangic=10000))
    assert r.status_code == 200, r.text
    o = r.json()
    assert len(o['aylar']) == 13 and len(o['deneme']['degerler']) == 13 and o['deneme']['degerler'][0] == 10000
    assert o['karsilastirma']['olcu']['en_kotu'] <= 0 and o['deneme']['olcu']['toplam'] != o['karsilastirma']['olcu']['toplam']
    for kotu in [{'XAU_G': 50, 'USDTRY': 50}, {'XAU_G': 40, 'USDTRY': 40}, {'XAU_G': 100}, {'YOK': 50, 'XAU_G': 50}]:
        assert istemci.post(f'{Y}/hesapla', headers=ali, json=dict(agirliklar=kotu)).status_code == 422
    assert istemci.post(f'{Y}/hesapla', headers=ali, json=dict(agirliklar=deneme, yil=5)).status_code == 409


def test_denemeler(istemci, ali):  # noqa: F811
    d = istemci.post(f'{Y}/denemeler', headers=ali, json=dict(ad='Altın ağırlıklı', agirliklar={'XAU_G': 40, 'USDTRY': 30, 'MEVDUAT': 30, 'THYAO': 0}))
    assert d.status_code == 201 and d.json()['agirliklar'] == {'XAU_G': 40, 'USDTRY': 30, 'MEVDUAT': 30}
    assert istemci.post(f'{Y}/denemeler', headers=ali, json=dict(ad='x', agirliklar={'XAU_G': 60, 'USDTRY': 40})).status_code == 422
    liste = istemci.get(f'{Y}/denemeler', headers=ali).json()
    assert [x['ad'] for x in liste] == ['Altın ağırlıklı']
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(f'{Y}/denemeler', headers=ayse).json() == []
    assert istemci.delete(f"{Y}/denemeler/{liste[0]['id']}", headers=ayse).status_code == 404
    assert istemci.delete(f"{Y}/denemeler/{liste[0]['id']}", headers=ali).status_code == 204
    assert istemci.get(f'{Y}/denemeler', headers=ali).json() == []
