"""Portföy · durum (sağlık kontrolü) bulguları."""
import pytest

from test_emir import PF, ali, emir, fiyat, gerceklestir, istemci, portfoy  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db


def test_durum(istemci, ali, portfoy):  # noqa: F811
    r = istemci.get(f'{PF}/{portfoy}/durum', headers=ali)
    assert r.status_code == 200
    o = r.json()
    basliklar = [x['baslik'] for x in o['bulgular']]
    assert 'Henüz yatırım yok' in basliklar and 'Risk testi yapılmadı' in basliklar
    e = {x['baslik']: (x['eylem'], x['eylem_ad']) for x in o['bulgular']}
    assert e['Henüz yatırım yok'] == ('al', 'İlk alımını yap') and e['Risk testi yapılmadı'] == ('risk', 'Teste başla')
    assert o['dikkat'] == sum(x['tur'] == 'uyari' for x in o['bulgular'])
    veli = giris_basligi(istemci, 'veli@ornek.com', '0532 222 22 22')
    assert istemci.get(f'{PF}/{portfoy}/durum', headers=veli).status_code in (403, 404)
    assert istemci.get(f'{PF}/{portfoy}/durum').status_code == 401


def test_durum_pozisyonla(istemci, ali, portfoy):  # noqa: F811
    from test_emir import BUGUN, G1
    fiyat('THYAO', BUGUN, 300)
    assert emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=60000).status_code == 201
    # emir verilir verilmez durum değişir: "1 emrin bekliyor" → işlemler sayfasına
    once = {x['baslik']: x for x in istemci.get(f'{PF}/{portfoy}/durum', headers=ali).json()['bulgular']}
    assert once['1 emrin bekliyor']['eylem'] == 'islemler'
    fiyat('THYAO', G1, 200)
    assert gerceklestir()['gerceklesen'] == 1
    o = istemci.get(f'{PF}/{portfoy}/durum', headers=ali).json()
    b = {x['baslik']: x for x in o['bulgular']}
    yogun = next(x for t, x in b.items() if t.endswith('THYAO içinde'))
    assert yogun['eylem'] == 'sat' and yogun['varlik'] == 'THYAO' and yogun['eylem_ad']
    # emir G1 kapanışı 200'den gerçekleşti; G2'de 140'a düşsün → %30 zarar: "grafiğine bak" varlık sayfasına gider
    from test_emir import G2
    fiyat('THYAO', G2, 140)
    o2 = istemci.get(f'{PF}/{portfoy}/durum', headers=ali).json()
    zarar = next((x for x in o2['bulgular'] if 'zararda' in x['baslik']), None)
    assert zarar and zarar['eylem'] == 'varlik' and zarar['varlik'] == 'THYAO'
    assert 'Henüz yatırım yok' not in b and '1 emrin bekliyor' not in b
    assert any(t.startswith('Son 3 günde') for t in b)                     # gerçekleşen işlem yansıdı
    assert o['bulgular'][0]['tur'] == 'uyari' and o['dikkat'] >= 1



def test_satis_simulasyonu(istemci, ali, portfoy):  # noqa: F811
    from decimal import Decimal

    from test_emir import BUGUN, G1
    Y = f'{PF}/{portfoy}/satis-simulasyonu'
    assert istemci.post(Y, headers=ali, json={'varlik': 'THYAO', 'oran': 1}).status_code == 404     # henüz yok
    fiyat('THYAO', BUGUN, 100)
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    fiyat('THYAO', G1, 120)
    gerceklestir()
    o = istemci.post(Y, headers=ali, json={'varlik': 'thyao', 'oran': 0.5}).json()
    poz = istemci.get(f'{PF}/{portfoy}/pozisyonlar', headers=ali).json()['pozisyonlar'][0]
    assert abs(Decimal(o['miktar']) - Decimal(poz['miktar']) / 2) < Decimal('0.00001')
    assert Decimal(o['eline_gecen']) == Decimal(o['brut']) - Decimal(o['masraf'])
    p = {x['varlik']: x for x in o['paylar']}
    assert p['NAKIT']['sonra'] > p['NAKIT']['once'] and p['THYAO']['sonra'] < p['THYAO']['once']
    assert abs(sum(x['sonra'] for x in o['paylar']) - 1) < 0.002
    assert istemci.post(Y, headers=ali, json={'varlik': 'thyao', 'oran': 1.5}).status_code == 422
    # simülasyon emir vermez
    assert istemci.get(f'{PF}/{portfoy}/emirler', headers=ali, params={'durum': 'bekliyor'}).json() == []


