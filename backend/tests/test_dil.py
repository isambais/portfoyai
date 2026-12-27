"""Çok dil: Accept-Language'e göre hata mesajları; uygulama dili profilde saklanır."""
import pytest

from app.core.dil import dil_sec
from test_emir import ali, istemci, portfoy  # noqa: F401

pytestmark = pytest.mark.db


def test_dil_sec():
    assert dil_sec('ar-SA,ar;q=0.9,en;q=0.8') == 'ar'
    assert dil_sec('en-US') == 'en' and dil_sec(None) == 'tr' and dil_sec('de-DE') == 'tr'


def test_cevrilmis_hatalar(istemci, ali):  # noqa: F811
    yanlis = {'eski_sifre': 'yanlis1', 'yeni_sifre': 'Yeni2026sifre'}
    assert istemci.post('/api/v1/auth/sifre-degistir', headers=ali, json=yanlis).json()['detail'] == 'Mevcut şifren hatalı.'
    en = istemci.post('/api/v1/auth/sifre-degistir', headers={**ali, 'Accept-Language': 'en'}, json=yanlis).json()
    assert en['detail'] == 'Your current password is incorrect.'
    ar = istemci.post('/api/v1/auth/sifre-degistir', headers={**ali, 'Accept-Language': 'ar'}, json=yanlis).json()
    assert ar['detail'] == 'كلمة المرور الحالية غير صحيحة.'
    # sözlük biçimli hata: mesaj ve eksikler çevrilir
    d = istemci.post('/api/v1/auth/sifre-degistir', headers={**ali, 'Accept-Language': 'en'},
                     json={'eski_sifre': 'Portfoy2026', 'yeni_sifre': 'kisa'}).json()['detail']
    assert d['mesaj'] == "Password doesn't meet the rules" and 'at least 8 characters' in d['eksik']
    # token yoksa
    assert istemci.get('/api/v1/auth/ben', headers={'Accept-Language': 'en'}).json()['detail'] == 'You need to sign in'


def test_dil_kaydet(istemci, ali):  # noqa: F811
    b = istemci.patch('/api/v1/auth/ben', headers=ali, json={'dil': 'ar'}).json()
    assert b['dil'] == 'ar' and b['ad_soyad'] == 'Test Kişi'
    assert istemci.patch('/api/v1/auth/ben', headers=ali, json={'dil': 'fr'}).status_code == 422
    assert istemci.patch('/api/v1/auth/ben', headers=ali, json={'ad_soyad': 'Ali Veli'}).json()['dil'] == 'ar'


def test_yanit_metinleri_cevrilir(istemci, ali, portfoy):  # noqa: F811
    from app.core.ceviriler import EN
    from app.core.dil import DIL, metin_cevir
    pf = istemci.get('/api/v1/portfoyler', headers=ali).json()
    assert pf, 'ali portföyü olmalı'
    yol = f"/api/v1/portfoyler/{pf[0]['id']}/durum"
    tr = istemci.get(yol, headers=ali).json()
    en = istemci.get(yol, headers={**ali, 'Accept-Language': 'en'}).json()
    assert tr['bulgular'] and len(tr['bulgular']) == len(en['bulgular'])
    for a, b in zip(tr['bulgular'], en['bulgular']):
        assert a['eylem'] == b['eylem'] and a.get('varlik') == b.get('varlik')    # kodlar değişmez
        if a['baslik'] in EN:
            assert b['baslik'] == EN[a['baslik']]
    # şablon ve iç içe çeviri
    t = DIL.set('en')
    try:
        assert metin_cevir('Paranın %40 kadarı Altın içinde') == '%40 of your money is in Gold'
        assert metin_cevir('3 emrin gerçekleşmedi') == '3 of your orders didn\'t fill'
        assert metin_cevir('Bilinmeyen kelime') == 'Bilinmeyen kelime'
    finally:
        DIL.reset(t)
