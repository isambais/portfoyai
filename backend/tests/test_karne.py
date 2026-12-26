"""Portföy karnesi: aylık getiri takvimi, masraflar, en iyi/kötü günler, kime göre iyiyim."""
import pytest

from test_emir import BUGUN, G1, G2, G3, PF, ali, emir, fiyat, gerceklestir, istemci, portfoy  # noqa: F401
from test_performans import piyasa
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db


def kur(istemci, ali, portfoy):  # noqa: F811
    piyasa()                                                    # altın G2'de %10 yükselir
    for g in (BUGUN, G1, G2, G3):
        fiyat('USDTRY', g, 40)
    assert emir(istemci, ali, portfoy, varlik='XAU_G', yon='al', tutar=50000).status_code == 201
    gerceklestir()


def test_takvim_ve_gunler(istemci, ali, portfoy):  # noqa: F811
    kur(istemci, ali, portfoy)
    t = istemci.get(f'{PF}/{portfoy}/aylik-getiri', headers=ali).json()
    toplam = 1.0
    for a in t['aylar']:
        toplam *= 1 + a['getiri']
    perf = istemci.get(f'{PF}/{portfoy}/performans?donem=tumu', headers=ali).json()
    assert toplam - 1 == pytest.approx(perf['getiri'], abs=1e-3)
    g = istemci.get(f'{PF}/{portfoy}/en-iyi-gunler', headers=ali).json()
    assert g['en_iyi'][0]['gun'] == str(G2) and g['en_iyi'][0]['etkileyen'] == 'XAU_G'
    assert g['en_iyi'][0]['etkileyen_getiri'] == pytest.approx(0.1, abs=1e-6)
    assert g['en_kotu'] == [] or all(x['getiri'] < 0 for x in g['en_kotu'])


def test_masraflar(istemci, ali, portfoy):  # noqa: F811
    m = istemci.get(f'{PF}/{portfoy}/masraflar', headers=ali).json()
    assert float(m['toplam']) == 0 and m['islem_sayisi'] == 0
    kur(istemci, ali, portfoy)
    m = istemci.get(f'{PF}/{portfoy}/masraflar', headers=ali).json()
    assert m['islem_sayisi'] == 1 and float(m['toplam']) > 0
    assert float(m['toplam']) == pytest.approx(float(m['komisyon']) + float(m['kayma']) + float(m['vergi']))
    assert float(m['kendi']) == float(m['toplam']) and m['son_islemler'][0]['varlik'] == 'XAU_G'
    assert m['son_islemler'][0]['yon'] == 'al' and m['aylar'][0]['islem'] == 1


def test_kiyas(istemci, ali, portfoy):  # noqa: F811
    kur(istemci, ali, portfoy)
    o = istemci.get(f'{PF}/{portfoy}/kiyas', headers=ali).json()
    k = {x['kod']: x for x in o['kiyaslar']}
    assert o['yatirilan'] == 100000 and 'SEN' in k
    assert k['USDTRY']['deger'] == pytest.approx(100000)               # dolar sabit kaldı
    assert k['XAU_G']['deger'] == pytest.approx(110000)                # altın %10
    assert k['XU100']['deger'] == pytest.approx(100000)                # 10000 → 10000
    assert k['XAU_G']['fark'] < 0 and o['sira'] >= 2                  # yarısını altına koydun → tamamen altından geride
    assert [x['deger'] for x in o['kiyaslar'] if x['deger'] is not None] == sorted(
        [x['deger'] for x in o['kiyaslar'] if x['deger'] is not None], reverse=True)


def test_yetki(istemci, ali, portfoy):  # noqa: F811
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    for y in ('aylik-getiri', 'masraflar', 'en-iyi-gunler', 'kiyas'):
        assert istemci.get(f'{PF}/{portfoy}/{y}', headers=ayse).status_code == 403
        assert istemci.get(f'{PF}/{portfoy}/{y}').status_code == 401


def test_risk_katki(istemci, ali, portfoy):  # noqa: F811
    import math
    from datetime import timedelta

    from conftest import sorgu
    assert istemci.get(f'{PF}/{portfoy}/risk-katki', headers=ali).json()['varliklar'] == []
    # 60 gün: THYAO çok oynak, altın az oynak, dolar altının tersine (riski dağıtır), gümüş yok
    th, au, us = 100.0, 4000.0, 40.0
    for i in range(60):
        g = BUGUN - timedelta(days=60 - i)
        th *= 1 + 0.04 * math.sin(i * 1.7)
        au *= 1 + 0.005 * math.sin(i * 0.9)
        us *= 1 - 0.005 * math.sin(i * 0.9) + 0.001 * math.cos(i * 2.3)
        fiyat('THYAO', g, round(th, 4))
        fiyat('XAU_G', g, round(au, 4))
        fiyat('USDTRY', g, round(us, 4))
    # yarı yarıya THYAO ve altın (değer olarak), biraz nakit
    sorgu(f"INSERT INTO holdings (portfolio_id, asset_id, quantity, avg_cost_try) SELECT '{portfoy}', id, "
          f"CASE symbol WHEN 'THYAO' THEN {40000 / th} ELSE {40000 / au} END, 1 FROM assets WHERE symbol IN ('THYAO','XAU_G')")
    r = istemci.get(f'{PF}/{portfoy}/risk-katki', headers=ali).json()
    assert r['gun_sayisi'] >= 50 and r['oynaklik'] > 0
    pay = {x['varlik']: x for x in r['varliklar']}
    assert r['varliklar'][0]['varlik'] == 'THYAO'                     # riskin çoğu oynak hisseden
    assert pay['THYAO']['risk_payi'] > 0.8 and sum(x['risk_payi'] for x in r['varliklar']) == pytest.approx(1, abs=1e-3)
    assert pay['THYAO']['agirlik'] == pytest.approx(pay['XAU_G']['agirlik'], abs=0.01)
    assert any(d['varlik'] == 'USDTRY' for d in r['dagiticilar'])
