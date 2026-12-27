"""Kayıt ve giriş akışı — gerçek PostgreSQL ile uçtan uca (docker compose up -d gerekir)."""
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.core import bildirim
from app.core.guvenlik import erisim_token_uret
from app.main import app
from conftest import sorgu

pytestmark = pytest.mark.db
API = '/api/v1/auth'
KULLANICI = dict(ad_soyad='Isam B.', eposta='Isam@Ornek.com', telefon='0532 123 45 67',
                 sifre='Portfoy2026', kvkk_onay=True, tavsiye_degil_onay=True)


@pytest.fixture
def istemci(temiz_db):
    with TestClient(app) as c:
        yield c


def son_kod():
    return bildirim.GIDEN[-1]['kod']


def kayitli_ve_dogrulanmis(c):
    assert c.post(f'{API}/kayit', json=KULLANICI).status_code == 201
    assert c.post(f'{API}/kayit/dogrula', json={'eposta': KULLANICI['eposta'], 'kod': son_kod()}).status_code == 200


def giris_yap(c, kimlik='isam@ornek.com'):
    assert c.post(f'{API}/giris', json={'kimlik': kimlik, 'sifre': KULLANICI['sifre']}).status_code == 200
    r = c.post(f'{API}/giris/dogrula', json={'kimlik': kimlik, 'kod': son_kod()})
    assert r.status_code == 200
    return r.json()


# ── Kayıt ─────────────────────────────────────────────────────────────────────
def test_kayit_veriyi_sifreli_saklar(istemci):                       # FR-001, NFR-009, NFR-017
    r = istemci.post(f'{API}/kayit', json=KULLANICI)
    assert r.status_code == 201
    assert sorgu("SELECT status FROM users") == 'pending'                       # FR-003: doğrulanmadan aktif değil
    assert b'ornek' not in sorgu("SELECT email_enc FROM users")                 # e-posta okunamaz
    assert sorgu("SELECT password_hash FROM users").startswith('$2')           # bcrypt
    assert sorgu("SELECT count(*) FROM user_consents") == 2                     # FR-005: iki onay kaydı
    assert bildirim.GIDEN[-1]['kanal'] == 'email' and bildirim.GIDEN[-1]['alici'] == 'isam@ornek.com'


def test_ayni_eposta_ya_da_telefon_reddedilir(istemci):              # FR-001
    istemci.post(f'{API}/kayit', json=KULLANICI)
    r1 = istemci.post(f'{API}/kayit', json={**KULLANICI, 'telefon': '0533 000 00 00'})
    r2 = istemci.post(f'{API}/kayit', json={**KULLANICI, 'eposta': 'baska@ornek.com', 'telefon': '+905321234567'})
    assert r1.status_code == r2.status_code == 409
    assert r1.json()['detail'] == 'Bu bilgiyle kayıtlı bir hesap var'


def test_zayif_sifre_eksik_kurallari_gosterir(istemci):              # FR-002
    r = istemci.post(f'{API}/kayit', json={**KULLANICI, 'sifre': 'kisa'})
    assert r.status_code == 422
    assert set(r.json()['detail']['eksik']) == {'en az 8 karakter', 'en az bir rakam'}


def test_onay_yoksa_kayit_yok(istemci):                              # FR-005
    r = istemci.post(f'{API}/kayit', json={**KULLANICI, 'tavsiye_degil_onay': False})
    assert r.status_code == 422 and sorgu("SELECT count(*) FROM users") == 0


def test_kod_60_saniye_dolmadan_tekrar_gonderilmez(istemci):         # FR-008
    istemci.post(f'{API}/kayit', json=KULLANICI)
    r = istemci.post(f'{API}/kayit/kod-tekrar', json={'eposta': KULLANICI['eposta']})
    assert r.status_code == 429


def test_yanlis_suresi_dolmus_ve_kullanilmis_kod(istemci):            # FR-003, FR-008
    istemci.post(f'{API}/kayit', json=KULLANICI)
    kod = son_kod()
    yanlis = '000000' if kod != '000000' else '111111'
    assert istemci.post(f'{API}/kayit/dogrula', json={'eposta': KULLANICI['eposta'], 'kod': yanlis}).status_code == 400

    sorgu("UPDATE verification_codes SET sent_at = now() - interval '6 minutes', "
          "expires_at = now() - interval '1 minute'")                            # 5 dk geçmiş gibi
    assert istemci.post(f'{API}/kayit/dogrula', json={'eposta': KULLANICI['eposta'], 'kod': kod}).status_code == 400

    istemci.post(f'{API}/kayit/kod-tekrar', json={'eposta': KULLANICI['eposta']})   # 60 sn geçti → yeni kod
    yeni = son_kod()
    assert istemci.post(f'{API}/kayit/dogrula', json={'eposta': KULLANICI['eposta'], 'kod': yeni}).status_code == 200
    assert istemci.post(f'{API}/kayit/dogrula', json={'eposta': KULLANICI['eposta'], 'kod': yeni}).status_code == 400


