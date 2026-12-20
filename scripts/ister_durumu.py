"""İster durum tablosu (İP7): docs/requirements/*.md içindeki her FR/NFR için kodda kanıt arar.

Çalıştırma (proje kökünde):  python scripts/ister_durumu.py   →  docs/requirements/ister_durumu.md
Kural: backend/, src/, notebooks/ veya tests/ içinde ID geçiyorsa "uygulandı"; yalnız mobile/ içinde geçiyorsa
"arayüzde"; hiç geçmiyorsa "başlanmadı". ELLE ayarlananlar (ERTELENEN, KISMI) tablodan önce uygulanır.
Bu bir başlangıç tablosudur; İP9'da her ister kabul kriteriyle test edilip son durumu verilecek.
"""
import re
from collections import defaultdict
from pathlib import Path

KOK = Path(__file__).resolve().parents[1]
DOSYA = {'FR': KOK / 'docs/requirements/fonksiyonel_isterler.md', 'NFR': KOK / 'docs/requirements/fonksiyonel_olmayan_isterler.md'}
TARANAN = {'backend': ['backend/app', 'backend/tests'], 'model': ['src', 'notebooks', 'tests'], 'mobil': ['mobile/src']}
UZANTI = {'.py', '.ts', '.tsx', '.ipynb', '.sql'}

ERTELENEN = {  # gerekçesiyle ertelenen / kapsam dışı
    'FR-107': 'Haber modülü ek deneye çekildi (İP5–6 raporu §8)',
    'FR-108': 'Haber girdisi nötr kabul ediliyor (haber modülü ertelendi)',
}
ELLE = {  # kodda ID etiketi olmayan ama uygulanmış isterler (kanıtıyla)
    'NFR-005': ('✅ uygulandı', 'Günlük zincirde her adım ayrı try/except; biri hata verirse kalanı çalışır (`guncelle.py`)'),
    'NFR-014': ('✅ uygulandı', 'Tüm sorgular ORM ya da parametreli `text()`; dize birleştirmeli SQL yok'),
    'NFR-015': ('✅ uygulandı', 'Gizli bilgiler yalnız `.env` (gitignore); EVDS anahtarı ekrana basılmaz'),
    'NFR-031': ('✅ uygulandı', 'Değerlendirme USD/reel TL Sharpe, Sortino, maks. düşüş ile (`motor.py`, defter 15)'),
    'NFR-035': ('🟡 kısmen', 'Zaman sıralı tek bölme (eğitim/doğrulama/test); kayan pencereli walk-forward yapılmadı'),
    'NFR-036': ('✅ uygulandı', 'Geçemeyen hedefler ve başarısız deneyler raporlandı (İP3, İP5–6 raporları)'),
    'NFR-037': ('🟡 kısmen', 'Backend pytest (95 test), her uç nokta en az bir testte; kapsam ölçümü İP9'),
    'NFR-038': ('✅ uygulandı', 'Getiri, Sharpe, Sortino, VaR, maliyet elle hesaplanan beklenen değerlerle test (`test_performans.py`, `test_emir.py`)'),
    'NFR-039': ('✅ uygulandı', 'Bozuk veri testleri: negatif/sıfır fiyat, boşluk, sıçrama (`test_fiyat_donustur.py`, `test_surpriz.py`)'),
    'NFR-044': ('✅ uygulandı', 'GitHub Actions: kod testleri, backend testleri (gerçek PostgreSQL), ruff ve TypeScript tür denetimi'),
    'NFR-050': ('🟡 kısmen', 'Python: ruff (backend/ruff.toml) CI\'da; mobilde TypeScript tür denetimi, ESLint/Prettier henüz yok'),
    'NFR-045': ('✅ uygulandı', 'Her deney 5 sabit seed; kayıtlı modellerle sonuçlar birebir yeniden üretildi (defter 15 kuru çalıştırma)'),
    'NFR-049': ('✅ uygulandı', 'FastAPI Swagger (`/docs`), her uç noktada `summary`'),
}
KISMI = {
    'FR-068': 'Maks-Sharpe ajan kullanmıyor; ajan katkıları yerine varlık getiri/oynaklık/risk katkısı gösteriliyor',
    'FR-096': 'Uygulama içi bildirim merkezi + Expo push altyapısı; push yalnız dev build ile (Expo Go desteklemiyor)',
    'NFR-032': 'Yayın kapısı uygulandı: varsayılan Maks-Sharpe, RL deneysel',
}


