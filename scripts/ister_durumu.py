"""İster durum tablosu: docs/requirements/*.md içindeki her FR/NFR için kodda iz arar.

Çalıştırma (proje kökünde):  python scripts/ister_durumu.py   →  docs/requirements/ister_durumu.md
Kural: backend/, src/, notebooks/ veya tests/ içinde ID geçiyorsa "uygulandı"; yalnız mobile/ içinde geçiyorsa
"arayüzde"; hiç geçmiyorsa "başlanmadı". ELLE ayarlananlar (ERTELENEN, KISMI) tablodan önce uygulanır.
Otomatik eşleşmeler uygulama izidir. Kabul durumu, ilgili kriter ve test sonucuyla doğrulanır.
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
    'NFR-014': ('🟡 kısmen', 'Parametreli SQL ve [pasif ZAP raporu](../raporlar/zap_pasif.md) mevcut. Kimlik doğrulamalı tarama açık.'),
    'NFR-015': ('✅ uygulandı', 'Gizli bilgiler yalnız `.env` (gitignore); EVDS anahtarı ekrana basılmaz'),
    'NFR-031': ('✅ uygulandı', 'Değerlendirme USD/reel TL Sharpe, Sortino, maks. düşüş ile (`motor.py`, defter 15)'),
    'NFR-035': ('🟡 kısmen', 'Zaman sıralı tek bölme (eğitim/doğrulama/test); kayan pencereli walk-forward yapılmadı'),
    'NFR-036': ('✅ uygulandı', 'Geçemeyen hedefler ve başarısız deneyler raporlandı (İP3, İP5–6 raporları)'),
    'NFR-037': ('🟡 kısmen', 'Backend pytest paketi mevcut. Kabul kriterindeki kapsam ölçümü ayrıca doğrulanmalı.'),
    'NFR-038': ('✅ uygulandı', 'Getiri, Sharpe, Sortino, VaR, maliyet elle hesaplanan beklenen değerlerle test (`test_performans.py`, `test_emir.py`)'),
    'NFR-039': ('✅ uygulandı', 'Bozuk veri testleri: negatif/sıfır fiyat, boşluk, sıçrama (`test_fiyat_donustur.py`, `test_surpriz.py`)'),
    'NFR-042': ('✅ uygulandı', '[Locust raporu](../raporlar/yuk_testi.md): 10, 50, 100 ve 200 kullanıcıda p50, p95, p99 ve hata oranı'),
    'NFR-044': ('🟡 kısmen', 'Actions iş akışı mevcut. Başarılı uzak koşu ve PR birleştirme koruması doğrulanmalı.'),
    'NFR-050': ('🟡 kısmen', 'Python: ruff (backend/ruff.toml) CI\'da; mobilde TypeScript tür denetimi, ESLint/Prettier henüz yok'),
    'NFR-045': ('✅ uygulandı', 'Her deney 5 sabit seed; kayıtlı modellerle sonuçlar birebir yeniden üretildi (defter 15 kuru çalıştırma)'),
    'NFR-041': ('🟡 kısmen', '31 Jest birim ve bileşen testi yerelde geçti. Mobil uçtan uca akış testleri açık.'),
    'NFR-049': ('✅ uygulandı', 'FastAPI Swagger (`/docs`), her uç noktada `summary`'),
}
KISMI = {
    'FR-003': 'SMTP üzerinden e-posta gönderimi uygulanmış ve taklit sunucuyla test edilmiş. Gerçek sağlayıcıyla canlı doğrulama açık.',
    'FR-007': 'TLS üzerinden SMTP desteği mevcut. Canlı SMTP yapılandırması ve SMS sağlayıcısı açık.',
    'FR-011': 'Şifre sıfırlama ve SMTP desteği mevcut. Canlı SMTP yapılandırması ve SMS sağlayıcısı açık.',
    'FR-015': 'Altı yanıt mobilde tamamlanıyor. API puanı ve profili hesaplayıp veritabanına kaydediyor. Cihaz kabul testi açık.',
    'FR-017': 'İlk öneri Dengeli profille hesaplanıyor ve öneri ekranında risk testi bağlantısı çıkıyor. Cihaz kabul testi açık.',
    'FR-053': 'Her işlem günü için ağırlık önerisi üretiliyor. FR-053 ağırlık limitleri backend testinde doğrulanıyor. Cihaz kabul testi açık.',
    'FR-068': 'Maks-Sharpe ajan kullanmıyor; ajan katkıları yerine varlık getiri/oynaklık/risk katkısı gösteriliyor',
    'FR-096': 'Uygulama içi bildirim merkezi + Expo push altyapısı; push yalnız dev build ile (Expo Go desteklemiyor)',
    'NFR-032': 'RL deneysel. Varsayılan günlük risk profilli Markowitz sürümünün ayrı backtest ve yayın eşiği değerlendirmesi açık.',
    'NFR-043': 'IDOR ve istek sınırı testleri ile [pasif ZAP raporu](../raporlar/zap_pasif.md) mevcut. Kimlik doğrulamalı tarama açık.',
    'NFR-048': 'Docker Compose API, PostgreSQL ve zamanlayıcıyı tanımlıyor. Temiz ortamda tüm servislerin kabul testi açık.',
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
              '> Bu tablo `scripts/ister_durumu.py` ile üretilir. Kod, defter ve testlerdeki ister ID eşleşmeleri uygulama izi gösterir. '
              'Kabul durumu için her maddenin kriteri ve test sonucu ayrıca doğrulanır. '
              'Bilinen açıklar ve doğrulanmış raporlar betikte kayıtlıdır.', '',
              '**Durumlar:** ✅ backend/model kodunda uygulandı · 🟡 kısmen · 🟨 yalnız arayüzde (örnek veri) · ⏸ gerekçesiyle ertelendi · '
              '⚪ başlanmadı', '', '## Özet', ''] + ozet
    (KOK / 'docs/requirements/ister_durumu.md').write_text('\n'.join(baslik + satirlar) + '\n', encoding='utf-8')
    print('\n'.join(ozet))


if __name__ == '__main__':
    main()
