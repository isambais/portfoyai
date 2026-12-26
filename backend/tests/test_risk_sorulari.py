"""Yapay zekâ ile risk soruları: geçerli yanıt, bozuk yanıt, kurala uymayan puanlar, anahtar yok."""
import asyncio
import json

import httpx
import pytest

from app.oneri import risk_sorulari as rs
from test_portfoy import ali, istemci  # noqa: F401  (fixture'lar)


def _soru(i, puanlar=(1, 2, 3)):
    return {'soru': f'Örnek soru numarası {i}?', 'ipucu': 'Kısa bir ipucu.',
            'secenekler': [{'metin': f'Seçenek {p}', 'puan': p} for p in puanlar]}


def _istemci(govde: str, durum: int = 200):
    def yanit(istek: httpx.Request) -> httpx.Response:
        assert istek.headers['x-api-key'] == 'test-anahtari'
        gonderilen = json.loads(istek.content)
        assert 'Davranış özeti' in gonderilen['messages'][0]['content']
        return httpx.Response(durum, json={'content': [{'type': 'text', 'text': govde}]})
    return httpx.AsyncClient(transport=httpx.MockTransport(yanit))


@pytest.fixture
def anahtar(monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    monkeypatch.delenv('RISK_SORU_SAGLAYICI', raising=False)
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'test-anahtari')
    rs._sayac.clear()


def test_gecerli_yanit_kullanilir(anahtar):  # noqa: ARG001
    metin = 'İşte sorular: ' + json.dumps({'sorular': [_soru(i, (3, 1, 2)) for i in range(6)]})
    sorular, kaynak = asyncio.run(rs.uret('u1', {'ilk_test': True}, _istemci(metin)))
    assert kaynak == 'ai' and len(sorular) == 6
    assert [s.puan for s in sorular[0].secenekler] == [1, 2, 3]                    # temkinliden cesura sıralandı


@pytest.mark.parametrize('govde', [
    'JSON yok, sadece yazı',
    json.dumps({'sorular': [_soru(i) for i in range(5)]}),                         # 5 soru
    json.dumps({'sorular': [_soru(i, (1, 1, 3)) for i in range(6)]}),              # puanlar 1-2-3 değil
])
def test_bozuk_yanitta_sabit_sorular(anahtar, govde):  # noqa: ARG001
    sorular, kaynak = asyncio.run(rs.uret('u2', {'ilk_test': False}, _istemci(govde)))
    assert kaynak == 'sabit' and sorular == rs.SABIT


def test_sunucu_hatasinda_sabit(anahtar):  # noqa: ARG001
    sorular, kaynak = asyncio.run(rs.uret('u3', {}, _istemci('{}', durum=529)))
    assert kaynak == 'sabit'


def test_gemini_varsayilan_ve_yaniti_okunur(monkeypatch):
    monkeypatch.setenv('GEMINI_API_KEY', 'g-anahtar')
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'c-anahtar')                         # ikisi de varsa Gemini seçilir
    monkeypatch.delenv('RISK_SORU_SAGLAYICI', raising=False)
    rs._sayac.clear()

    def yanit(istek: httpx.Request) -> httpx.Response:
        assert istek.url.host == 'generativelanguage.googleapis.com' and 'gemini-flash-lite-latest' in istek.url.path
        assert istek.headers['x-goog-api-key'] == 'g-anahtar'
        g = json.loads(istek.content)
        assert g['generationConfig']['responseMimeType'] == 'application/json' and 'PortföyAI' in g['systemInstruction']['parts'][0]['text']
        metin = json.dumps({'sorular': [_soru(i) for i in range(6)]})
        return httpx.Response(200, json={'candidates': [{'content': {'parts': [{'text': metin}]}}]})
    sorular, kaynak = asyncio.run(rs.uret('g1', {'ilk_test': True}, httpx.AsyncClient(transport=httpx.MockTransport(yanit))))
    assert kaynak == 'ai' and len(sorular) == 6