def isterler(tur):
    for satir in DOSYA[tur].read_text(encoding='utf-8').splitlines():
        m = re.match(rf'^\| ({tur}-\d{{3}}) \| (.+?) \| (.+?) \| (.+?) \|', satir)
        if m:
            yield m.group(1), m.group(2), m.group(4).strip()


def kanit():
    yer = defaultdict(set)
    for alan, klasorler in TARANAN.items():
        for k in klasorler:
            for f in (KOK / k).rglob('*'):
                if f.suffix in UZANTI and 'node_modules' not in f.parts and f.is_file():
                    for i in set(re.findall(r'\bN?FR-\d{3}\b', f.read_text(encoding='utf-8', errors='ignore'))):
                        yer[i].add((alan, str(f.relative_to(KOK)).replace('\\', '/')))
    return yer


def main():
    yer = kanit()
    satirlar, sayac = [], defaultdict(lambda: defaultdict(int))
    for tur in ['FR', 'NFR']:
        satirlar += [f'\n## {"Fonksiyonel" if tur == "FR" else "Fonksiyonel olmayan"} isterler\n',
                     '| ID | İster | Öncelik | Durum | Kanıt / not |', '|---|---|---|---|---|']
        for i, metin, onc in isterler(tur):
            alanlar = {a for a, _ in yer.get(i, ())}
            if i in ELLE:
                durum, not_ = ELLE[i]
            elif i in ERTELENEN:
                durum, not_ = '⏸ ertelendi', ERTELENEN[i]
            elif i in KISMI:
                durum, not_ = '🟡 kısmen', KISMI[i]
            elif alanlar & {'backend', 'model'}:
                durum = '✅ uygulandı'
                dosyalar = sorted(f for a, f in yer[i] if a != 'mobil')
                not_ = ', '.join(f'`{Path(f).name}`' for f in dosyalar[:3]) + (f' +{len(dosyalar) - 3}' if len(dosyalar) > 3 else '')
            elif 'mobil' in alanlar:
                durum, not_ = '🟨 arayüzde', 'Ekran var; backend bağlantısı yok ya da örnek veri'
            else:
                durum, not_ = '⚪ başlanmadı', ''
            sayac[tur][durum] += 1
            kisa = metin if len(metin) <= 110 else metin[:107].rstrip() + '…'
            satirlar.append(f'| {i} | {kisa} | {onc} | {durum} | {not_} |')
    ozet = ['| Tür | ' + ' | '.join(d for d in ['✅ uygulandı', '🟡 kısmen', '🟨 arayüzde', '⏸ ertelendi', '⚪ başlanmadı']) + ' | Toplam |',
            '|---|---|---|---|---|---|---|']
    for tur in ['FR', 'NFR']:
        d = sayac[tur]
        ozet.append(f'| {tur} | ' + ' | '.join(str(d[k]) for k in ['✅ uygulandı', '🟡 kısmen', '🟨 arayüzde', '⏸ ertelendi', '⚪ başlanmadı'])
                    + f' | {sum(d.values())} |')
    baslik = ['# İster Durum Tablosu', '',
              '> **Proje:** PortföyAI · **İP7** · Bu tablo `scripts/ister_durumu.py` ile üretilir: her ister ID\'si kodda aranır '
              '(backend, model kodu, defterler, testler, mobil). Gerekçeli ertelemeler ve kısmi durumlar betikte elle yazılıdır. '
              'Son durum İP9\'da kabul kriterleri test edilerek verilecek.', '',
              '**Durumlar:** ✅ backend/model kodunda uygulandı · 🟡 kısmen · 🟨 yalnız arayüzde (örnek veri) · ⏸ gerekçesiyle ertelendi · '
              '⚪ başlanmadı', '', '## Özet', ''] + ozet
    (KOK / 'docs/requirements/ister_durumu.md').write_text('\n'.join(baslik + satirlar) + '\n', encoding='utf-8')
    print('\n'.join(ozet))


if __name__ == '__main__':
    main()
