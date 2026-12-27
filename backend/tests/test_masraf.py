"""Simülatör · Masraf hesapla: oranlar dosyadan, örnek getiriler gerçek veriden, hesap backend'de."""
import pytest

from app.api import simulasyon
from test_emir import ali, istemci  # noqa: F401
from test_simulasyon import fiyat_gecmisi

pytestmark = pytest.mark.db


@pytest.fixture(autouse=True)
def onbellek_temiz():
    simulasyon._ONBELLEK.clear()


def test_masraf_hesabi(istemci, ali):  # noqa: F811
    assert istemci.get('/api/v1/simulasyon/masraf').status_code == 401
    o = istemci.get('/api/v1/simulasyon/masraf/oranlar', headers=ali).json()
    t = {x['kod']: x for x in o['turler']}
    assert list(t) == ['hisse', 'altin', 'usd', 'eur', 'mevduat', 'fon', 'tahvil'] and o['gecerlilik']
    assert t['hisse']['ornek_getiri'] == 35 and t['hisse']['getiri_kaynagi'] == 'Örnek değer'   # fiyat yok → dosyadaki
    r = istemci.get('/api/v1/simulasyon/masraf', headers=ali, params=dict(tur='hisse', tutar=10000, ay=12, brut=35, islem=2)).json()
    s = r['sonuc']
    assert s['brut'] == 3500 and s['tur_sayisi'] == 2
    k = {x['kod']: x['tl'] for x in s['kalemler']}
    assert k == {'commission': 80.0, 'spread': 20.0} and s['net'] == 3400 and s['toplam_masraf'] == 100
    assert r['sakin']['toplam_masraf'] == 50 and len(r['digerleri']) == 7
    assert r['digerleri'][0]['net'] >= r['digerleri'][-1]['net']
    m = istemci.get('/api/v1/simulasyon/masraf', headers=ali, params=dict(tur='mevduat', tutar=10000, ay=12, brut=40)).json()
    assert m['sakin'] is None and {x['kod'] for x in m['sonuc']['kalemler']} == {'stopaj'} and m['sonuc']['net'] == 3400
    assert istemci.get('/api/v1/simulasyon/masraf', headers=ali, params=dict(tur='yok')).status_code == 422
    assert r['para'] == 'TRY' and r['kur'] == 1
    assert istemci.get('/api/v1/simulasyon/masraf', headers=ali, params=dict(para='USD')).status_code == 409   # kur yok
    assert istemci.get('/api/v1/simulasyon/masraf', headers=ali, params=dict(para='GBP')).status_code == 422


def test_dolar_ve_euro_ile_tutar(istemci, ali):  # noqa: F811
    from test_emir import BUGUN, fiyat
    fiyat('USDTRY', BUGUN, 40)
    fiyat('EURTRY', BUGUN, 45)
    u = istemci.get('/api/v1/simulasyon/masraf', headers=ali, params=dict(tur='hisse', tutar=1000, ay=12, brut=35, islem=2, para='USD')).json()
    assert u['para'] == 'USD' and u['kur'] == 40 and u['sonuc']['brut'] == 350 and u['sonuc']['net'] == 340   # aynı birimde
    e = istemci.get('/api/v1/simulasyon/masraf', headers=ali, params=dict(tutar=1000, para='EUR')).json()
    assert e['para'] == 'EUR' and e['kur'] == 45


def test_ornek_getiri_gercek_veriden(istemci, ali):  # noqa: F811
    fiyat_gecmisi(gun_sayisi=820)                      # 3 yıldan fazla
    t = {x['kod']: x for x in istemci.get('/api/v1/simulasyon/masraf/oranlar', headers=ali).json()['turler']}
    assert t['hisse']['getiri_kaynagi'].startswith('Son 3 yılda BIST 100') and t['altin']['getiri_kaynagi'].startswith('Son 3 yılda gram altın')
    assert t['usd']['getiri_kaynagi'].startswith('Son 3 yılda dolar') and t['eur']['getiri_kaynagi'].startswith('Son 3 yılda euro')
    assert t['fon']['getiri_kaynagi'] == 'Örnek değer'
