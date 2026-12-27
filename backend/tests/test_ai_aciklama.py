"""Öneri açıklaması: dil modeli yazar, olmazsa şablon kalır; dağılım hiç değişmez."""
import json

import pytest

from app.oneri import ai_aciklama, risk_sorulari
from test_emir import PF, ali, istemci  # noqa: F401
from test_oneri import gecmis_fiyatlar, portfoy3  # noqa: F401

pytestmark = pytest.mark.db
YANIT = json.dumps({'ozet': 'Altının payı artıyor; son bir yılda daha az dalgalandı.',
                    'aciklama': 'Önerilen dağılımda altının payı artıyor, THYAO azalıyor. Altın son bir yılda daha sakin '
                                'seyretti ve hisseyle birlikte hareket etmedi; bu yüzden toplam risk düşüyor.'})


def test_anahtar_yoksa_sablon(istemci, ali, portfoy3, monkeypatch):  # noqa: F811
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    monkeypatch.delenv('ANTHROPIC_API_KEY', raising=False)
    gecmis_fiyatlar()
    o = istemci.post(f'{PF}/{portfoy3}/oneri/yenile', headers=ali).json()
    assert o['aciklama_kaynak'] == 'sablon' and o['ozet'] is None and 'garanti etmez' in o['aciklama']


def test_dil_modeli_yazar_bir_kez(istemci, ali, portfoy3, monkeypatch):  # noqa: F811
    monkeypatch.setenv('GEMINI_API_KEY', 'g')
    monkeypatch.delenv('RISK_SORU_SAGLAYICI', raising=False)
    risk_sorulari._sayac.clear()
    cagri = []

    async def sahte(istemci_, saglayici, anahtar, mesaj, sistem=None, sicaklik=0.9):
        cagri.append(mesaj)
        assert sistem == ai_aciklama.SISTEM and '→' in mesaj and '@' not in mesaj
        return YANIT
    monkeypatch.setattr(ai_aciklama, '_iste', sahte)
    gecmis_fiyatlar()
    o = istemci.post(f'{PF}/{portfoy3}/oneri/yenile', headers=ali).json()
    assert o['aciklama_kaynak'] == 'ai' and o['ozet'].startswith('Altının payı')
    assert o['aciklama'].endswith('yatırım tavsiyesi değildir.')
    g = istemci.get(f'{PF}/{portfoy3}/oneri', headers=ali).json()
    assert g['aciklama'] == o['aciklama'] and g['agirliklar'] == o['agirliklar'] and len(cagri) == 1   # bir kez yazılır


def test_kurala_uymayan_yanit_sablona_duser(istemci, ali, portfoy3, monkeypatch):  # noqa: F811
    monkeypatch.setenv('GEMINI_API_KEY', 'g')
    risk_sorulari._sayac.clear()

    async def sahte(*a, **k):
        return json.dumps({'ozet': 'Bu dağılım kesin kazandırır, hemen al.', 'aciklama': 'x' * 80})
    monkeypatch.setattr(ai_aciklama, '_iste', sahte)
    gecmis_fiyatlar()
    o = istemci.post(f'{PF}/{portfoy3}/oneri/yenile', headers=ali).json()
    assert o['aciklama_kaynak'] == 'sablon'
