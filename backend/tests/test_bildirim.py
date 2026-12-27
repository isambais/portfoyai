"""Bildirimler (FR-096, FR-097, FR-101, FR-113): oluşturma, sessiz saat, okundu, tercih, push gönderimi."""
import asyncio
from datetime import datetime, time

import httpx
import pytest
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.bildirim.gonder import gonder
from app.bildirim.olustur import sessiz_sonrasi, tl
from app.core.ayarlar import ayarlar
from app.emir.hesap import ISTANBUL
from conftest import sorgu
from test_emir import BUGUN, G1, PF, ali, emir, fiyat, gerceklestir, istemci, portfoy  # noqa: F401
from test_oneri import calistir, gecmis_fiyatlar
from app.oneri.uret import hepsini_uret

B = '/api/v1/bildirimler'


def test_sessiz_saat():
    s = lambda h, m=0: datetime(2026, 12, 20, h, m, tzinfo=ISTANBUL)
    assert sessiz_sonrasi(s(23), time(22), time(8)) == datetime(2026, 12, 21, 8, tzinfo=ISTANBUL)
    assert sessiz_sonrasi(s(3), time(22), time(8)) == datetime(2026, 12, 20, 8, tzinfo=ISTANBUL)
    assert sessiz_sonrasi(s(12), time(22), time(8)) == s(12)
    assert sessiz_sonrasi(s(13), time(12), time(14)) == s(14)          # gece yarısını aşmayan aralık
    assert tl(50000) == '₺50.000,00'


@pytest.mark.db
def test_emir_bildirimi_ve_okundu(istemci, ali, portfoy):
    fiyat('THYAO', BUGUN, 100)
    assert emir(istemci, ali, portfoy, varlik='THYAO', yon='al', tutar=10000).status_code == 201
    fiyat('THYAO', G1, 101)
    gerceklestir()
    r = istemci.get(B, headers=ali).json()
    assert r['okunmamis'] == 1 and r['bildirimler'][0]['baslik'] == 'Emrin gerçekleşti: Al THYAO'
    assert '₺10.000,00' in r['bildirimler'][0]['metin'] and r['bildirimler'][0]['link'] == '/islemler'
    bid = r['bildirimler'][0]['id']
    assert istemci.post(f'{B}/{bid}/okundu', headers=ali).status_code == 204
    assert istemci.get(B, headers=ali).json()['okunmamis'] == 0
    from test_portfoy import giris_basligi
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(B, headers=ayse).json()['bildirimler'] == []               # başkasınınkini görmez
    assert istemci.post(f'{B}/{bid}/okundu', headers=ayse).status_code == 404


@pytest.mark.db
def test_oneri_bildirimi_tercihe_ve_esige_uyar(istemci, ali, monkeypatch):
    istemci.put(f'{B}/ayarlar', headers=ali, json={'oneri': False, 'sessiz_bas': '22:00', 'sessiz_bit': '08:00'}).raise_for_status()
    assert istemci.get(f'{B}/ayarlar', headers=ali).json()['oneri'] is False
    istemci.post(PF, headers=ali, json=dict(ad='Ana', baslangic_sermayesi=100000, varliklar=['THYAO', 'XAU_G', 'USDTRY']))
    gecmis_fiyatlar()
    assert calistir(hepsini_uret) == {'uretildi': 1}
    assert istemci.get(B, headers=ali).json()['okunmamis'] == 0                   # öneri bildirimi kapalı
    sorgu("DELETE FROM recommendations")
    istemci.put(f'{B}/ayarlar', headers=ali, json={'oneri': True, 'sessiz_bas': '00:00', 'sessiz_bit': '00:00'}).raise_for_status()
    with monkeypatch.context() as ayar:
        ayar.setattr(ayarlar(), 'oneri_bildirim_esigi', 1.1)
        assert calistir(hepsini_uret) == {'uretildi': 1}
    assert istemci.get(B, headers=ali).json()['okunmamis'] == 0                   # fark %100, eşik %110
    sorgu("DELETE FROM recommendations")
    calistir(hepsini_uret)
    b = istemci.get(B, headers=ali).json()['bildirimler'][0]
    assert b['tur'] == 'öneri' and b['baslik'] == 'Yeni öneri: Ana' and b['link'].startswith('/oneri/')


@pytest.mark.db
def test_push_gonderimi(istemci, ali, portfoy):
    assert istemci.post(f'{B}/cihaz', headers=ali, json={'expo_token': 'kotu', 'platform': 'android'}).status_code == 422
    sorgu("INSERT INTO notifications (user_id, kind, title, body) SELECT id, 'system', 'a', 'b' FROM users")
    istenen = []

    def yakala(req):
        istenen.append(req)
        return httpx.Response(200, json={'data': [{'status': 'ok'}]})

    async def _(istemci_http):
        motor = create_async_engine(ayarlar().veritabani_url, poolclass=NullPool)
        try:
            async with async_sessionmaker(motor, expire_on_commit=False)() as db:
                return await gonder(db, istemci_http)
        finally:
            await motor.dispose()

    async def calis():
        async with httpx.AsyncClient(transport=httpx.MockTransport(yakala)) as c:
            return await _(c)
    assert asyncio.run(calis()) == {'push': 0, 'yalniz_uygulama': 1, 'hata': 0}   # cihaz yok → uygulama içi
    istemci.post(f'{B}/cihaz', headers=ali, json={'expo_token': 'ExponentPushToken[abcdefghij123]', 'platform': 'android'}).raise_for_status()
    sorgu("INSERT INTO notifications (user_id, kind, title, body) SELECT id, 'system', 'c', 'd' FROM users")
    assert asyncio.run(calis()) == {'push': 1, 'yalniz_uygulama': 0, 'hata': 0}
    assert len(istenen) == 1 and b'ExponentPushToken' in istenen[0].content


def test_tum_tercihler_ve_sessiz_saat(istemci, ali):  # noqa: F811
    a = istemci.get(f'{B}/ayarlar', headers=ali).json()
    assert a['kriz'] and a['kisisel_alarm'] and a['gunluk_ozet'] and a['sessiz'] and a['haftalik_eposta'] is False
    d = istemci.put(f'{B}/ayarlar', headers=ali, json={'oneri': True, 'sessiz_bas': '22:00', 'sessiz_bit': '08:00',
                                                         'kriz': False, 'gunluk_ozet': False, 'sessiz': False}).json()
    assert d['kriz'] is False and d['gunluk_ozet'] is False and d['kisisel_alarm'] is True and d['sessiz'] is False
    # Gönderilmeyen tercih korunur; sessiz saat yeniden açılınca varsayılan aralık gelir
    d = istemci.put(f'{B}/ayarlar', headers=ali, json={'oneri': True, 'sessiz_bas': '22:00', 'sessiz_bit': '22:00',
                                                         'sessiz': True}).json()
    assert d['kriz'] is False and d['sessiz'] and d['sessiz_bas'].startswith('22:00') and d['sessiz_bit'].startswith('08:00')
    assert istemci.get(f'{B}/ayarlar', headers=ali).json() == d
