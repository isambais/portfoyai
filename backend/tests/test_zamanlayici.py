"""Zamanlayıcı (İP8): koşu saati, kaçırılan koşu, log maskeleme, istek kimliği."""
from datetime import datetime

from app.core.kayit import maskele
from app.emir.hesap import ISTANBUL
from app.zamanlayici import kacirildi_mi, sonraki_an

T = lambda h, m=0, g=20: datetime(2026, 12, g, h, m, tzinfo=ISTANBUL)


def test_sonraki_an():
    assert sonraki_an(T(10)) == T(19, 15)
    assert sonraki_an(T(19, 15)) == T(19, 15, 21)          # tam saatinde: ertesi gün
    assert sonraki_an(T(23)) == T(19, 15, 21)


def test_kacirilan_kosu():
    assert kacirildi_mi(T(21), None)                       # hiç koşu yok, saat geçti
    assert kacirildi_mi(T(21), T(19, 15, 19))              # son başarılı dün
    assert not kacirildi_mi(T(21), T(19, 20))              # bugün saatinden sonra koştu
    assert not kacirildi_mi(T(10), T(19, 15, 19))          # bugünün saati daha gelmedi


def test_log_maskeleme():                                   # NFR-018
    m = maskele('kayıt: isambais23@gmail.com, tel 0532 123 45 67')
    assert 'isambais23' not in m and 'is***@gmail.com' in m
    assert '123 45' not in m and '532 *** ** 67' in m
