"""Profil görseli: yükle / değiştir / sil; yalnız JPEG-PNG; boyut sınırı; başkası görmez."""
import base64

import pytest

from test_emir import ali, istemci  # noqa: F401
from test_portfoy import giris_basligi

pytestmark = pytest.mark.db
B = '/api/v1/auth/ben'
JPEG = base64.b64encode(b'\xff\xd8\xff\xe0' + b'\x00' * 200).decode()
PNG = base64.b64encode(b'\x89PNG\r\n\x1a\n' + b'\x00' * 200).decode()


def test_foto(istemci, ali):  # noqa: F811
    assert istemci.get(B, headers=ali).json()['foto'] is None
    r = istemci.put(f'{B}/foto', headers=ali, json={'veri': JPEG})
    assert r.status_code == 200 and r.json()['foto'].startswith('data:image/jpeg;base64,')
    # data URL önekiyle de olur, PNG ile değişir
    r = istemci.put(f'{B}/foto', headers=ali, json={'veri': 'data:image/png;base64,' + PNG})
    assert r.json()['foto'].startswith('data:image/png;base64,')
    assert istemci.get(B, headers=ali).json()['foto'] == r.json()['foto']
    # başkasında görünmez
    ayse = giris_basligi(istemci, 'ayse@ornek.com', '0533 222 22 22')
    assert istemci.get(B, headers=ayse).json()['foto'] is None
    # geçersizler
    assert istemci.put(f'{B}/foto', headers=ali, json={'veri': base64.b64encode(b'GIF89a' + b'\x00' * 50).decode()}).status_code == 422
    assert istemci.put(f'{B}/foto', headers=ali, json={'veri': '!!!bozuk base64!!!'}).status_code == 422
    buyuk = base64.b64encode(b'\xff\xd8\xff' + b'\x00' * 420_000).decode()   # ~560 bin karakter: alana sığar, 400 KB'yi aşar
    assert istemci.put(f'{B}/foto', headers=ali, json={'veri': buyuk}).status_code == 413
    asiri = 'A' * 600_001                                                     # alan sınırını aşar
    assert istemci.put(f'{B}/foto', headers=ali, json={'veri': asiri}).status_code == 422
    # sil
    assert istemci.delete(f'{B}/foto', headers=ali).json()['foto'] is None
