"""Düzenli yatırım, şartlı emirler (limit, zarar durdur, kâr al), temettü ekleme / yeniden yatırım (v1.15)."""
from datetime import date
from decimal import Decimal

import pytest

from app.emir.talimatlar import hepsi, sonraki_gun
from conftest import sorgu
from test_emir import BUGUN, G1, G2, PF, ali, emir, fiyat, gerceklestir, istemci, portfoy  # noqa: F401
from test_oneri import calistir
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db


def test_sonraki_gun():
    assert sonraki_gun('monthly', 1, date(2026, 12, 25)) == date(2027, 1, 1)
    assert sonraki_gun('monthly', 28, date(2026, 12, 25)) == date(2026, 12, 28)
    assert sonraki_gun('monthly', 25, date(2026, 12, 25)) == date(2027, 1, 25)      # bugünse bir sonraki
    assert sonraki_gun('weekly', 1, date(2026, 12, 25)) == date(2026, 12, 28)       # Cuma → Pazartesi
    assert sonraki_gun('weekly', 5, date(2026, 12, 25)) == date(2027, 1, 1)         # Cuma → sonraki Cuma


def calis(gun):
    return calistir(lambda db: hepsi(db, gun))


def test_duzenli_yatirim(istemci, ali, portfoy):  # noqa: F811
    Y = f'{PF}/{portfoy}/duzenli'
    assert istemci.post(Y, headers=ali, json={'varlik': 'ASELS', 'tutar': 1000, 'siklik': 'aylik', 'gun': 1}).status_code == 422
    assert istemci.post(Y, headers=ali, json={'varlik': 'THYAO', 'tutar': 1000, 'siklik': 'haftalik', 'gun': 6}).status_code == 422
    r = istemci.post(Y, headers=ali, json={'varlik': 'thyao', 'tutar': 1000, 'siklik': 'aylik', 'gun': 1})
    assert r.status_code == 201, r.text
    t = r.json()
    assert t['aktif'] and t['sonraki'] > str(BUGUN)
    sorgu(f"UPDATE recurring_orders SET next_date = '{BUGUN}'")                         # günü gelmiş say
    fiyat('THYAO', BUGUN, 100)
    s = calis(BUGUN)
    assert s['duzenli']['verilen'] == 1
    assert sorgu("SELECT count(*) FROM orders WHERE status = 'pending' AND side = 'buy' AND amount_try = 1000") == 1
    assert sorgu('SELECT next_date FROM recurring_orders') > BUGUN
    assert calis(BUGUN)['duzenli']['verilen'] == 0                                      # aynı gün ikinci kez yok
    fiyat('THYAO', G1, 100)
    gerceklestir()
    assert sorgu("SELECT count(*) FROM orders WHERE status = 'executed'") == 1
    # nakit yetmezse emir verilmez, sonuç yazılır
    sorgu(f"UPDATE recurring_orders SET next_date = '{G1}', amount_try = 500000")
    assert calis(G1)['duzenli']['atlanan'] == 1
    assert sorgu('SELECT last_result FROM recurring_orders').startswith('Yetersiz nakit')
    # duraklat / sil
    assert istemci.patch(f"{Y}/{t['id']}", headers=ali, json={'aktif': False}).json()['aktif'] is False
    assert istemci.delete(f"{Y}/{t['id']}", headers=ali).status_code == 204
    assert istemci.get(Y, headers=ali).json() == []


def test_sartli_limit_al(istemci, ali, portfoy):  # noqa: F811
    Y = f'{PF}/{portfoy}/sartli-emirler'
    fiyat('THYAO', BUGUN, 100)
    assert istemci.post(Y, headers=ali, json={'varlik': 'THYAO', 'tur': 'limit_al', 'fiyat': 110, 'tutar': 1000}).status_code == 422
    r = istemci.post(Y, headers=ali, json={'varlik': 'THYAO', 'tur': 'limit_al', 'fiyat': 90, 'tutar': 1000})
    assert r.status_code == 201, r.text
    assert r.json()['durum'] == 'bekliyor' and r.json()['uzaklik'] == pytest.approx(100 / 90 - 1, abs=1e-4)
    assert calis(BUGUN)['sartli']['tetiklenen'] == 0                                    # 100 > 90
    fiyat('THYAO', G1, 88)
    assert calis(G1)['sartli']['tetiklenen'] == 1
    o = istemci.get(Y, headers=ali).json()[0]
    assert o['durum'] == 'tetiklendi' and o['tetiklendi'] == str(G1)
    assert sorgu("SELECT count(*) FROM orders WHERE status = 'pending' AND side = 'buy'") == 1
    assert calis(G1)['sartli']['tetiklenen'] == 0                                       # bir kez


