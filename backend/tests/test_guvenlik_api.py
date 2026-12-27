"""Güvenlik testleri (İP9 · NFR-012, NFR-013, NFR-014, NFR-043): IDOR, istek sınırı, token kurcalama, enjeksiyon, başlıklar."""
import base64
import json
import re
import uuid
from datetime import timedelta

import jwt
import pytest

from app.core.guvenlik import erisim_token_uret
from app.core.sinir import Sinirlayici
from app.main import app
from test_emir import PF, ali, istemci, portfoy  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
GOVDE = {'post': {}, 'put': {}, 'patch': {'ad': 'x'}, 'delete': None, 'get': None}


@pytest.fixture
def ayse(istemci):
    return giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')


def test_idor_baskasinin_portfoyune_hic_erisilemez(istemci, ali, ayse, portfoy):      # NFR-012
    """Portföy kimliği alan BÜTÜN uç noktalar: başka kullanıcının token'ı ile hiçbiri 2xx dönmez, veri değişmez."""
    once = istemci.get(f'{PF}/{portfoy}', headers=ali).json()
    denenen = 0
    for yol, yontemler in app.openapi()['paths'].items():           # bütün uç noktalar (OpenAPI'den)
        if '{portfoy_id}' not in yol:
            continue
        for yontem in (y.upper() for y in yontemler):
            url = re.sub(r'\{(\w+)\}', lambda m: portfoy if m.group(1) == 'portfoy_id' else str(uuid.uuid4()), yol)
            govde = GOVDE[yontem.lower()]
            y = istemci.request(yontem, url, headers=ayse, **({'json': govde} if govde is not None else {}))
            assert y.status_code in (403, 404, 422), (yontem, yol, y.status_code)
            denenen += 1
    assert denenen >= 15
    assert istemci.get(f'{PF}/{portfoy}', headers=ali).json() == once          # hiçbir şey değişmedi


def test_istek_siniri(istemci):                                                       # NFR-013
    eski = app.state.sinirlayici
    app.state.sinirlayici = Sinirlayici(genel=5, kimlik=2)
    try:
        kodlar = [istemci.get('/api/v1/varliklar').status_code for _ in range(6)]
        assert kodlar[:5] == [200] * 5 and kodlar[5] == 429
        r = istemci.get('/api/v1/varliklar')
        assert r.status_code == 429 and int(r.headers['Retry-After']) > 0
        assert istemci.get('/health').status_code == 200                       # sağlık kontrolü sınırsız
        app.state.sinirlayici = Sinirlayici(genel=100, kimlik=2)
        g = [istemci.post('/api/v1/auth/giris', json={'kimlik': 'a@b.com', 'sifre': 'x'}).status_code for _ in range(3)]
        assert g == [401, 401, 429]                                               # şifre denemesi yavaşlatılır
    finally:
        app.state.sinirlayici = eski


def test_sinirlayici_pencere_kayar():
    s = Sinirlayici(genel=2, kimlik=0)
    assert s.kontrol('1.1.1.1', '/x', 0) is None and s.kontrol('1.1.1.1', '/x', 1) is None
    assert s.kontrol('1.1.1.1', '/x', 2) == 58.0
    assert s.kontrol('2.2.2.2', '/x', 2) is None                                # IP'ler birbirinden bağımsız
    assert s.kontrol('1.1.1.1', '/x', 61) is None                               # 60 sn sonra yeniden izin


def test_token_kurcalama(istemci, ali):                                               # NFR-011, NFR-043
    ben = lambda t: istemci.get('/api/v1/auth/ben', headers={'Authorization': f'Bearer {t}'}).status_code
    gercek = ali['Authorization'].split()[1]
    assert ben(gercek) == 200
    bas, govde, imza = gercek.split('.')
    yuk = json.loads(base64.urlsafe_b64decode(govde + '=='))
    yuk['sub'] = str(uuid.uuid4())                                               # başka kullanıcıya dönüştürme
    sahte = base64.urlsafe_b64encode(json.dumps(yuk).encode()).rstrip(b'=').decode()
    assert ben(f'{bas}.{sahte}.{imza}') == 401                                   # imza tutmaz
    assert ben(jwt.encode({'sub': yuk['sub'], 'tur': 'erisim'}, key=None, algorithm='none')) == 401   # alg=none
    assert ben(jwt.encode({'sub': yuk['sub'], 'tur': 'erisim', 'exp': 9999999999}, 'saldirganin-tahmin-ettigi-32-baytlik-anahtar!', algorithm='HS256')) == 401
    assert ben(erisim_token_uret(uuid.UUID(yuk['sub']), 'user', sure=timedelta(seconds=-1))) == 401   # süresi dolmuş
    assert ben('bozuk') == 401 and istemci.get('/api/v1/auth/ben').status_code == 401


def test_enjeksiyon_metin_olarak_kalir(istemci, ali):                                  # NFR-014
    zararli = "x'); DROP TABLE users; --<script>alert(1)</script>"
    r = istemci.post(PF, headers=ali, json=dict(ad=zararli[:40], baslangic_sermayesi=5000, varliklar=['THYAO', 'XAU_G']))
    assert r.status_code == 201 and r.json()['ad'] == zararli[:40]
    for kimlik in ["' OR '1'='1", "admin'--", 'a@b.com; DROP TABLE users']:
        assert istemci.post('/api/v1/auth/giris', json={'kimlik': kimlik, 'sifre': "' OR 1=1 --"}).status_code == 401
    assert istemci.get('/api/v1/varliklar').status_code == 200                   # tablolar yerinde


def test_guvenlik_basliklari(istemci, ali):
    r = istemci.get(PF, headers=ali)
    assert r.headers['X-Content-Type-Options'] == 'nosniff' and r.headers['X-Frame-Options'] == 'DENY'
    assert r.headers['Cache-Control'] == 'no-store' and 'X-Request-ID' in r.headers
