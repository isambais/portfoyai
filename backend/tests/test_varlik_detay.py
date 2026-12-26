"""Varlık sayfası: mum serisi, getiri/risk, pozisyon ve işlem noktaları, temettü, AI öneri payı."""
import pytest

from conftest import sorgu
from test_emir import BUGUN, G1, PF, ali, emir, fiyat, gerceklestir, istemci, portfoy  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
V = '/api/v1/varliklar'


def test_detay(istemci, ali, portfoy):  # noqa: F811
    assert istemci.get(f'{V}/YOK/detay', headers=ali).status_code == 404
    fiyat('XU100', BUGUN, 10000)
    fiyat('THYAO', BUGUN, 100)
    sorgu(f"UPDATE prices_daily SET open = 98, high = 103, low = 97 WHERE trade_date = '{BUGUN}'")
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    fiyat('THYAO', G1, 110)
    fiyat('XU100', G1, 10100)
    gerceklestir()
    sorgu(f"INSERT INTO dividends (asset_id, ex_date, amount_try) SELECT id, '{BUGUN}', 5 FROM assets WHERE symbol = 'THYAO'")
    d = istemci.get(f'{V}/thyao/detay', headers=ali, params={'donem': '1A', 'portfoy': portfoy}).json()
    assert d['sembol'] == 'THYAO' and d['son_fiyat'] == 110 and d['degisim_1g'] == pytest.approx(0.1)
    m = d['seri'][0]
    assert (m['a'], m['y'], m['d'], m['k']) == (98, 103, 97, 100)
    assert d['pozisyon']['islemler'][0]['yon'] == 'al' and d['pozisyon']['islemler'][0]['fiyat'] == 110
    assert d['pozisyon']['kar_zarar'] is not None and 0 < d['pozisyon']['pay'] < 1
    assert d['temettuler'][0]['tutar'] == 5 and d['temettu_verimi'] == pytest.approx(5 / 110, abs=1e-4)
    assert d['risk']['yuksek_52'] == 110 and d['alarm_sayisi'] == 0
    # portföy verilmezse pozisyon / öneri yok; başkasının portföyü 403
    assert istemci.get(f'{V}/THYAO/detay', headers=ali).json()['pozisyon'] is None
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(f'{V}/THYAO/detay', headers=ayse, params={'portfoy': portfoy}).status_code == 403
