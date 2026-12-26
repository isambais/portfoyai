"""Risk testi soruları: yapay zekâ (Claude) ile kişiye göre üretilir, olmazsa sabit sorular kullanılır.

Puanlama SABİTTİR: her soruda 3 seçenek vardır, temkinliden cesura 1 / 2 / 3 puan. Toplam puan profili
aynı kuralla belirler (app.oneri.risk.profil_sec), böylece farklı sorularla çözülen testler karşılaştırılabilir.

- İlk test: genel sorular (vade, kayba tepki, beklenti, deneyim, birikimdeki pay, getiri aralığı).
- Sonraki testler: kullanıcının uygulamadaki davranışına göre (yalnız sayılar gönderilir; ad, e-posta,
  telefon, tutar GÖNDERİLMEZ).
- Anahtar yoksa, istek başarısızsa ya da yanıt kurallara uymuyorsa sabit 6 soru döner; test hiç bozulmaz.

Sağlayıcı (.env):
- GEMINI_API_KEY → Google Gemini (ücretsiz katmanı var; aistudio.google.com → Get API key). Varsayılan.
- ANTHROPIC_API_KEY → Claude (ücretli). Gemini anahtarı yoksa kullanılır.
- RISK_SORU_SAGLAYICI=gemini|claude ile seçim zorlanabilir; RISK_SORU_MODELI ile model değiştirilebilir.
Hiçbir anahtar yoksa sabit sorular kullanılır.
"""
from app.core.dil import dil_talimati
import asyncio
import json
import logging
import os
import random
import time
from collections import defaultdict

import httpx
from pydantic import BaseModel, Field, ValidationError, field_validator

log = logging.getLogger('risk_sorulari')
CLAUDE_API = 'https://api.anthropic.com/v1/messages'
GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'
VARSAYILAN_MODEL = {'gemini': 'gemini-flash-lite-latest', 'claude': 'claude-haiku-5-5'}
# Gemini ücretsiz katmanda model sık sık "meşgul" (503/429) dönebilir ya da geç kalabilir:
# önce hızlı hafif modeli iki kez dene, olmazsa büyük modele geç.
GEMINI_YEDEK = 'gemini-flash-latest'
GECICI_HATALAR = {429, 500, 502, 503, 504}
GUNLUK_SINIR = 10                      # kullanıcı başına günde en fazla bu kadar yapay zekâ üretimi
_sayac: dict[str, list[float]] = defaultdict(list)


class Secenek(BaseModel):
    metin: str = Field(min_length=2, max_length=40)
    puan: int = Field(ge=1, le=3)


class Soru(BaseModel):
    soru: str = Field(min_length=8, max_length=80)
    ipucu: str = Field(min_length=4, max_length=80)
    secenekler: list[Secenek] = Field(min_length=3, max_length=3)

    @field_validator('secenekler')
    @classmethod
    def puanlar_1_2_3(cls, v: list[Secenek]) -> list[Secenek]:
        if sorted(s.puan for s in v) != [1, 2, 3]:
            raise ValueError('her soruda 1, 2 ve 3 puanlık birer seçenek olmalı')
        return sorted(v, key=lambda s: s.puan)


class SoruSeti(BaseModel):
    sorular: list[Soru] = Field(min_length=6, max_length=6)


def _s(soru: str, ipucu: str, *secenekler: str) -> Soru:
    return Soru(soru=soru, ipucu=ipucu, secenekler=[Secenek(metin=m, puan=i + 1) for i, m in enumerate(secenekler)])


SABIT: list[Soru] = [
    _s('Bu paraya ne zaman ihtiyacın olacak?', 'Uzun bekleyebilirsen düşüşler daha az önemli.',
       '1 yıl içinde', '1–5 yıl içinde', '5 yıldan sonra'),
    _s("Paran bir ayda 1.000 TL'den 800 TL'ye düşse?", 'Doğru cevap yok, sana en yakını seç.',
       'Hemen satarım', 'Beklerim', 'Biraz daha eklerim'),
    _s('Senin için hangisi daha önemli?', 'Çok kazanç genelde çok iniş-çıkış demek.',
       'Param azalmasın', 'Biraz kazanayım', 'Çok kazanayım'),
    _s('Daha önce nereye para koydun?', 'Deneyim, düşüşte sakin kalmayı kolaylaştırır.',
       'Banka ya da altın', 'Fon ya da döviz', 'Hisse senedi'),
    _s('Bu para birikiminin ne kadarı?', 'Küçük bir kısmıysa daha çok risk alabilirsin.',
       'Neredeyse hepsi', 'Yarısı kadar', 'Küçük bir kısmı'),
    _s('100 TL koysan, 1 yıl sonra ne olsun?', 'Aralık büyüdükçe kazanç da kayıp da büyür.',
       '95–110 TL arası', '85–125 TL arası', '70–145 TL arası'),
]

