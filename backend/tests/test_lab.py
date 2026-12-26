"""Simülatör · Ajan laboratuvarı: gerçek deney dosyalarından sonuçlar + en kötü aylar."""
import pytest

from app.api import simulasyon
from test_emir import ali, istemci  # noqa: F401
from test_simulasyon import fiyat_gecmisi

pytestmark = pytest.mark.db
Y = '/api/v1/simulasyon/lab'


@pytest.fixture(autouse=True)
def onbellek_temiz():
    simulasyon._ONBELLEK.clear()


def test_lab(istemci, ali):  # noqa: F811
    assert istemci.get(Y).status_code == 401
    o = istemci.get(Y, headers=ali).json()
    d = {x['kod']: x for x in o['deneyler']}
    assert o['aralik'] == '2023–2025' and d['sac_kan_ssl']['uygulamada'] and len(d['sac_kan_ssl']['olcu']['sharpe']['seedler']) == 5
    assert d['esit']['tur'] == 'karsilastirma' and d['esit']['p'] is None and 0 <= d['ppo_mlp_nossl']['p'] <= 1
    assert abs(d['sac_kan_ssl']['olcu']['sharpe']['ort'] - (-0.1296)) < 0.001
    assert o['kapi'] and o['kapi']['gecti'] is False and len(o['kapi']['sartlar']) == 3
    assert o['ezber'] and o['bant'] and o['on_egitim']
    v = istemci.get(Y, headers=ali, params=dict(donem='dogrulama', para='reel_TL')).json()
    assert v['aralik'] == '2021–2022' and {x['kod'] for x in v['deneyler']} >= {'sac_kan_ssl', 'ppo_mlp_ssl', 'ppo_mlp_nossl', 'esit', 'borsa'}
    assert istemci.get(Y, headers=ali, params=dict(donem='x')).status_code == 422


def test_kotu_aylar(istemci, ali):  # noqa: F811
    assert istemci.get(f'{Y}/kotu-aylar', headers=ali).status_code == 409
    fiyat_gecmisi(1300)
    r = istemci.get(f'{Y}/kotu-aylar', headers=ali)
    assert r.status_code == 200, r.text
    o = r.json()
    assert len(o['aylar']) == 5 and o['aylar'][0]['getiri'] <= o['aylar'][-1]['getiri']
    assert all(abs(sum(a['dagilim'].values()) - 100) < 2 for a in o['aylar'])


def test_cok_varlik():
    # laboratuvar modelin tanıdığı 66 varlığın hepsiyle çalışabilmeli
    assert len(simulasyon.GecmisIstek(varliklar=[f'X{i}' for i in range(66)], baslangic=2023, bitis=2026).varliklar) == 66
