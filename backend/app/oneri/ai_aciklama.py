"""Öneri açıklaması: o günün gerçek rakamlarıyla, dil modeli (Gemini / Claude) sade Türkçe yazar.

Dağılımı yine model (klasik ya da yapay zekâ) hesaplar; dil modeli YALNIZ açıklamayı yazar ve sadece kendisine
verilen sayıları kullanır. Anahtar yoksa, istek başarısızsa ya da yanıt kurallara uymuyorsa None döner ve
şablon açıklama kullanılır (öneri hiç bozulmaz). Ad, e-posta, telefon, TL tutarı gönderilmez: yalnız yüzdeler.

Sağlayıcı ve anahtar risk sorularıyla aynıdır (.env: GEMINI_API_KEY ya da ANTHROPIC_API_KEY).
"""
import asyncio
import logging

import httpx
from pydantic import BaseModel, Field, ValidationError

from app.core.dil import dil_talimati
from app.oneri.risk_sorulari import _iste, _json_bul, _saglayici

log = logging.getLogger('ai_aciklama')
SURE = 12                       # saniye: öneri ekranı bundan uzun beklemez
UYARI = ' Geçmiş sonuçlar geleceği garanti etmez; yatırım tavsiyesi değildir.'
YASAK = ('garanti', 'kesin kazan', 'kesinlikle', 'mutlaka al', 'hemen al', 'hemen sat')

SISTEM = """Sen bir yatırım simülasyonu uygulamasında, modelin hazırladığı portföy önerisini kullanıcıya açıklayan
asistansın. Kullanıcı finans bilmiyor. Kurallar:
- Türkçe, sade, kısa cümleler. Teknik terim kullanma (Sharpe, kovaryans, volatilite yok; "dalgalanma", "risk" de).
- YALNIZ verilen sayıları kullan; yeni rakam, haber, tahmin uydurma. Yüzdeleri yuvarlayarak yaz (%12 gibi).
- Ne değiştiğini (en büyük 1-2 değişiklik) ve nedenini (geçmiş getiri, dalgalanma, riske katkı, birlikte hareket) anlat.
- Kazanç vaadi verme, "garanti", "kesin" deme; emir verir gibi konuşma ("al", "sat" yerine "payı artıyor/azalıyor").
- Değişiklik çok küçükse bunu söyle: "dağılımın zaten önerilene yakın".
Yanıtı yalnız şu JSON olarak ver:
{"ozet": "tek cümle, en fazla 110 karakter: ne değişiyor ve neden",
 "aciklama": "3-4 cümle, en fazla 420 karakter"}"""


class Metin(BaseModel):
    ozet: str = Field(min_length=15, max_length=140)
    aciklama: str = Field(min_length=60, max_length=600)


def _p(x: float | None) -> str:
    return '?' if x is None else f'%{x * 100:.0f}'


def mesaj(o: dict) -> str:
    """o: Oneri.model_dump() — yalnız yüzdeler ve sembol/ad kullanılır."""
    satir = [f"Model: {o['model']['ad']}. Risk profili: {o.get('profil') or 'dengeli'}."]
    satir.append('Dağılım (önceki → önerilen): ' + '; '.join(
        f"{w['ad'] or w['varlik']} ({w['varlik']}) %{w['onceki']:.0f} → %{w['oneri']:.0f}" for w in o['agirliklar'])
        + f"; Nakit %{o['nakit_onceki']:.0f} → %{o['nakit_oneri']:.0f}.")
    ayr = o.get('ayrinti') or {}
    if ayr.get('varliklar'):
        satir.append('Son 1 yıl (yıllık): ' + '; '.join(
            f"{v['varlik']} getiri {_p(v.get('getiri'))}, dalgalanma {_p(v.get('oynaklik'))}, riskin {_p(v.get('risk_katkisi'))} kadarını taşıyor"
            for v in ayr['varliklar']) + '.')
    if ayr.get('portfoy'):
        satir.append(f"Önerilen dağılımın geçmiş yıllık getirisi {_p(ayr['portfoy'].get('getiri'))}, "
                     f"dalgalanması {_p(ayr['portfoy'].get('oynaklik'))}.")
    if ayr.get('korelasyon'):
        satir.append('Birlikte hareket (1 = hep birlikte, 0 = ilgisiz, eksi = ters): ' + '; '.join(
            f"{c['a']}-{c['b']} {c['r']:.2f}" for c in ayr['korelasyon'][:4]) + '.')
    if o.get('kucuk_degisiklik'):
        satir.append('Not: değişiklik küçük, kullanıcının dağılımı önerilene zaten yakın.')
    return '\n'.join(satir)


def _temiz(m: Metin) -> Metin | None:
    birlesik = (m.ozet + ' ' + m.aciklama).lower()
    if any(y in birlesik for y in YASAK):
        return None
    return Metin(ozet=m.ozet.strip(), aciklama=m.aciklama.strip().rstrip('.') + '.' + UYARI)


async def yaz(o: dict, istemci: httpx.AsyncClient | None = None) -> Metin | None:
    secilen = _saglayici()
    if not secilen:
        return None
    kendi = istemci is None
    istemci = istemci or httpx.AsyncClient(timeout=10)
    try:
        metin = await asyncio.wait_for(_iste(istemci, *secilen, mesaj(o), sistem=SISTEM + dil_talimati(), sicaklik=0.4), SURE)
        return _temiz(Metin.model_validate(_json_bul(metin)))
    except (TimeoutError, asyncio.TimeoutError, httpx.HTTPError, ValueError, ValidationError, KeyError, IndexError, TypeError) as e:
        log.warning('öneri açıklaması yazılamadı (%s): %s', secilen[0], type(e).__name__)
        return None
    finally:
        if kendi:
            await istemci.aclose()