SISTEM = """Sen PortföyAI adlı eğitim amaçlı bir yatırım SİMÜLATÖRÜNÜN risk profili testini hazırlıyorsun.
Görev: kullanıcının ne kadar risk almaya hazır olduğunu ölçen 6 kısa çoktan seçmeli soru yaz.

Yazım kuralları (çok önemli):
- Yatırımı hiç bilmeyen biri tek okumada anlasın. Günlük konuşma dili, "sen" diye hitap et.
- Soru: çok kısa, tek cümle, en fazla 50 karakter (6–8 kelime), soru işaretiyle bitsin.
  Somut olsun (TL tutarı, süre, durum). Virgülle uzatma, iki şeyi birden sorma.
- Teknik ya da yabancı kelime YOK: portföy, getiri, volatilite, likidite, enstrüman, vade, Sharpe, λ gibi
  kelimeler yerine "paran", "kazanç", "iniş-çıkış", "ne zaman lazım olacak" gibi sözler kullan.
- Seçenekler: 1–4 kelime, en fazla 25 karakter, açıkça farklı. Açıklama, parantez, olumsuz cümle ya da "hiçbiri" yok.
- İpucu: 5–8 kelimelik tek cümle, en fazla 55 karakter.
- Her soru tek bir şeyi ölçsün: paranın ne zaman lazım olacağı, kayba tepki, beklenti, deneyim,
  birikimdeki payı, kazanç-kayıp aralığı gibi. Aynı konuyu iki kez sorma.
- Her soruda TAM 3 seçenek: puan 1 = en temkinli, 2 = orta, 3 = en cesur.
- Yatırım tavsiyesi verme, belirli bir hisse/varlık önerme, kişisel veri (gelir, sağlık, aile) sorma.
- Kullanıcının davranış özetini sorulara yansıt ama suçlayıcı olma; özet boşsa genel sorular sor.

Örnek iyi soru: {"soru":"Paran 1.000 TL'den 800 TL'ye düşse?",
"ipucu":"Doğru cevap yok, sana en yakını seç.",
"secenekler":[{"metin":"Hemen satarım","puan":1},{"metin":"Beklerim","puan":2},{"metin":"Biraz daha eklerim","puan":3}]}
Kötü (uzun) soru örneği, BÖYLE YAZMA: "Yatırımlarının değeri kısa bir süre içinde beklenmedik şekilde düşerse nasıl bir yol izlersin?"

Yalnız şu JSON'u döndür, başka hiçbir şey yazma:
{"sorular":[{"soru":"...","ipucu":"...","secenekler":[{"metin":"...","puan":1},{"metin":"...","puan":2},{"metin":"...","puan":3}]}]}"""


def _ozet(b: dict) -> str:
    if b.get('ilk_test'):
        return 'Kullanıcı testi ilk kez çözüyor; uygulamayı yeni kullanmaya başladı. Genel sorular sor.'
    satir = [f"Şu anki profili: {b.get('profil', 'dengeli')} (son puan {b.get('son_puan', '?')} / 18)."]
    satir.append(f"Son 90 günde AI önerilerinden {b.get('uygulanan', 0)} tanesini uyguladı, "
                 f"{b.get('duzenlenen', 0)} tanesini düzenleyerek uyguladı, {b.get('reddedilen', 0)} tanesini reddetti.")
    if b.get('azaltan_duzenleme'):
        satir.append(f"Düzenlediği önerilerin {b['azaltan_duzenleme']} tanesinde hisse payını azalttı.")
    satir.append(f"Kendi başına {b.get('kendi_islem', 0)} al/sat işlemi yaptı. Daha önce {b.get('test_sayisi', 0)} kez test çözdü.")
    return ' '.join(satir) + ' Bu davranışın profiliyle uyumlu olup olmadığını anlamaya yarayacak sorular da sor.'


def _sinir_asildi(kullanici: str) -> bool:
    simdi = time.time()
    _sayac[kullanici] = [t for t in _sayac[kullanici] if simdi - t < 86400]
    if len(_sayac[kullanici]) >= GUNLUK_SINIR:
        return True
    _sayac[kullanici].append(simdi)
    return False