def test_zarar_durdur_ve_kar_al(istemci, ali, portfoy):  # noqa: F811
    Y = f'{PF}/{portfoy}/sartli-emirler'
    fiyat('THYAO', BUGUN, 100)
    assert istemci.post(Y, headers=ali, json={'varlik': 'THYAO', 'tur': 'zarar_durdur', 'yuzde': 10}).status_code == 422  # elinde yok
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    fiyat('THYAO', G1, 100)
    gerceklestir()
    ort = Decimal(sorgu('SELECT avg_cost_try FROM holdings'))
    z = istemci.post(Y, headers=ali, json={'varlik': 'THYAO', 'tur': 'zarar_durdur', 'yuzde': 10}).json()
    assert Decimal(z['esik']) == pytest.approx(ort * Decimal('0.9'), abs=Decimal('0.001'))
    k = istemci.post(Y, headers=ali, json={'varlik': 'THYAO', 'tur': 'kar_al', 'yuzde': 20}).json()
    assert Decimal(k['esik']) == pytest.approx(ort * Decimal('1.2'), abs=Decimal('0.001'))
    assert istemci.delete(f"{Y}/{k['id']}", headers=ali).status_code == 204              # kâr al'ı iptal et
    fiyat('THYAO', G2, 85)                                                               # %15 düştü
    s = calis(G2)
    assert s['sartli']['tetiklenen'] == 1
    adet = Decimal(sorgu('SELECT quantity FROM holdings'))
    assert Decimal(sorgu("SELECT quantity FROM orders WHERE status = 'pending' AND side = 'sell'")) == adet  # tamamı
    durumlar = {x['tur']: x['durum'] for x in istemci.get(Y, headers=ali).json()}
    assert durumlar == {'zarar_durdur': 'tetiklendi', 'kar_al': 'iptal'}


def test_temettu_ekle_ve_yeniden_yatir(istemci, ali, portfoy):  # noqa: F811
    T = f'{PF}/{portfoy}/temettu-ayari'
    assert istemci.get(T, headers=ali).json()['mod'] == 'kapali'
    fiyat('THYAO', BUGUN, 100)
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    fiyat('THYAO', G1, 100)
    gerceklestir()
    adet = Decimal(sorgu('SELECT quantity FROM holdings'))
    sorgu(f"INSERT INTO dividends (asset_id, ex_date, amount_try) SELECT id, '{G2}', 2 FROM assets WHERE symbol = 'THYAO'")
    assert calis(G2)['temettu']['eklenen'] == 0                                         # kapalıyken eklenmez
    assert istemci.put(T, headers=ali, json={'mod': 'yeniden'}).json()['baslangic'] == str(BUGUN)
    nakit0 = Decimal(sorgu(f"SELECT cash FROM portfolios WHERE id = '{portfoy}'"))
    s = calis(G2)
    assert s['temettu'] == {'eklenen': 1, 'yeniden': 1}
    beklenen = (adet * 2).quantize(Decimal('0.01'))
    assert Decimal(sorgu(f"SELECT cash FROM portfolios WHERE id = '{portfoy}'")) == nakit0 + beklenen
    assert Decimal(sorgu("SELECT amount_try FROM orders WHERE status = 'pending' AND side = 'buy'")) == beklenen
    a = istemci.get(T, headers=ali).json()
    assert Decimal(a['toplam']) == beklenen and a['odemeler'][0]['yeniden'] is True
    assert calis(G2)['temettu']['eklenen'] == 0                                         # aynı temettü bir kez
    perf = istemci.get(f'{PF}/{portfoy}/performans?donem=tumu', headers=ali).json()
    assert perf['yatirilan'] == 100000                                                  # temettü eklenen para sayılmaz


def test_yetki(istemci, ali, portfoy):  # noqa: F811
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    for y in ('duzenli', 'sartli-emirler', 'temettu-ayari'):
        assert istemci.get(f'{PF}/{portfoy}/{y}', headers=ayse).status_code == 403
        assert istemci.get(f'{PF}/{portfoy}/{y}').status_code == 401
