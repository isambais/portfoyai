"""Canlı model izleme ve sistem durumu (İP8)."""
import json

import pytest

from app.api import sistem
from app.izleme.model import hesapla
from test_emir import ali, istemci  # noqa: F401
from test_oneri import calistir, gecmis_fiyatlar


@pytest.mark.db
def test_canli_izleme_hesaplar(istemci, ali, tmp_path, monkeypatch):
    gecmis_fiyatlar()                                       # 300 iş günü: geçen yıl + 2026
    s = calistir(hesapla)
    assert s['durum'] == 'ok' and s['baslangic'] >= '2026-01-01'
    m = s['modeller']
    assert set(m) == {'Markowitz maks-Sharpe (uygulamadaki model)', '1/N (eşit ağırlık)', 'XU100 al-tut'}
    for v in m.values():
        assert len(v['seri']) == s['gun'] and v['seri'][0] == 1.0 and -1 < v['TL']['max_dusus'] <= 0
    dosya = tmp_path / 'canli_izleme.json'
    monkeypatch.setattr(sistem, 'IZLEME_DOSYASI', dosya)
    assert istemci.get('/api/v1/sistem/model-izleme', headers=ali).json()['durum'] == 'hesaplanmadi'
    dosya.write_text(json.dumps(s), encoding='utf-8')
    assert istemci.get('/api/v1/sistem/model-izleme', headers=ali).json()['gun'] == s['gun']


@pytest.mark.db
def test_sistem_durumu(istemci, ali, tmp_path, monkeypatch):
    monkeypatch.setattr(sistem, 'LOG_KLASORU', tmp_path)
    (tmp_path / 'api.jsonl').write_text('\n'.join(json.dumps(dict(zaman=f'2099-01-01T00:00:0{i}+00:00', mesaj='istek', durum=d, sure_ms=t))
                                                  for i, (d, t) in enumerate([(200, 10), (200, 20), (500, 300)])), encoding='utf-8')
    (tmp_path / 'zamanlayici.jsonl').write_text(json.dumps(dict(baslangic='2026-12-20T19:15:00+03:00', sonuc='basarili', sure_sn=95)),
                                                encoding='utf-8')
    d = istemci.get('/api/v1/sistem/durum', headers=ali).json()
    assert [k['ad'] for k in d['kaynaklar']] == ['Fiyatlar', 'Makro veriler', 'Haberler']
    assert d['kaynaklar'][2]['durum'] == 'ertelendi'
    assert d['api']['istek'] == 3 and d['api']['hata_orani'] == pytest.approx(1 / 3, abs=1e-3)
    assert d['zamanlayici']['son']['sonuc'] == 'basarili' and d['zamanlayici']['son_7_basarili'] == 1
    assert istemci.get('/api/v1/sistem/durum').status_code == 401