# ── Giriş ─────────────────────────────────────────────────────────────────────
def test_dogrulanmamis_hesap_giremez(istemci):
    istemci.post(f'{API}/kayit', json=KULLANICI)
    r = istemci.post(f'{API}/giris', json={'kimlik': KULLANICI['eposta'], 'sifre': KULLANICI['sifre']})
    assert r.status_code == 403


@pytest.mark.parametrize('kimlik, kanal', [('isam@ornek.com', 'email'), ('+90 532 123 45 67', 'sms')])
def test_giris_kod_token_ben(istemci, kimlik, kanal):                # FR-006, FR-007
    kayitli_ve_dogrulanmis(istemci)
    if kanal == 'sms':
        assert istemci.post(f'{API}/giris', json={'kimlik': kimlik, 'sifre': KULLANICI['sifre']}).status_code == 403
        once = len(bildirim.GIDEN)
        assert istemci.post(f'{API}/sifre-sifirla', json={'kimlik': kimlik}).status_code == 200
        assert len(bildirim.GIDEN) == once
        eposta = giris_yap(istemci)
        baslik = {'Authorization': f"Bearer {eposta['erisim_token']}"}
        assert istemci.post(f'{API}/telefon/kod').status_code == 401
        assert istemci.post(f'{API}/telefon/kod', headers=baslik).status_code == 200
        assert bildirim.GIDEN[-1]['kanal'] == 'sms'
        kod = son_kod()
        assert istemci.post(f'{API}/telefon/kod', headers=baslik).status_code == 429
        assert istemci.post(f'{API}/telefon/dogrula', headers=baslik, json={'kod': kod}).status_code == 200
        assert istemci.post(f'{API}/telefon/dogrula', headers=baslik, json={'kod': kod}).status_code == 409
    t = giris_yap(istemci, kimlik)
    assert bildirim.GIDEN[-1]['kanal'] == kanal                       # kod, girişte kullanılan kanala gitti
    r = istemci.get(f'{API}/ben', headers={'Authorization': f"Bearer {t['erisim_token']}"})
    assert r.status_code == 200
    assert r.json()['eposta'] == 'isam@ornek.com' and r.json()['telefon'] == '+905** *** ** 67'
    assert r.json()['telefon_dogrulandi'] is (kanal == 'sms')


def test_yanlis_bilgide_ayni_mesaj(istemci):                         # FR-009
    kayitli_ve_dogrulanmis(istemci)
    yok = istemci.post(f'{API}/giris', json={'kimlik': 'yok@ornek.com', 'sifre': 'Portfoy2026'})
    yanlis = istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': 'Yanlis1234'})
    assert yok.status_code == yanlis.status_code == 401
    assert yok.json() == yanlis.json() == {'detail': 'Bilgiler hatalı'}


def test_bes_hatada_kilit(istemci):                                   # FR-009
    kayitli_ve_dogrulanmis(istemci)
    for _ in range(5):
        assert istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': 'Yanlis1234'}).status_code == 401
    r = istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': KULLANICI['sifre']})
    assert r.status_code == 423                                       # doğru şifre bile kabul edilmez


def test_tokensiz_ve_suresi_dolmus_token_401(istemci):               # FR-010
    kayitli_ve_dogrulanmis(istemci)
    assert istemci.get(f'{API}/ben').status_code == 401
    kid = sorgu("SELECT id FROM users")
    eski = erisim_token_uret(kid, 'user', sure=timedelta(seconds=-1))
    r = istemci.get(f'{API}/ben', headers={'Authorization': f'Bearer {eski}'})
    assert r.status_code == 401 and 'süresi doldu' in r.json()['detail']


def test_yenileme_rotasyonu_ve_cikis(istemci):                       # NFR-011
    kayitli_ve_dogrulanmis(istemci)
    t1 = giris_yap(istemci)
    t2 = istemci.post(f'{API}/yenile', json={'yenileme_token': t1['yenileme_token']}).json()
    assert t2['yenileme_token'] != t1['yenileme_token']
    assert istemci.post(f'{API}/yenile', json={'yenileme_token': t1['yenileme_token']}).status_code == 401
    assert istemci.post(f'{API}/cikis', json={'yenileme_token': t2['yenileme_token']}).status_code == 204
    assert istemci.post(f'{API}/yenile', json={'yenileme_token': t2['yenileme_token']}).status_code == 401