def _json_bul(metin: str) -> dict:
    bas, son = metin.find('{'), metin.rfind('}')
    if bas < 0 or son <= bas:
        raise ValueError('yanıtta JSON yok')
    return json.loads(metin[bas:son + 1])


def _saglayici() -> tuple[str, str] | None:
    """(sağlayıcı, anahtar) ya da None. Önce RISK_SORU_SAGLAYICI, yoksa Gemini, yoksa Claude."""
    anahtarlar = {'gemini': os.environ.get('GEMINI_API_KEY', '').strip(),
                  'claude': os.environ.get('ANTHROPIC_API_KEY', '').strip()}
    secim = os.environ.get('RISK_SORU_SAGLAYICI', '').strip().lower()
    if secim in anahtarlar:
        return (secim, anahtarlar[secim]) if anahtarlar[secim] else None
    for ad in ('gemini', 'claude'):
        if anahtarlar[ad]:
            return ad, anahtarlar[ad]
    return None


async def _iste(istemci: httpx.AsyncClient, saglayici: str, anahtar: str, mesaj: str,
                sistem: str | None = None, sicaklik: float = 0.9) -> str:
    """Seçilen sağlayıcıya sorar, modelin yazdığı metni döner. sistem/sicaklik: başka işler (öneri açıklaması) için."""
    sistem = sistem or SISTEM
    model = os.environ.get('RISK_SORU_MODELI', '').strip() or VARSAYILAN_MODEL[saglayici]
    if saglayici == 'gemini':
        govde = {
            'systemInstruction': {'parts': [{'text': sistem}]},
            'contents': [{'role': 'user', 'parts': [{'text': mesaj}]}],
            'generationConfig': {'temperature': sicaklik, 'maxOutputTokens': 2000, 'responseMimeType': 'application/json'},
        }
        denemeler = [model, model] + ([GEMINI_YEDEK] if model != GEMINI_YEDEK else [])
        son_hata: Exception | None = None
        for sira, m in enumerate(denemeler):
            if sira:
                await asyncio.sleep(0.8)
            try:
                r = await istemci.post(GEMINI_API.format(model=m), headers={'x-goog-api-key': anahtar},
                                       json=govde, timeout=8)
            except httpx.TimeoutException as e:
                son_hata = e
                log.info('gemini zaman aşımı (%s), tekrar deneniyor', m)
                continue
            if r.status_code in GECICI_HATALAR:
                son_hata = httpx.HTTPStatusError(f'{r.status_code}', request=r.request, response=r)
                log.info('gemini meşgul (%s, %s), tekrar deneniyor', m, r.status_code)
                continue
            r.raise_for_status()
            parcalar = r.json()['candidates'][0]['content']['parts']
            return ''.join(p.get('text', '') for p in parcalar)
        raise son_hata or httpx.HTTPError('gemini yanıt vermedi')
    r = await istemci.post(CLAUDE_API, headers={'x-api-key': anahtar, 'anthropic-version': '2023-06-01'}, json={
        'model': model, 'max_tokens': 1500, 'temperature': sicaklik, 'system': sistem,
        'messages': [{'role': 'user', 'content': mesaj}],
    })
    r.raise_for_status()
    return ''.join(p.get('text', '') for p in r.json().get('content', []) if p.get('type') == 'text')


async def uret(kullanici: str, baglam: dict, istemci: httpx.AsyncClient | None = None) -> tuple[list[Soru], str]:
    """(sorular, kaynak) döner. kaynak: 'ai' ya da 'sabit'. Seçenekler puan sırasıyla (1→3) döner."""
    secilen = _saglayici()
    if not secilen or _sinir_asildi(kullanici):
        return SABIT, 'sabit'
    mesaj = f'Davranış özeti: {_ozet(baglam)}\nTohum: {random.randint(1, 10**6)}'   # tohum: her seferinde farklı
    kendi = istemci is None
    istemci = istemci or httpx.AsyncClient(timeout=20)
    try:
        metin = await _iste(istemci, *secilen, mesaj, sistem=SISTEM + dil_talimati())
        return SoruSeti.model_validate(_json_bul(metin)).sorular, 'ai'
    except (httpx.HTTPError, ValueError, ValidationError, KeyError, IndexError, TypeError) as e:
        log.warning('risk soruları üretilemedi (%s), sabit sorular kullanılıyor: %s', secilen[0], type(e).__name__)
        return SABIT, 'sabit'
    finally:
        if kendi:
            await istemci.aclose()
