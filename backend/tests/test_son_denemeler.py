"""Simülatör · Son denemeler: stres/geçmişte dene kayıtları + kayıtlı ikiz denemeleri tek listede."""
import pytest

from test_emir import ali, istemci  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
Y = '/api/v1/simulasyon/son-denemeler'


def test_son_denemeler(istemci, ali):  # noqa: F811
    assert istemci.get(Y).status_code == 401
    assert istemci.get(Y, headers=ali).json() == []
    a = istemci.post(Y, headers=ali, json=dict(arac='stres', baslik='2018 kur krizi', ayar={'senaryo': '2018'}, ozet='−%4,2'))
    assert a.status_code == 201 and a.json()['ayar'] == {'senaryo': '2018'}
    istemci.post(Y, headers=ali, json=dict(arac='backtest', baslik='Son 3 yıl', ayar={'baslangic': 2024, 'bitis': 2027}))
    b = istemci.post(Y, headers=ali, json=dict(arac='stres', baslik='2018 kur krizi', ayar={'senaryo': '2018'}, ozet='−%5,0'))
    assert b.json()['id'] == a.json()['id'] and b.json()['ozet'] == '−%5,0'           # aynı deneme: yeni satır açılmaz
    istemci.post('/api/v1/simulasyon/ikiz/denemeler', headers=ali, json=dict(ad='Altın ağırlıklı', agirliklar={'XAU_G': 40, 'USDTRY': 30, 'MEVDUAT': 30}))
    liste = istemci.get(Y, headers=ali).json()
    assert [(x['arac'], x['baslik']) for x in liste] == [('ikiz', 'Altın ağırlıklı'), ('stres', '2018 kur krizi'), ('backtest', 'Son 3 yıl')]
    assert 'deneme' in liste[0]['ayar']
    assert istemci.post(Y, headers=ali, json=dict(arac='yok', baslik='x')).status_code == 422
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(Y, headers=ayse).json() == []
    assert istemci.delete(f"{Y}/{a.json()['id']}", headers=ayse).status_code == 404
    assert istemci.delete(f"{Y}/{a.json()['id']}", headers=ali).status_code == 204
    assert len(istemci.get(Y, headers=ali).json()) == 2
