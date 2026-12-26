"""Zamanlı bildirimler: kriz alarmı, günlük özet, haftalık e-posta — tercihe ve tekrara uyar."""
from datetime import datetime, timedelta

import pytest

from app.bildirim import ozetler
from app.emir.hesap import ISTANBUL
from conftest import sorgu
from test_emir import BUGUN, G3, PF, ali, emir, gerceklestir, istemci, portfoy  # noqa: F401
from test_oneri import calistir
from test_performans import piyasa

pytestmark = pytest.mark.db
B = '/api/v1/bildirimler'
SESSIZ_YOK = {'sessiz_bas': '00:00', 'sessiz_bit': '00:00'}


def hazirla(istemci, ali, portfoy):  # noqa: F811
    piyasa()                                                     # altın G2'de %10 yükselir
    emir(istemci, ali, portfoy, varlik='XAU_G', yon='al', tutar=50000)
    gerceklestir()
    istemci.get(f'{PF}/{portfoy}/performans?donem=tumu', headers=ali).raise_for_status()   # anlıkları yazar


def sayi(tur):
    return sorgu(f"SELECT count(*) FROM notifications WHERE kind = '{tur}'")


def test_gunluk_ozet_bir_kez_ve_tercihe_uyar(istemci, ali, portfoy):  # noqa: F811
    hazirla(istemci, ali, portfoy)
    calistir(lambda db: ozetler.hepsi(db, G3))
    assert sayi('daily_summary') == 1
    govde = sorgu("SELECT body FROM notifications WHERE kind = 'daily_summary'")
    assert govde.startswith('Ana:') and '%' in govde
    calistir(lambda db: ozetler.hepsi(db, G3))
    assert sayi('daily_summary') == 1                            # aynı gün ikinci kez yok
    sorgu("DELETE FROM notifications WHERE kind = 'daily_summary'")
    istemci.put(f'{B}/ayarlar', headers=ali, json={'gunluk_ozet': False, **SESSIZ_YOK}).raise_for_status()
    calistir(lambda db: ozetler.hepsi(db, G3))
    assert sayi('daily_summary') == 0                            # tercih kapalı → özet yok


def test_kriz_alarmi(istemci, ali, portfoy, monkeypatch):  # noqa: F811
    t = datetime.combine(BUGUN, datetime.min.time(), ISTANBUL)

    async def usd(db, ad, gun):
        return [(t - timedelta(days=1), 40.0), (t, 42.0)]
    monkeypatch.setattr(ozetler, 'seri_degerleri', usd)
    calistir(lambda db: _kriz(db))
    assert sayi('crisis') == 1
    assert '%5' in sorgu("SELECT body FROM notifications WHERE kind = 'crisis'")
    calistir(lambda db: _kriz(db))
    assert sayi('crisis') == 1                                   # aynı kriz için tek bildirim
    sorgu("DELETE FROM notifications WHERE kind = 'crisis'")
    istemci.put(f'{B}/ayarlar', headers=ali, json={'kriz': False, **SESSIZ_YOK}).raise_for_status()
    calistir(lambda db: _kriz(db))
    assert sayi('crisis') == 0                                   # tercih kapalı


def test_kriz_yoksa_bildirim_yok(istemci, ali, portfoy, monkeypatch):  # noqa: F811
    t = datetime.combine(BUGUN, datetime.min.time(), ISTANBUL)

    async def usd(db, ad, gun):
        return [(t - timedelta(days=1), 40.0), (t, 40.8)]             # %2: eşiğin altında
    monkeypatch.setattr(ozetler, 'seri_degerleri', usd)
    calistir(lambda db: _kriz(db))
    assert sayi('crisis') == 0


async def _kriz(db):
    n = await ozetler.kriz(db, BUGUN)
    await db.commit()
    return n


def test_haftalik_eposta(istemci, ali, portfoy):  # noqa: F811
    hazirla(istemci, ali, portfoy)
    pazartesi = G3 + timedelta(days=(7 - G3.weekday()) % 7)
    giden = []

    def gonder(alici, konu, metin):
        giden.append((alici, konu, metin))
        return True
    calistir(lambda db: _haftalik(db, pazartesi, gonder))
    assert giden == []                                           # varsayılan kapalı
    istemci.put(f'{B}/ayarlar', headers=ali, json={'haftalik_eposta': True, **SESSIZ_YOK}).raise_for_status()
    calistir(lambda db: _haftalik(db, pazartesi + timedelta(days=1), gonder))
    assert giden == []                                           # pazartesi değil
    s = calistir(lambda db: _haftalik(db, pazartesi, gonder))
    assert s['gonderilen'] == 1 and giden[0][0] == 'ali@ornek.com' and 'Ana' in giden[0][2]
    assert 'yatırım tavsiyesi değildir' in giden[0][2] and sayi('weekly_email') == 1
    s2 = calistir(lambda db: _haftalik(db, pazartesi, gonder))
    assert s2['gonderilen'] == 0 and len(giden) == 1             # aynı pazartesi ikinci kez yok


async def _haftalik(db, gun, gonder):
    s = await ozetler.haftalik_eposta(db, gun, gonder)
    await db.commit()
    return s


def test_hedef_hatirlatmasi_sessiz_saate_uyar(istemci, ali):  # noqa: F811
    from app.bildirim.olustur import kullaniciya
    istemci.put(f'{B}/ayarlar', headers=ali, json={'sessiz_bas': '00:00', 'sessiz_bit': '23:59'}).raise_for_status()
    uid = sorgu('SELECT id FROM users LIMIT 1')

    async def _(db):
        await kullaniciya(db, uid, 'goal', 'Hedef geride', 'Plana göre eksik.', '/hedefler')
        await db.commit()
    calistir(_)
    assert sorgu("SELECT send_after > now() FROM notifications WHERE kind = 'goal'") is True
