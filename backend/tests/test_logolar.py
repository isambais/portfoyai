"""Şirket logoları: config/logolar/ klasöründeki dosyalar listelenir ve sunulur."""
import pytest

from app.api import varliklar
from test_portfoy import istemci  # noqa: F401  (fixture)

pytestmark = pytest.mark.db


def test_logolar_listelenir_ve_sunulur(istemci, tmp_path, monkeypatch):  # noqa: F811
    monkeypatch.setattr(varliklar, 'LOGO_DIZINI', tmp_path)
    assert istemci.get('/api/v1/varliklar/logolar').json() == []
    (tmp_path / 'thyao.png').write_bytes(b'\x89PNG\r\n\x1a\nveri')
    (tmp_path / 'BENIOKU.md').write_text('not')
    assert istemci.get('/api/v1/varliklar/logolar').json() == ['THYAO']
    r = istemci.get('/api/v1/varliklar/logolar/THYAO')
    assert r.status_code == 200 and r.content.endswith(b'veri')
    assert istemci.get('/api/v1/varliklar/logolar/GARAN').status_code == 404
    assert istemci.get('/api/v1/varliklar/logolar/..%2F..%2F.env').status_code == 404


def test_logo_klasoru_yoksa_bos(istemci, tmp_path, monkeypatch):  # noqa: F811
    monkeypatch.setattr(varliklar, 'LOGO_DIZINI', tmp_path / 'yok')
    assert istemci.get('/api/v1/varliklar/logolar').json() == []


def test_kategori_fotolari(istemci, tmp_path, monkeypatch):  # noqa: F811
    monkeypatch.setattr(varliklar, 'KATEGORI_DIZINI', tmp_path)
    assert istemci.get('/api/v1/varliklar/kategori-fotolari').json() == []
    (tmp_path / 'Bankalar.JPG').write_bytes(b'\xff\xd8foto')
    (tmp_path / 'BENIOKU.md').write_text('not')
    r = istemci.get('/api/v1/varliklar/kategori-fotolari').json()
    assert [x['kod'] for x in r] == ['bankalar'] and r[0]['surum'] > 0
    r = istemci.get('/api/v1/varliklar/kategori-fotolari/bankalar')
    assert r.status_code == 200 and r.content.endswith(b'foto')
    assert istemci.get('/api/v1/varliklar/kategori-fotolari/kripto').status_code == 404