def test_saglayici_zorlama(monkeypatch):
    monkeypatch.setenv('GEMINI_API_KEY', 'g')
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'c')
    monkeypatch.setenv('RISK_SORU_SAGLAYICI', 'claude')
    assert rs._saglayici() == ('claude', 'c')
    monkeypatch.setenv('RISK_SORU_SAGLAYICI', 'gemini')
    monkeypatch.delenv('GEMINI_API_KEY')
    assert rs._saglayici() is None                                                 # seçilen sağlayıcının anahtarı yok


def test_anahtar_yoksa_sabit_ve_gunluk_sinir(monkeypatch):
    monkeypatch.delenv('ANTHROPIC_API_KEY', raising=False)
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    monkeypatch.delenv('RISK_SORU_SAGLAYICI', raising=False)
    assert asyncio.run(rs.uret('u4', {}))[1] == 'sabit'
    monkeypatch.setenv('ANTHROPIC_API_KEY', 'x')
    rs._sayac.clear()
    for _ in range(rs.GUNLUK_SINIR):
        rs._sayac['u5'].append(__import__('time').time())
    assert asyncio.run(rs.uret('u5', {}))[1] == 'sabit'                            # sınır aşıldı → istek atılmaz


def test_ozet_kisisel_veri_icermez():
    o = rs._ozet({'ilk_test': False, 'profil': 'dengeli', 'son_puan': 13, 'uygulanan': 3, 'reddedilen': 2})
    assert 'dengeli' in o and '13' in o and '@' not in o


@pytest.mark.db
def test_uc_nokta_ilk_testte_genel_sorular(istemci, ali, monkeypatch):  # noqa: F811
    monkeypatch.delenv('ANTHROPIC_API_KEY', raising=False)
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    d = istemci.get('/api/v1/risk/sorular', headers=ali).json()
    assert d['kaynak'] == 'sabit' and d['kisisel'] is False and len(d['sorular']) == 6
    assert istemci.get('/api/v1/risk/sorular').status_code == 401                 # giriş gerekir


@pytest.mark.db
def test_uc_nokta_sonraki_testte_kisisel(istemci, ali, monkeypatch):  # noqa: F811
    gonderilen = {}

    async def sahte_uret(kullanici, baglam, istemci=None):
        gonderilen.update(baglam)
        return rs.SABIT, 'ai'
    monkeypatch.setattr('app.api.risk.uret', sahte_uret)
    istemci.post('/api/v1/auth/risk-profili', json={'cevaplar': [2, 2, 3, 2, 2, 2]}, headers=ali)
    d = istemci.get('/api/v1/risk/sorular', headers=ali).json()
    assert d['kisisel'] is True and d['kaynak'] == 'ai'
    assert gonderilen['son_puan'] == 13 and gonderilen['test_sayisi'] == 1 and gonderilen['uygulanan'] == 0


def test_gemini_mesgulse_tekrar_dener_sonra_buyuk_modele_gecer(monkeypatch):
    monkeypatch.setenv('GEMINI_API_KEY', 'g')
    monkeypatch.delenv('ANTHROPIC_API_KEY', raising=False)
    monkeypatch.delenv('RISK_SORU_SAGLAYICI', raising=False)
    monkeypatch.delenv('RISK_SORU_MODELI', raising=False)
    gercek_uyku = asyncio.sleep
    monkeypatch.setattr(rs.asyncio, 'sleep', lambda *_: gercek_uyku(0))
    rs._sayac.clear()
    gelen = []

    def yanit(istek: httpx.Request) -> httpx.Response:
        gelen.append(istek.url.path)
        if 'flash-lite' in istek.url.path:
            return httpx.Response(503, json={'error': {'message': 'overloaded'}})
        metin = json.dumps({'sorular': [_soru(i) for i in range(6)]})
        return httpx.Response(200, json={'candidates': [{'content': {'parts': [{'text': metin}]}}]})
    sorular, kaynak = asyncio.run(rs.uret('g2', {'ilk_test': True}, httpx.AsyncClient(transport=httpx.MockTransport(yanit))))
    assert kaynak == 'ai' and len(sorular) == 6
    assert len(gelen) == 3 and 'flash-lite' not in gelen[-1]
