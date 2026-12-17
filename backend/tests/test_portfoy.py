"""Sanal portföy uç noktaları — gerçek PostgreSQL ile (docker compose up -d gerekir)."""
import uuid

import pytest
from fastapi.testclient import TestClient

from app.core import bildirim
from app.main import app
from conftest import sorgu

pytestmark = pytest.mark.db
AUTH, PF = '/api/v1/auth', '/api/v1/portfoyler'
ORNEK = dict(ad='Ana portföy', baslangic_sermayesi=100000, varliklar=['thyao', 'XAU_G', 'USDTRY'])


@pytest.fixture
def istemci(temiz_db):
    with TestClient(app) as c:
        yield c


def giris_basligi(c, eposta, telefon):
    """Kayıt → doğrulama → giriş → token; Authorization başlığını döner."""
    c.post(f'{AUTH}/kayit', json=dict(ad_soyad='Test Kişi', eposta=eposta, telefon=telefon, sifre='Portfoy2026',
                                      kvkk_onay=True, tavsiye_degil_onay=True))
    c.post(f'{AUTH}/kayit/dogrula', json={'eposta': eposta, 'kod': bildirim.GIDEN[-1]['kod']})
    c.post(f'{AUTH}/giris', json={'kimlik': eposta, 'sifre': 'Portfoy2026'})
    t = c.post(f'{AUTH}/giris/dogrula', json={'kimlik': eposta, 'kod': bildirim.GIDEN[-1]['kod']}).json()
    return {'Authorization': f"Bearer {t['erisim_token']}"}


@pytest.fixture
def ali(istemci):
    return giris_basligi(istemci, 'ali@ornek.com', '0532 111 11 11')


@pytest.fixture
def ayse(istemci):
    return giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')


def test_varlik_listesi(istemci):
    r = istemci.get('/api/v1/varliklar')
    semboller = {v['sembol'] for v in r.json()}
    assert r.status_code == 200 and len(semboller) == 66            # 68 − 2 endeks (yalnız kıyas)
    assert {'THYAO', 'XAU_G', 'BTC', 'SPX'} <= semboller and 'XU100' not in semboller


def test_olustur_listele_detay(istemci, ali):                          # FR-028
    r = istemci.post(PF, json=ORNEK, headers=ali)
    assert r.status_code == 201
    p = r.json()
    assert p['tur'] == 'sanal' and float(p['nakit']) == 100000             # FR-039: etiketli
    assert p['varliklar'] == ['THYAO', 'USDTRY', 'XAU_G']                   # büyük harfe çevrildi
    assert sorgu("SELECT count(*) FROM cash_movements WHERE kind = 'initial'") == 1
    assert [x['id'] for x in istemci.get(PF, headers=ali).json()] == [p['id']]
    assert istemci.get(f"{PF}/{p['id']}", headers=ali).json()['varliklar'] == p['varliklar']


def test_kural_ihlali_eksikleri_gosterir(istemci, ali):                # FR-029
    r = istemci.post(PF, json={**ORNEK, 'baslangic_sermayesi': 500, 'varliklar': ['THYAO', 'thyao']}, headers=ali)
    assert r.status_code == 422
    assert set(r.json()['detail']['eksik']) == {'başlangıç sermayesi en az 1.000 TL', 'en az 2 farklı varlık'}


@pytest.mark.parametrize('varliklar', [['THYAO', 'YOKBOYLE'], ['THYAO', 'XU100']])
def test_bilinmeyen_ya_da_islem_gormeyen_varlik(istemci, ali, varliklar):
    r = istemci.post(PF, json={**ORNEK, 'varliklar': varliklar}, headers=ali)
    assert r.status_code == 422 and r.json()['detail']['varliklar']


def test_baskasinin_portfoyu_403(istemci, ali, ayse):                   # NFR-012
    pid = istemci.post(PF, json=ORNEK, headers=ali).json()['id']
    assert istemci.get(f'{PF}/{pid}', headers=ayse).status_code == 403
    assert istemci.patch(f'{PF}/{pid}', json={'ad': 'Benim'}, headers=ayse).status_code == 403
    assert istemci.post(f'{PF}/{pid}/para-ekle', json={'tutar': 1}, headers=ayse).status_code == 403
    assert istemci.delete(f'{PF}/{pid}', headers=ayse).status_code == 403
    assert istemci.get(PF, headers=ayse).json() == []                     # listede de görünmez
    assert istemci.get(f'{PF}/{uuid.uuid4()}', headers=ali).status_code == 404


def test_tokensiz_401(istemci):
    assert istemci.get(PF).status_code == 401
    assert istemci.post(PF, json=ORNEK).status_code == 401


def test_uc_portfoy_adlandir_sil(istemci, ali):                        # FR-030
    idler = [istemci.post(PF, json={**ORNEK, 'ad': f'P{i}'}, headers=ali).json()['id'] for i in range(3)]
    assert len(istemci.get(PF, headers=ali).json()) == 3
    assert istemci.patch(f'{PF}/{idler[0]}', json={'ad': 'Emeklilik'}, headers=ali).json()['ad'] == 'Emeklilik'
    assert istemci.delete(f'{PF}/{idler[1]}', headers=ali).status_code == 204
    assert len(istemci.get(PF, headers=ali).json()) == 2
    assert istemci.get(f'{PF}/{idler[1]}', headers=ali).status_code == 404
    assert sorgu("SELECT count(*) FROM portfolios") == 3                 # yumuşak silme: satır duruyor


def test_para_ekle(istemci, ali):                                       # FR-031
    pid = istemci.post(PF, json=ORNEK, headers=ali).json()['id']
    r = istemci.post(f'{PF}/{pid}/para-ekle', json={'tutar': 5000}, headers=ali)
    assert r.status_code == 200 and float(r.json()['nakit']) == 105000
    assert sorgu("SELECT count(*) FROM cash_movements WHERE kind = 'topup'") == 1
    for tutar in (0, -10, 1000001):
        assert istemci.post(f'{PF}/{pid}/para-ekle', json={'tutar': tutar}, headers=ali).status_code == 422


def test_nakit_hareketleri(istemci, ali, ayse):                          # FR-031
    p = istemci.post(PF, json=ORNEK, headers=ali).json()
    istemci.post(f"{PF}/{p['id']}/para-ekle", json={'tutar': 2500}, headers=ali)
    r = istemci.get(f"{PF}/{p['id']}/nakit-hareketleri", headers=ali)
    assert r.status_code == 200
    h = r.json()
    assert sorted((x['tur'], float(x['tutar'])) for x in h) == [('baslangic', 100000.0), ('ekleme', 2500.0)]
    assert istemci.get(f"{PF}/{p['id']}/nakit-hareketleri", headers=ayse).status_code == 403   # NFR-012
