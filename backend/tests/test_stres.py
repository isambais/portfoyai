"""Simülatör · Stres testi: senaryolar, gerçek veriden duyarlılıklar, geçmiş dönem tekrarı."""
import pytest

from app.api import simulasyon
from test_emir import ali, istemci  # noqa: F401
from test_simulasyon import fiyat_gecmisi

pytestmark = pytest.mark.db
Y = '/api/v1/simulasyon/stres'


@pytest.fixture(autouse=True)
def onbellek_temiz():
    simulasyon._ONBELLEK.clear()


def test_senaryolar_ve_hesap(istemci, ali):  # noqa: F811
    assert istemci.get(f'{Y}/senaryolar').status_code == 401
    s = istemci.get(f'{Y}/senaryolar', headers=ali).json()
    assert [x['id'] for x in s] == ['usd', 'gold', 'bist', 'rate']          # fiyat yok: geçmiş kriz de yok
    w = {'XAU_G': 40, 'USDTRY': 20, 'XAG_G': 20, 'MEVDUAT': 20}
    govde = dict(agirliklar=w, deger=10000, sok={'usd': 20})
    assert istemci.post(f'{Y}/hesapla', headers=ali, json=govde).status_code == 409
    fiyat_gecmisi()
    r = istemci.post(f'{Y}/hesapla', headers=ali, json=govde)
    assert r.status_code == 200, r.text
    o = r.json()
    v = {x['kod']: x for x in o['varliklar']}
    assert v['USDTRY']['yuzde'] == 20 and v['USDTRY']['kaynak'] == 'tanim'
    assert v['XAU_G']['yuzde'] == 20 and v['MEVDUAT']['yuzde'] == 0           # gram altın = ons × dolar
    assert v['XAG_G']['kaynak'] == 'gecmis' and o['ay'] >= 18
    assert abs(o['toplam_tl'] - sum(x['tl'] for x in o['varliklar'])) < 0.05
    assert abs(o['sonra'] - 10000 - o['toplam_tl']) < 0.05 and o['gercek_tl'] is None
    b = istemci.post(f'{Y}/hesapla', headers=ali, json=dict(agirliklar=w, sok={'gold': -50, 'usd': -50})).json()
    assert all(x['yuzde'] >= -100 for x in b['varliklar'])
    for kotu in [{'XAU_G': 50}, {'YOK': 50, 'XAU_G': 50}, {}]:
        assert istemci.post(f'{Y}/hesapla', headers=ali, json=dict(agirliklar=kotu, sok={})).status_code == 422
    assert istemci.post(f'{Y}/hesapla', headers=ali, json=dict(agirliklar=w, sok={'usd': 999})).status_code == 422


def test_donem_soku():
    import pandas as pd
    g = pd.bdate_range('2018-07-02', '2018-09-28')
    px = pd.DataFrame({'USDTRY': 4.8, 'XAU_G': 190.0, 'XU100': 95000.0}, index=g)
    px.loc['2018-08-01':, 'USDTRY'] = 6.0
    px.loc['2018-08-01':, 'XAU_G'] = 237.5
    px.loc['2018-08-01':, 'XU100'] = 90250.0
    faiz = pd.Series([17.75, 24.0], index=pd.to_datetime(['2018-07-01', '2018-08-15']))
    s = simulasyon._donem_soku(px, faiz, simulasyon.date(2018, 7, 31), simulasyon.date(2018, 8, 31))
    assert (s.usd, s.gold, s.bist, s.rate) == (25, 0, -5, 6)
    assert simulasyon._sok_yazisi(s) == 'Dolar +%25, Faiz +6 puan, Borsa −%5'
    assert simulasyon._donem_degisimi(px, faiz, 'NAKIT', simulasyon.date(2018, 7, 31), simulasyon.date(2018, 8, 31)) == 0