def test_temettu(istemci, ali, portfoy):  # noqa: F811
    from datetime import timedelta

    from conftest import sorgu
    from test_emir import BUGUN, G1
    o = istemci.get(f'{PF}/{portfoy}/temettu', headers=ali).json()
    assert o['hisseler'] == [] and o['veri_var'] is False
    fiyat('THYAO', BUGUN, 100)
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=10000)
    fiyat('THYAO', G1, 100)
    gerceklestir()
    for gun, t in [(BUGUN - timedelta(days=30), 2), (BUGUN - timedelta(days=400), 1.5), (BUGUN - timedelta(days=760), 1)]:
        sorgu(f"INSERT INTO dividends (asset_id, ex_date, amount_try) SELECT id, '{gun}', {t} FROM assets WHERE symbol = 'THYAO'")
    o = istemci.get(f'{PF}/{portfoy}/temettu', headers=ali).json()
    h = o['hisseler'][0]
    assert h['varlik'] == 'THYAO' and float(h['son_12_ay']) == 2 and abs(h['verim'] - 0.02) < 1e-6
    assert abs(float(h['sana_yillik']) - 2 * float(h['miktar'])) < 0.01 and o['veri_var'] is True and not h['odemedi']


def test_temettu_cekimi_upsert():
    import asyncio

    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from sqlalchemy.pool import NullPool

    from app.core.ayarlar import ayarlar
    from app.fiyat import temettu
    from conftest import sorgu
    from test_emir import BUGUN

    def sahte(yahoo):
        if yahoo == 'AKBNK.IS':
            raise RuntimeError('ağ yok')
        return [(BUGUN, 1.25)] if yahoo == 'THYAO.IS' else []

    async def _(zorla):
        m = create_async_engine(ayarlar().veritabani_url, poolclass=NullPool)
        try:
            async with async_sessionmaker(m, expire_on_commit=False)() as db:
                return await temettu.guncelle(db, indir=sahte, zorla=zorla)
        finally:
            await m.dispose()
    sorgu('TRUNCATE dividends')
    s = asyncio.run(_(False))
    assert s['durum'] == 'cekildi' and s['satir'] == 1 and s['hata'] >= 1
    assert asyncio.run(_(False))['durum'] == 'guncel'                   # haftada bir
    assert asyncio.run(_(True))['satir'] == 1
    assert sorgu("SELECT count(*) FROM dividends") == 1


def test_gelecek(istemci, ali, portfoy):  # noqa: F811
    o = istemci.get(f'{PF}/{portfoy}/gelecek', headers=ali, params={'yil': 3, 'aylik': 1000}).json()
    assert len(o['yillar']) == 4 and o['yillar'][-1]['yatirilan'] == 100000 + 36000
    assert o['yillar'][-1]['orta'] == 136000                       # tümü nakit: getiri yok
    from datetime import date

    from test_emir import BUGUN, G1
    for n in range(40, 0, -1):                                       # 40 ay, her ay %1 artan THYAO
        y, m = divmod(BUGUN.year * 12 + BUGUN.month - 1 - n, 12)
        fiyat('THYAO', date(y, m + 1, 10), round(100 * 1.01 ** (40 - n), 4))
    fiyat('THYAO', BUGUN, 150)
    emir(istemci, ali, portfoy, varlik='thyao', yon='al', tutar=50000)
    fiyat('THYAO', G1, 150)
    gerceklestir()
    o = istemci.get(f'{PF}/{portfoy}/gelecek', headers=ali, params={'yil': 2}).json()
    son = o['yillar'][-1]
    assert o['ay_sayisi'] >= 24 and son['kotu'] <= son['orta'] <= son['iyi'] and son['orta'] > o['bugun']
    assert istemci.get(f'{PF}/{portfoy}/gelecek', headers=ali, params={'yil': 2}).json() == o      # tekrar aynı
