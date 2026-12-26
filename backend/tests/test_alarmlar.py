"""Alarmlarım (FR-098 – 100) — gerçek PostgreSQL ile."""
import asyncio
from datetime import date, timedelta

import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.api import alarmlar
from app.core.ayarlar import ayarlar
from conftest import sorgu
from test_emir import ali, fiyat, istemci  # noqa: F401  (fixture'lar)

pytestmark = pytest.mark.db
A = '/api/v1/alarmlar'
BUGUN = date.today()


def _fiyatlar(sembol, degerler):
    for i, d in enumerate(degerler):
        fiyat(sembol, BUGUN - timedelta(days=len(degerler) - 1 - i), d)


def _kontrol():
    async def _():
        motor = create_async_engine(ayarlar().veritabani_url, poolclass=NullPool)
        try:
            async with async_sessionmaker(motor, expire_on_commit=False)() as db:
                n = await alarmlar.kontrol(db)
                await db.commit()
                return n
        finally:
            await motor.dispose()
    return asyncio.run(_())


def test_alarm_kur_degistir_sil(istemci, ali):  # noqa: F811
    _fiyatlar('XAU_G', [3000, 3100, 3200])
    v = {x['sembol']: x for x in istemci.get(f'{A}/varliklar', headers=ali).json()}
    assert float(v['XAU_G']['fiyat']) == 3200 and float(v['XAU_G']['degisim']) == pytest.approx(3.23, abs=0.01)
    assert 'THYAO' not in v                                   # fiyatı olmayan listelenmez

    g = istemci.get(f'{A}/grafik/XAU_G?donem=1a', headers=ali).json()
    assert [float(n['f']) for n in g['noktalar']] == [3000, 3100, 3200] and float(g['fiyat']) == 3200

    d = istemci.post(A, json={'sembol': 'XAU_G', 'esik': 3300}, headers=ali)
    assert d.status_code == 201 and d.json()[0]['yon'] == 'ustune' and float(d.json()[0]['fiyat']) == 3200
    d = istemci.post(A, json={'sembol': 'XAU_G', 'esik': 3000}, headers=ali).json()
    assert {x['yon'] for x in d} == {'ustune', 'altina'}
    assert istemci.post(A, json={'sembol': 'XAU_G', 'esik': 3200}, headers=ali).status_code == 422   # şu anki fiyat
    assert istemci.post(A, json={'sembol': 'YOK', 'esik': 1}, headers=ali).status_code == 404
    assert istemci.post(A, json={'sembol': 'THYAO', 'esik': 1}, headers=ali).status_code == 409      # fiyat yok

    aid = d[0]['id']
    d = istemci.patch(f'{A}/{aid}', json={'aktif': False}, headers=ali).json()
    assert next(x for x in d if x['id'] == aid)['aktif'] is False
    d = istemci.patch(f'{A}/{aid}', json={'esik': 3500, 'aktif': True}, headers=ali).json()
    x = next(x for x in d if x['id'] == aid)
    assert x['aktif'] and float(x['esik']) == 3500 and x['yon'] == 'ustune'
    assert len(istemci.delete(f'{A}/{aid}', headers=ali).json()) == 1


def test_en_fazla_10_aktif(istemci, ali):  # noqa: F811
    _fiyatlar('USDTRY', [40])
    for i in range(10):
        assert istemci.post(A, json={'sembol': 'USDTRY', 'esik': 41 + i}, headers=ali).status_code == 201
    r = istemci.post(A, json={'sembol': 'USDTRY', 'esik': 60}, headers=ali)
    assert r.status_code == 409 and '10' in r.json()['detail']


def test_alarm_calar_bildirim_yazar_ve_kapanir(istemci, ali):  # noqa: F811
    _fiyatlar('XAU_G', [3000])
    istemci.post(A, json={'sembol': 'XAU_G', 'esik': 3100}, headers=ali)
    istemci.post(A, json={'sembol': 'XAU_G', 'esik': 2500}, headers=ali)
    assert _kontrol() == 0
    fiyat('XAU_G', BUGUN + timedelta(days=1), 3150)
    assert _kontrol() == 1 and _kontrol() == 0                # bir kez çalar
    d = istemci.get(A, headers=ali).json()
    calan = next(x for x in d if x['yon'] == 'ustune')
    assert calan['aktif'] is False and calan['son_calma']
    b = istemci.get('/api/v1/bildirimler', headers=ali).json()['bildirimler']
    assert b[0]['tur'] == 'alarm' and b[0]['baslik'] == 'Gram Altın 3.100 TL üstüne çıktı'
    assert b[0]['metin'] == 'Şu an 3.150 TL.' and b[0]['link'] == '/alarmlar'


def test_alarm_baskasinin_degil(istemci, ali):  # noqa: F811
    _fiyatlar('XAU_G', [3000])
    aid = istemci.post(A, json={'sembol': 'XAU_G', 'esik': 3100}, headers=ali).json()[0]['id']
    sorgu("UPDATE alarms SET user_id = (SELECT id FROM users LIMIT 1)")   # tek kullanıcı: kendisi
    from test_portfoy import giris_basligi
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(A, headers=ayse).json() == []
    assert istemci.patch(f'{A}/{aid}', json={'aktif': False}, headers=ayse).status_code == 404
    assert istemci.delete(f'{A}/{aid}', headers=ayse).status_code == 404
