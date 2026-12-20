"""EVDS'te seri kodu arar: 2025=100 bazlı yeni TÜFE serisinin kodunu bulmak için (bir kerelik yardımcı).

Çalıştırma (backend/ klasöründe):  python -m app.makro.seri_bul
Anahtar .env'den okunur, yazdırılmaz. Yalnız EVDS'in kategori/veri grubu/seri listeleri okunur.
"""
import sys

import requests

from app.makro.guncelle import BASE, _anahtar

ADAY_GRUPLAR = ['bie_tukfiy4', 'bie_tukfiy5', 'bie_tukfiy6', 'bie_tufe2025', 'bie_tukfiy2025']


def _al(yol: str):
    r = requests.get(BASE + yol, headers={'key': _anahtar()}, timeout=60)
    r.raise_for_status()
    try:
        return r.json()
    except ValueError:
        raise RuntimeError(f'JSON değil: {r.text[:120]!r}') from None


def _liste(j):
    """Yanıt bazen liste, bazen {'items': [...]} biçiminde olabilir."""
    if isinstance(j, list):
        return j
    if isinstance(j, dict):
        for k in ('items', 'data', 'result'):
            if isinstance(j.get(k), list):
                return j[k]
    return []


def seriler(kod: str):
    try:
        s = _liste(_al(f'serieList/type=json&code={kod}'))
    except Exception as e:
        print(f'   {kod}: alınamadı ({type(e).__name__}: {str(e)[:100]})')
        return
    if not s:
        print(f'   {kod}: boş')
        return
    print(f'\n▶ VERİ GRUBU {kod} · {len(s)} seri · alanlar: {list(s[0].keys())[:8]}')
    for x in s[:8]:
        print('   ', {k: x[k] for k in list(x)[:5]})


def main(kelimeler: list[str]):
    print('1) Bilinen / olası TÜFE veri grupları:')
    for g in ADAY_GRUPLAR:
        seriler(g)

    print('\n2) Kategoriler içinde arama:', kelimeler)
    kat = _liste(_al('categories/type=json'))
    print(f'   {len(kat)} kategori · örnek alanlar: {list(kat[0].keys()) if kat else "-"}')
    hata = gruplu = 0
    for k in kat:
        kid = k.get('CATEGORY_ID')
        baslik = ' '.join(str(v) for v in k.values())
        if not any(w.lower() in baslik.lower() for w in ['fiyat', 'price', 'enflasyon']):
            continue
        try:
            gr = _liste(_al(f'datagroups/mode=2&code={kid}&type=json'))
        except Exception as e:
            hata += 1
            if hata <= 2:
                print(f'   kategori {kid} veri grupları alınamadı: {type(e).__name__}: {str(e)[:100]}')
            continue
        gruplu += 1
        for g in gr:
            ad = ' '.join(str(v) for v in g.values())
            if all(w.lower() in ad.lower() for w in kelimeler):
                print(f'   ✓ kategori {kid}: {g}')
    print(f'   fiyat kategorisi tarandı: {gruplu}, hata: {hata}')


if __name__ == '__main__':
    main(sys.argv[1:] or ['2025'])
