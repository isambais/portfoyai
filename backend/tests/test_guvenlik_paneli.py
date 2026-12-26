"""Güvenlik paneli: açık oturumlar (bu cihaz işaretli), oturum kapatma, şifre değiştirme."""
import pytest

from app.core import bildirim
from conftest import sorgu
from test_emir import ali, istemci  # noqa: F401

pytestmark = pytest.mark.db
A = '/api/v1/auth'


def _ikinci_cihaz(c, eposta='ali@ornek.com', sifre='Portfoy2026'):
    sorgu("UPDATE verification_codes SET sent_at = sent_at - interval '2 minutes'")   # 60 sn kod bekleme kuralını geç
    c.post(f'{A}/giris', json={'kimlik': eposta, 'sifre': sifre})
    t = c.post(f'{A}/giris/dogrula', json={'kimlik': eposta, 'kod': bildirim.GIDEN[-1]['kod'], 'cihaz': 'iOS · iPhone 15'}).json()
    return {'Authorization': f"Bearer {t['erisim_token']}"}, t['yenileme_token']


def test_oturumlar(istemci, ali):  # noqa: F811
    liste = istemci.get(f'{A}/oturumlar', headers=ali).json()
    assert len(liste) == 1 and liste[0]['bu_cihaz'] is True
    ikinci, yenileme = _ikinci_cihaz(istemci)
    liste = istemci.get(f'{A}/oturumlar', headers=ali).json()
    assert len(liste) == 2 and sum(o['bu_cihaz'] for o in liste) == 1
    diger = next(o for o in liste if not o['bu_cihaz'])
    assert diger['cihaz'] == 'iOS · iPhone 15'
    # kendi oturumunu buradan kapatamaz
    kendi = next(o for o in liste if o['bu_cihaz'])
    assert istemci.delete(f"{A}/oturumlar/{kendi['id']}", headers=ali).status_code == 409
    # diğerini kapat → o cihaz token yenileyemez
    assert len(istemci.delete(f"{A}/oturumlar/{diger['id']}", headers=ali).json()) == 1
    assert istemci.post(f'{A}/yenile', json={'yenileme_token': yenileme}).status_code == 401
    assert istemci.delete(f"{A}/oturumlar/{diger['id']}", headers=ali).status_code == 404
    # hepsini kapat (bu cihaz hariç)
    _ikinci_cihaz(istemci)
    _ikinci_cihaz(istemci)
    assert len(istemci.get(f'{A}/oturumlar', headers=ali).json()) == 3
    liste = istemci.post(f'{A}/oturumlar/digerleri-kapat', headers=ali).json()
    assert len(liste) == 1 and liste[0]['bu_cihaz']


def test_sifre_degistir(istemci, ali):  # noqa: F811
    _, yenileme = _ikinci_cihaz(istemci)
    Y = f'{A}/sifre-degistir'
    assert istemci.post(Y, headers=ali, json={'eski_sifre': 'yanlis123', 'yeni_sifre': 'Yeni2026sifre'}).status_code == 400
    assert istemci.post(Y, headers=ali, json={'eski_sifre': 'Portfoy2026', 'yeni_sifre': 'kisa1'}).status_code == 422
    assert istemci.post(Y, headers=ali, json={'eski_sifre': 'Portfoy2026', 'yeni_sifre': 'Portfoy2026'}).status_code == 422
    assert istemci.post(Y, headers=ali, json={'eski_sifre': 'Portfoy2026', 'yeni_sifre': 'Yeni2026sifre'}).status_code == 200
    # diğer cihaz çıkış yaptı, bu cihaz açık
    assert istemci.post(f'{A}/yenile', json={'yenileme_token': yenileme}).status_code == 401
    assert len(istemci.get(f'{A}/oturumlar', headers=ali).json()) == 1
    # eski şifre artık çalışmaz, yenisi çalışır
    assert istemci.post(f'{A}/giris', json={'kimlik': 'ali@ornek.com', 'sifre': 'Portfoy2026'}).status_code == 401
    sorgu("UPDATE verification_codes SET sent_at = sent_at - interval '2 minutes'")
    assert istemci.post(f'{A}/giris', json={'kimlik': 'ali@ornek.com', 'sifre': 'Yeni2026sifre'}).status_code == 200
