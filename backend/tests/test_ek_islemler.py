"""Portföyler arası para aktarma, hediye hisse/altın, piyasa takvimi (v1.16)."""
from datetime import timedelta
from decimal import Decimal

import pytest

from conftest import sorgu
from test_emir import BUGUN, G1, G2, PF, ali, emir, fiyat, gerceklestir, istemci, portfoy  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db


def ikinci(istemci, h, ad='Birikim', sermaye=5000):  # noqa: F811
    r = istemci.post(PF, headers=h, json=dict(ad=ad, baslangic_sermayesi=sermaye, varliklar=['THYAO', 'XAU_G', 'USDTRY']))
    return r.json()['id']


def test_aktar(istemci, ali, portfoy):  # noqa: F811
    b = ikinci(istemci, ali)
    assert istemci.post(f'{PF}/{portfoy}/aktar', headers=ali, json={'hedef': portfoy, 'tutar': 10}).status_code == 422
    assert istemci.post(f'{PF}/{portfoy}/aktar', headers=ali, json={'hedef': b, 'tutar': 200000}).status_code == 422
    r = istemci.post(f'{PF}/{portfoy}/aktar', headers=ali, json={'hedef': b, 'tutar': 2500})
    assert r.status_code == 200, r.text
    assert Decimal(r.json()['kaynak_nakit']) == 97500 and Decimal(r.json()['hedef_nakit']) == 7500
    h = istemci.get(f'{PF}/{b}/nakit-hareketleri', headers=ali).json()
    assert {x['tur'] for x in h} == {'baslangic', 'aktarim_gelen'}
    k = istemci.get(f'{PF}/{portfoy}/nakit-hareketleri', headers=ali).json()
    assert any(x['tur'] == 'aktarim_giden' and Decimal(x['tutar']) == -2500 for x in k)
    # bekleyen alış emri aktarılabilir nakitten düşülür
    fiyat('THYAO', BUGUN, 100)
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=97000)
    assert istemci.post(f'{PF}/{portfoy}/aktar', headers=ali, json={'hedef': b, 'tutar': 1000}).status_code == 422
    # başkasının portföyüne aktarılamaz
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    c = ikinci(istemci, ayse)
    assert istemci.post(f'{PF}/{portfoy}/aktar', headers=ali, json={'hedef': c, 'tutar': 10}).status_code == 403


def test_hediye(istemci, ali, portfoy):  # noqa: F811
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    Y = f'{PF}/{portfoy}/hediye'
    fiyat('THYAO', BUGUN, 100)
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    fiyat('THYAO', G1, 100)
    gerceklestir()
    adet = Decimal(sorgu('SELECT quantity FROM holdings'))
    assert istemci.post(Y, headers=ali, json={'eposta': 'yok@ornek.com', 'varlik': 'THYAO', 'miktar': 1}).status_code == 404
    assert istemci.post(Y, headers=ali, json={'eposta': 'ayse@ornek.com', 'varlik': 'THYAO', 'miktar': 1}).status_code == 409  # portföyü yok
    hedef = ikinci(istemci, ayse, ad='Ayşe', sermaye=1000)
    assert istemci.post(Y, headers=ali, json={'eposta': 'ali@ornek.com', 'varlik': 'THYAO', 'miktar': 1}).status_code == 422  # kendine
    assert istemci.post(Y, headers=ali, json={'eposta': 'ayse@ornek.com', 'varlik': 'THYAO', 'miktar': str(adet + 1)}).status_code == 422
    r = istemci.post(Y, headers=ali, json={'eposta': ' Ayse@Ornek.com ', 'varlik': 'thyao', 'miktar': 10, 'not': 'Doğum günün kutlu olsun'})
    assert r.status_code == 201, r.text
    assert r.json()['yon'] == 'giden' and Decimal(r.json()['deger']) == 1000
    poz_a = istemci.get(f'{PF}/{portfoy}/pozisyonlar', headers=ali).json()['pozisyonlar'][0]
    assert Decimal(poz_a['miktar']) == adet - 10
    poz_b = istemci.get(f'{PF}/{hedef}/pozisyonlar', headers=ayse).json()['pozisyonlar']
    assert poz_b[0]['varlik'] == 'THYAO' and Decimal(poz_b[0]['miktar']) == 10 and Decimal(poz_b[0]['ort_maliyet']) == 100
    gelen = istemci.get('/api/v1/hediyeler', headers=ayse).json()
    assert gelen[0]['yon'] == 'gelen' and gelen[0]['kisi'].endswith('.') and gelen[0]['not_'] == 'Doğum günün kutlu olsun'
    bil = istemci.get('/api/v1/bildirimler', headers=ayse).json()['bildirimler']
    assert any('hediye etti' in b['baslik'] for b in bil)
    # değer serisi: hediye kazanç sayılmaz (iki tarafta da getiri 0, fiyat değişmedi)
    fiyat('THYAO', G2, 100)
    for h, pid in ((ali, portfoy), (ayse, hedef)):
        p = istemci.get(f'{PF}/{pid}/performans?donem=tumu', headers=h).json()
        assert abs(p['getiri'] or 0) < 0.003, p['getiri']


def test_takvim(istemci, ali, portfoy):  # noqa: F811
    fiyat('THYAO', BUGUN, 100)
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    istemci.post(f'{PF}/{portfoy}/duzenli', headers=ali, json={'varlik': 'XAU_G', 'tutar': 500, 'siklik': 'aylik', 'gun': 15})
    o = istemci.get(f'{PF}/{portfoy}/takvim', headers=ali).json()
    turler = {x['tur'] for x in o}
    assert {'enflasyon', 'emir', 'talimat'} <= turler
    assert [x['gun'] for x in o] == sorted(x['gun'] for x in o)
    assert all(x['gun'] >= str(BUGUN) for x in o)
    # elindeki hissenin geçen yılki temettüsünden tahmini gün
    fiyat('THYAO', G1, 100)
    gerceklestir()
    gecen = BUGUN - timedelta(days=330)
    sorgu(f"INSERT INTO dividends (asset_id, ex_date, amount_try) SELECT id, '{gecen}', 3 FROM assets WHERE symbol = 'THYAO'")
    o = istemci.get(f'{PF}/{portfoy}/takvim', headers=ali).json()
    t = [x for x in o if x['tur'] == 'temettu']
    assert t and t[0]['tahmini'] and t[0]['gun'] == str(gecen.replace(year=gecen.year + 1))