# ── FR-011: şifre sıfırlama ───────────────────────────────────────────────────
def test_sifre_sifirlama_akisi(istemci):                              # FR-011
    kayitli_ve_dogrulanmis(istemci)
    eski = giris_yap(istemci)
    yok = istemci.post(f'{API}/sifre-sifirla', json={'kimlik': 'yok@ornek.com'})
    var = istemci.post(f'{API}/sifre-sifirla', json={'kimlik': 'isam@ornek.com'})
    assert yok.status_code == var.status_code == 200 and yok.json() == var.json()   # hesap varlığı sızmaz
    assert bildirim.GIDEN[-1]['amac'] == 'reset'
    assert istemci.post(f'{API}/sifre-sifirla/dogrula', json={'kimlik': 'isam@ornek.com', 'kod': '000000'}).status_code == 400
    t = istemci.post(f'{API}/sifre-sifirla/dogrula', json={'kimlik': 'isam@ornek.com', 'kod': son_kod()})
    assert t.status_code == 200
    tok = t.json()['sifirlama_token']
    assert istemci.post(f'{API}/sifre-sifirla/yeni', json={'sifirlama_token': tok, 'yeni_sifre': 'kisa'}).status_code == 422
    assert istemci.post(f'{API}/sifre-sifirla/yeni', json={'sifirlama_token': tok, 'yeni_sifre': KULLANICI['sifre']}).status_code == 422
    assert istemci.post(f'{API}/sifre-sifirla/yeni', json={'sifirlama_token': tok, 'yeni_sifre': 'YeniSifre2027'}).status_code == 200
    assert istemci.post(f'{API}/sifre-sifirla/yeni', json={'sifirlama_token': tok, 'yeni_sifre': 'Baska2028x'}).status_code == 400  # tek kullanım
    assert istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': KULLANICI['sifre']}).status_code == 401
    sorgu("UPDATE verification_codes SET sent_at = sent_at - interval '2 minutes'")   # 60 sn kod bekleme (FR-008)
    assert istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': 'YeniSifre2027'}).status_code == 200
    assert istemci.post(f'{API}/yenile', json={'yenileme_token': eski['yenileme_token']}).status_code == 401  # eski oturum kapandı


def test_sifirlama_kilidi_acar(istemci):                               # FR-009 + FR-011
    kayitli_ve_dogrulanmis(istemci)
    for _ in range(5):
        istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': 'Yanlis1234'})
    istemci.post(f'{API}/sifre-sifirla', json={'kimlik': '0532 123 45 67'})
    assert bildirim.GIDEN[-1]['kanal'] == 'sms'
    tok = istemci.post(f'{API}/sifre-sifirla/dogrula', json={'kimlik': '0532 123 45 67', 'kod': son_kod()}).json()['sifirlama_token']
    istemci.post(f'{API}/sifre-sifirla/yeni', json={'sifirlama_token': tok, 'yeni_sifre': 'YeniSifre2027'}).raise_for_status()
    assert istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': 'YeniSifre2027'}).status_code == 200


def test_pin_anahtari_sifre_degisince_degisir(istemci):               # FR-138
    kayitli_ve_dogrulanmis(istemci)
    b = lambda t: istemci.get(f'{API}/ben', headers={'Authorization': f"Bearer {t['erisim_token']}"}).json()['pin_anahtari']
    a1 = b(giris_yap(istemci))
    sorgu("UPDATE verification_codes SET sent_at = sent_at - interval '2 minutes'")
    assert b(giris_yap(istemci)) == a1                                 # aynı hesap, aynı şifre → aynı anahtar
    istemci.post(f'{API}/sifre-sifirla', json={'kimlik': 'isam@ornek.com'})
    tok = istemci.post(f'{API}/sifre-sifirla/dogrula', json={'kimlik': 'isam@ornek.com', 'kod': son_kod()}).json()['sifirlama_token']
    istemci.post(f'{API}/sifre-sifirla/yeni', json={'sifirlama_token': tok, 'yeni_sifre': 'YeniSifre2027'}).raise_for_status()
    sorgu("UPDATE verification_codes SET sent_at = sent_at - interval '2 minutes'")
    assert istemci.post(f'{API}/giris', json={'kimlik': 'isam@ornek.com', 'sifre': 'YeniSifre2027'}).status_code == 200
    t = istemci.post(f'{API}/giris/dogrula', json={'kimlik': 'isam@ornek.com', 'kod': son_kod()}).json()
    assert b(t) != a1                                                  # şifre değişti → yeni PIN istenir
