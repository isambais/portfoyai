"""Güvenlik yardımcıları — veritabanı gerektirmez."""
import uuid
from datetime import timedelta

import jwt
import pytest
from cryptography.exceptions import InvalidTag

from app.core import guvenlik as g


@pytest.mark.parametrize('sifre, eksik', [
    ('Portfoy2026', []),
    ('kisa1', ['en az 8 karakter']),
    ('sadeceharf', ['en az bir rakam']),
    ('12345678', ['en az bir harf']),
])
def test_sifre_kurali(sifre, eksik):                       # FR-002
    assert g.sifre_eksikleri(sifre) == eksik


def test_bcrypt_acik_sifre_saklamaz():                    # NFR-009
    h = g.sifre_hashle('Portfoy2026')
    assert 'Portfoy2026' not in h and g.sifre_dogru('Portfoy2026', h) and not g.sifre_dogru('yanlis123', h)


def test_aes_gcm_geri_cozulur_ve_her_seferinde_farkli():  # NFR-017
    a, b = g.sifrele('isam@ornek.com'), g.sifrele('isam@ornek.com')
    assert a != b                                         # rastgele nonce
    assert g.coz(a) == g.coz(b) == 'isam@ornek.com'


def test_aes_gcm_kurcalanirsa_cozulmez():
    veri = bytearray(g.sifrele('isam@ornek.com'))
    veri[-1] ^= 1
    with pytest.raises(InvalidTag):
        g.coz(bytes(veri))


def test_arama_ozeti_normalize():                         # FR-001: büyük harf/boşluk aynı hesabı bulur
    assert g.ozet(g.eposta_normal(' Isam@Ornek.COM ')) == g.ozet(g.eposta_normal('isam@ornek.com'))


@pytest.mark.parametrize('girdi', ['0532 123 45 67', '+90 532 123 4567', '5321234567', '(0532) 123-45-67'])
def test_telefon_normal(girdi):
    assert g.telefon_normal(girdi) == '+905321234567'


@pytest.mark.parametrize('girdi', ['0212 123 45 67', '123', '05321234'])
def test_telefon_gecersiz(girdi):
    with pytest.raises(ValueError):
        g.telefon_normal(girdi)


def test_kod_alti_hane_ve_amaca_bagli():
    kod, kid = g.kod_uret(), uuid.uuid4()
    assert len(kod) == 6 and kod.isdigit()
    assert g.kod_ozeti(kod, kid, 'login') != g.kod_ozeti(kod, kid, 'register')


def test_jwt_gecerli_ve_suresi_dolmus():                  # FR-010
    kid = uuid.uuid4()
    assert g.erisim_token_coz(g.erisim_token_uret(kid, 'user'))['sub'] == str(kid)
    with pytest.raises(jwt.ExpiredSignatureError):
        g.erisim_token_coz(g.erisim_token_uret(kid, 'user', sure=timedelta(seconds=-1)))


def test_jwt_baska_anahtarla_imzalanmissa_reddedilir():
    sahte = jwt.encode({'sub': str(uuid.uuid4()), 'tur': 'erisim', 'exp': 9999999999}, 'x' * 32, 'HS256')
    with pytest.raises(jwt.InvalidTokenError):
        g.erisim_token_coz(sahte)
