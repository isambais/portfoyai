"""Portföy · iki yatırımı karşılaştır (FR-049): gerçek fiyatlar, 100'den başlar."""
import pytest

from test_emir import ali, istemci  # noqa: F401
from test_simulasyon import fiyat_gecmisi

pytestmark = pytest.mark.db
Y = '/api/v1/piyasa/karsilastir'


def test_karsilastir(istemci, ali):  # noqa: F811
    assert istemci.get(Y, params=dict(a='XAU_G', b='USDTRY')).status_code == 401
    assert istemci.get(Y, headers=ali, params=dict(a='XAU_G', b='USDTRY')).status_code == 409   # fiyat yok
    fiyat_gecmisi(60)
    o = istemci.get(Y, headers=ali, params=dict(a='XAU_G', b='USDTRY', gun=22)).json()
    assert len(o['tarihler']) == 23 and o['a']['seri'][0] == 100 and o['b']['seri'][0] == 100
    assert len(o['a']['seri']) == len(o['tarihler']) and o['a']['ad']
    assert abs(o['a']['getiri'] - (o['a']['seri'][-1] / 100 - 1)) < 0.001
    assert istemci.get(Y, headers=ali, params=dict(a='XAU_G', b='XAU_G')).status_code == 422
    assert istemci.get(Y, headers=ali, params=dict(a='XAU_G', b='YOK')).status_code == 404
