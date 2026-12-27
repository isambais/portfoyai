"""Çok dil (tr · en · ar): isteğin dili ve backend mesajlarının çevirisi.

Telefon seçili dili `Accept-Language` başlığıyla yollar; middleware bunu DIL'e yazar.
Kaynak metin Türkçedir ve anahtar olarak kullanılır: ceviri('Şifren hatalı.') → seçili dildeki karşılığı.
Sözlükte olmayan metin Türkçe kalır (eksik çeviri uygulamayı bozmaz).

İki yol:
  · ceviri(metin): tam eşleşme (kodda açıkça çağrılır).
  · metin_cevir(metin): yanıt çevirisi — önce tam eşleşme, sonra şablon ('{a} emrin gerçekleşmedi' gibi; yer
    tutucular da çevrilir), olmazsa cümle cümle. main.py'deki JSON yanıt katmanı ve hata işleyicisi bunu kullanır.
"""
import re
from contextvars import ContextVar
from functools import lru_cache

from app.core.ceviriler import SOZLUK

DILLER = ('tr', 'en', 'ar')
DIL: ContextVar[str] = ContextVar('dil', default='tr')
_YER = re.compile(r'\{([a-p])\}')


def dil_sec(baslik: str | None) -> str:
    """'ar-SA,ar;q=0.9,en;q=0.8' → 'ar'. Bilinmeyen ya da boşsa Türkçe."""
    for parca in (baslik or '').split(','):
        kod = parca.split(';')[0].strip().lower()[:2]
        if kod in DILLER:
            return kod
    return 'tr'


def ceviri(metin: str, **p) -> str:
    """Türkçe kaynak metni seçili dile çevirir; {ad} yer tutucuları doldurulur."""
    d = DIL.get()
    hedef = SOZLUK.get(d, {}).get(metin, metin) if d != 'tr' else metin
    return hedef.format(**p) if p else hedef


@lru_cache(maxsize=4)
def _sablonlar(d: str) -> list[tuple[re.Pattern, str, list[str]]]:
    """Yer tutuculu anahtarlar → (düzenli ifade, hedef, yer tutucu sırası); uzun olan önce denenir."""
    out = []
    for kaynak, hedef in SOZLUK.get(d, {}).items():
        adlar = _YER.findall(kaynak)
        if not adlar:
            continue
        desen = ''.join('(.+?)' if i % 2 else re.escape(x) for i, x in enumerate(_YER.split(kaynak)))
        out.append((re.compile('^' + desen + '$', re.S), hedef, adlar))
    out.sort(key=lambda x: -len(x[0].pattern))
    return out


_CUMLE = re.compile(r'(?<=[.!?;])\s+')


def metin_cevir(metin: str, derin: int = 0) -> str:
    d = DIL.get()
    if d == 'tr' or not metin or derin > 2:
        return metin
    sozluk = SOZLUK.get(d, {})
    if metin in sozluk:
        return sozluk[metin]
    s = metin.strip()
    if s != metin and s in sozluk:
        return metin.replace(s, sozluk[s])
    if not re.search(r'[A-Za-zÇĞİÖŞÜçğıöşü]', metin):
        return metin
    for desen, hedef, adlar in _sablonlar(d):
        m = desen.match(metin)
        if m:
            degerler = {a: metin_cevir(m.group(i + 1), derin + 1) for i, a in enumerate(adlar)}
            return _YER.sub(lambda x, d=degerler: d.get(x.group(1), x.group(0)), hedef)
    parcalar = _CUMLE.split(metin)
    if len(parcalar) > 1:
        return ' '.join(metin_cevir(p, derin + 1) for p in parcalar)
    return metin


def veri_cevir(v):
    """JSON yanıtındaki bütün metinleri çevirir (anahtarlar değişmez)."""
    if isinstance(v, str):
        return metin_cevir(v)
    if isinstance(v, list):
        return [veri_cevir(x) for x in v]
    if isinstance(v, dict):
        return {k: veri_cevir(x) for k, x in v.items()}
    return v


def detay_cevir(detay):
    """HTTPException detail: düz metin, {'mesaj', 'eksik': [...]} sözlüğü ya da liste olabilir."""
    if DIL.get() == 'tr':
        return detay
    return veri_cevir(detay)


def dil_talimati() -> str:
    """Dil modeli istemlerine eklenir: kullanıcıya görünen metinler seçili dilde yazılsın."""
    return {'en': '\nIMPORTANT: write every user-facing text in clear, simple English (JSON keys stay as given).',
            'ar': '\nمهم: اكتب كل نص يراه المستخدم بالعربية الفصحى البسيطة الواضحة (تبقى مفاتيح JSON كما هي).'}.get(DIL.get(), '')
