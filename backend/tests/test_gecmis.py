"""Simülatör · AI geçmişte işe yarar mıydı?: gerçek fiyatlarla 4 yöntem."""
import pytest

from app.api import simulasyon
from test_emir import ali, istemci  # noqa: F401
from test_simulasyon import fiyat_gecmisi

pytestmark = pytest.mark.db
Y = '/api/v1/simulasyon/gecmis/calistir'


@pytest.fixture(autouse=True)
def onbellek_temiz():
    simulasyon._ONBELLEK.clear()


def test_gecmis(istemci, ali):  # noqa: F811
    from datetime import date
    yil = date.today().year
    govde = dict(varliklar=['XAU_G', 'USDTRY', 'EURTRY', 'XAG_G', 'MEVDUAT'], baslangic=yil - 1, bitis=yil + 1)
    assert istemci.post(Y, json=govde).status_code == 401
    assert istemci.post(Y, headers=ali, json=govde).status_code == 409                      # fiyat yok
    fiyat_gecmisi(800)
    r = istemci.post(Y, headers=ali, json=govde)
    assert r.status_code == 200, r.text
    o = r.json()
    k = {s['kod']: s for s in o['stratejiler']}
    assert list(k) == ['ai', 'klasik', 'esit', 'xu100']
    assert all(len(s['degerler']) == len(o['tarihler']) and s['degerler'][0] <= 100000 for s in o['stratejiler'])
    assert k['xu100']['olcu']['islem'] == 1 and k['esit']['olcu']['islem'] >= 5
    assert k['ai']['degerler'][-1] != k['esit']['degerler'][-1]
    assert o['ai_dagilim'] and abs(sum(p['son'] for p in o['ai_dagilim']) - 100) < 2
    assert o['ai_disi'] == ['Mevduat']
    bedava = istemci.post(Y, headers=ali, json={**govde, 'masraf': False}).json()
    assert {s['kod']: s for s in bedava['stratejiler']}['esit']['degerler'][-1] > k['esit']['degerler'][-1]
    az = istemci.post(Y, headers=ali, json={**govde, 'varliklar': ['MEVDUAT', 'XU100' if False else 'USDTRY']}).json()
    assert az['ai_not'] and [s['kod'] for s in az['stratejiler']] == ['klasik', 'esit', 'xu100']
    assert istemci.post(Y, headers=ali, json={**govde, 'baslangic': yil - 8}).status_code == 409     # o kadar eski fiyat yok
    assert istemci.post(Y, headers=ali, json={**govde, 'bitis': yil - 1}).status_code == 422
    assert istemci.post(Y, headers=ali, json={**govde, 'varliklar': ['XAU_G']}).status_code == 422
