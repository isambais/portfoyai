"""Öğren · günün kartı: içerik, kalıcı ilerleme, günün kartı seçimi (v1.17)."""
import json
from datetime import date
from pathlib import Path

import pytest

from app.api.ogren import DOSYA, gunun_karti
from test_emir import ali, istemci  # noqa: F401

YOL = '/api/v1/ogren'


def test_icerik_gecerli():
    ic = json.loads(Path(DOSYA).read_text(encoding='utf-8'))
    ids = [k['id'] for k in ic['kartlar']]
    assert len(ids) == len(set(ids)) >= 10
    for k in ic['kartlar']:
        assert k['baslik'] and k['metin'] and k['ornek'] and k['uygulamada']['yol'].startswith('/')
    assert len(ic['sozluk']) >= 15


def test_gunun_karti():
    ids = ['a', 'b', 'c']
    g = date(2026, 1, 1)                                     # yılın 1. günü → 1 % 3 = 'b'
    assert gunun_karti(ids, set(), g) == 'b'
    assert gunun_karti(ids, {'b'}, g) == 'c'                 # bitince sıradaki
    assert gunun_karti(ids, {'a', 'b', 'c'}, g) == 'b'


@pytest.mark.db
def test_ilerleme_kalici(istemci, ali):  # noqa: F811
    o = istemci.get(YOL, headers=ali).json()
    assert o['tamamlanan'] == 0 and o['gunun_karti'] in {k['id'] for k in o['kartlar']}
    g = o['gunun_karti']
    assert istemci.post(f'{YOL}/{g}/tamamla', headers=ali).status_code == 204
    assert istemci.post(f'{YOL}/{g}/tamamla', headers=ali).status_code == 204        # tekrar güvenli
    o2 = istemci.get(YOL, headers=ali).json()
    assert o2['tamamlanan'] == 1 and o2['gunun_karti'] != g
    assert next(k for k in o2['kartlar'] if k['id'] == g)['tamamlandi']
    assert istemci.post(f'{YOL}/yok/tamamla', headers=ali).status_code == 404
    assert istemci.delete(f'{YOL}/{g}/tamamla', headers=ali).status_code == 204
    assert istemci.get(YOL, headers=ali).json()['tamamlanan'] == 0
    assert istemci.get(YOL).status_code == 401
