"""Simülatör · Paramı nerede tutsam: gerçek aylık fiyatlarla 7 seçenek."""
import numpy as np
import pandas as pd
import pytest

from app.api import simulasyon
from conftest import sorgu
from test_emir import BUGUN, ali, istemci  # noqa: F401

pytestmark = pytest.mark.db
YOL = '/api/v1/simulasyon/nerede'


@pytest.fixture(autouse=True)
def onbellek_temiz():
    simulasyon._ONBELLEK.clear()


def fiyat_gecmisi(gun_sayisi=560):
    gunler = pd.bdate_range(end=pd.Timestamp(BUGUN), periods=gun_sayisi)
    rng = np.random.default_rng(3)
    satir = []
    for s, m in [('XU100', 0.0008), ('XAU_G', 0.0012), ('USDTRY', 0.0009), ('EURTRY', 0.001), ('XAG_G', 0.0006)]:
        v = 100 * np.exp(np.cumsum(rng.normal(m, 0.01, gun_sayisi)))
        satir += [f"((SELECT id FROM assets WHERE symbol = '{s}'), '{g.date()}', {x:.6f}, {x:.6f}, 'ok', 1)" for g, x in zip(gunler, v)]
    sorgu('INSERT INTO prices_daily (asset_id, trade_date, close, close_try, quality, fetch_run_id) VALUES ' + ','.join(satir))


def test_nerede_gercek_veriyle(istemci, ali):  # noqa: F811
    assert istemci.get(YOL).status_code == 401
    assert istemci.get(YOL, headers=ali).status_code == 409                 # fiyat yok
    fiyat_gecmisi()
    r = istemci.get(YOL, headers=ali, params=dict(baslangic=10000, aylik=1000, yil=1))
    assert r.status_code == 200, r.text
    o = r.json()
    assert o['months'] == 12 and o['invested'] == 22000 and len(o['cpi']) == 13
    k = {x['key']: x for x in o['results']}
    assert list(k) == ['portfoyai', 'altin', 'xu100', 'mevduat', 'usd', 'eur', 'yastik']
    assert k['yastik']['nominal'][-1] == 22000 and k['yastik']['nominal'][0] == 10000
    assert k['altin']['nominal'][0] < 10000                               # alış farkı düşülür
    assert all(len(x['nominal']) == 13 and len(x['real']) == 13 for x in o['results'])
    assert k['portfoyai']['nominal'][-1] != k['xu100']['nominal'][-1] and k['portfoyai']['nominal'][-1] > 0
    assert istemci.get(YOL, headers=ali, params=dict(yil=5)).status_code == 409   # 5 yıllık geçmiş yok
    assert istemci.get(YOL, headers=ali, params=dict(baslangic=0, aylik=0)).status_code == 422
