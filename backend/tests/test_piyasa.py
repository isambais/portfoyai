"""Piyasa özeti: kurlar, reel TL katsayısı, yıllık enflasyon, kriz uyarısı, veri güncelliği."""
import pandas as pd
import pytest

from app.emir.hesap import bugun
from app.makro import depo, gecmis_yukle
from test_emir import ali, fiyat, istemci  # noqa: F401
from test_makro import bos_makro, calistir  # noqa: F401


@pytest.fixture(autouse=True)
def onbellek_temiz():
    from app.api import piyasa
    piyasa._ONBELLEK.clear()


@pytest.mark.db
def test_ozet(bos_makro, istemci, ali):
    g = bugun()
    rows = []
    for i in range(16):                                   # 16 ay TÜFE: her ay %2 artış
        ay = (pd.Timestamp(g.year, g.month, 1) - pd.DateOffset(months=16 - i)).normalize()
        rows.append(dict(seri='tufe', gozlem=ay, deger=100 * 1.02 ** i, available_at=depo.SERILER['tufe'][3](ay)))
    for gun, d in [(g - pd.Timedelta(days=3), 40.0), (g - pd.Timedelta(days=2), 42.0)]:
        gun = pd.Timestamp(gun)
        rows.append(dict(seri='usdtry_tcmb', gozlem=gun, deger=d, available_at=depo.SERILER['usdtry_tcmb'][3](gun)))
        rows.append(dict(seri='fonlama', gozlem=gun, deger=38.0, available_at=depo.SERILER['fonlama'][3](gun)))
    calistir(gecmis_yukle.yukle, pd.DataFrame(rows))
    fiyat('EURTRY', g - pd.Timedelta(days=2), 49.5)
    r = istemci.get('/api/v1/piyasa/ozet', headers=ali)
    assert r.status_code == 200, r.text
    o = r.json()
    k = {x['kod']: x['deger'] for x in o['kurlar']}
    assert k['USD'] == 42.0 and k['EUR'] == 49.5 and k['REEL'] > 1
    m = {x['ad']: x for x in o['makro']}
    assert m['Yıllık enflasyon']['deger'] == pytest.approx(100 * (1.02 ** 12 - 1), abs=0.1)
    assert m['Politika faizi']['deger'] == 38.0 and m['Dolar/TL']['yon'] == 'up'
    assert o['kriz'] and '%5' in o['kriz']                        # 40 → 42: %5 > %3 eşiği
    assert o['veri_eski'] is False


@pytest.mark.db
def test_ozet_bos_veride_cokmez(bos_makro, istemci, ali):
    o = istemci.get('/api/v1/piyasa/ozet', headers=ali).json()
    assert o['kriz'] is None and o['veri_eski'] is True and [x['kod'] for x in o['kurlar']] == ['TRY', 'REEL']


@pytest.mark.db
def test_fiyat_listesi(istemci, ali):
    from app.api import piyasa
    piyasa._LISTE.clear()
    g = bugun()
    for i in range(30):
        fiyat('THYAO', g - pd.Timedelta(days=29 - i), 100 + i)
    assert istemci.get('/api/v1/piyasa/fiyatlar').status_code == 401
    r = istemci.get('/api/v1/piyasa/fiyatlar', headers=ali)
    assert r.status_code == 200, r.text
    t = {x['sembol']: x for x in r.json()}['THYAO']
    assert t['fiyat'] == 129 and t['degisim_1g'] == pytest.approx(100 * (129 / 128 - 1), abs=0.01)
    assert t['degisim_1h'] == pytest.approx(100 * (129 / 124 - 1), abs=0.01) and t['degisim_1y'] is None
    assert len(t['seri']) == 30 and t['tur'] == 'stock' and t['sektor']
    assert {x['sembol']: x for x in r.json()}['BTC']['fiyat'] is None            # fiyatı olmayan varlık da listede
