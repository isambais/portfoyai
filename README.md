# PortföyAI

Self-supervised Transformer-KAN deep reinforcement learning agent for multi-asset portfolio management in Turkish markets.

Türkiye piyasaları için tasarlanmış bir portföy yönetim sistemi: fiyat geçmişinden etiketsiz öğrenen bir Transformer kodlayıcı, haber duygusu ve makro verilerle birleşerek KAN tabanlı bir pekiştirmeli öğrenme ajanına portföy kararı verdirir. Sonuçlar enflasyondan arındırılmış TL ve USD bazında, klasik yöntemlerle karşılaştırılır. Kullanıcıya mobil uygulama (Expo / React Native) üzerinden, gerçek para kullanılmadan sanal portföyle sunulur.

*Yapay Zeka ve Veri Mühendisliği Tasarımı dersi projesi · Alesam Baath · Fırat Üniversitesi*

## Durum

| İP | Hafta | Tanım | Durum |
|---|---|---|---|
| İP1 | 1 | Use case, mimari, akış ve AI pipeline diyagramları, isterler | ✅ |
| İP2 | 2 | Prototip (Expo, 35 ekran), ER diyagramı, veritabanı şeması, teknoloji yığını | ✅ |
| İP3 | 3 | Veri hattı, EDA, test ayrımı, temel modeller | ✅ [rapor](docs/raporlar/ip3_raporu.md) |
| İP4 | 4 | Backend (PostgreSQL, JWT, Swagger), CI, öz-denetimli ön-eğitim | ✅ |
| İP5 | 5 | Arayüz ve CRUD, piyasa simülasyonu, Transformer-KAN ile PPO/SAC/TD3 | ✅ [rapor](docs/raporlar/ip5_6_raporu.md) |
| İP6 | 6 | Maks-Sharpe öneri akışı, makro modülü, test değerlendirmesi, ablation ve hata analizi | ✅ Deneyler raporlandı. Haber modülü ek deneye ertelendi. [Rapor](docs/raporlar/ip5_6_raporu.md) |
| İP7 | 7 | MVP ve açıklanabilirlik | 🟡 Sanal portföy, günlük öneri, risk testi ve öneri onayı mevcut. Beş modelden hesaplanan güven seviyesi ve model açıklama görselleri açık. |
| İP8 | 8 | Dağıtım ve izleme | 🟡 Docker Compose, günlük zamanlayıcı ve TLS üzerinden SMTP desteği mevcut. Canlı SMTP yapılandırması ve SMS sağlayıcısı açık. |
| İP9 | 9 | Test, performans ve güvenlik | 🟡 Yük testi, Python testleri, mobil Jest ve TypeScript kontrolleri hazır. [Pasif ZAP taraması](docs/raporlar/zap_pasif.md) yapıldı. GitHub Actions doğrulaması, mobil uçtan uca test ve kimlik doğrulamalı tarama açık. |
| İP10 | 10 | Teslim | 🟡 Demo ve deney raporları mevcut. Canlı dağıtım ve kalan kabul kriterleri açık. |

Demo, sanal portföyler için **günlük risk profilli Markowitz önerileri** üretir. Risk katsayısı yükseldikçe dağılım, Maks-Sharpe referansından minimum varyans dağılımına yaklaşır. 2023–2025 sonuçları önceki deney sürümlerine aittir ve iki bilimsel başarı hedefi karşılanmadı. Günlük risk profilli stratejinin ayrı backtest'i bekliyor. **SAC-TKAN** deneysel modeldir. [İster durum tablosu](docs/requirements/ister_durumu.md)

Canlı doğrulama e-postası için `ORTAM=canli` ile birlikte [örnek ortamdaki](.env.example) `SMTP_*` alanlarını doldurun. Varsayılan bağlantı 587 üzerinden STARTTLS kullanır. SMTP sağlayıcısı 465 üzerinden örtük TLS kullanıyorsa `SMTP_IMPLICIT_TLS=true` ve `SMTP_PORT=465` ayarlanır.

## Nicel hedefler

| # | Hedef | Not |
|---|---|---|
| 1 | 2023–2025 test döneminde **USD bazında Sharpe oranı 1/N'den yüksek** ve USD bazında maksimum düşüş XU100'den en az %25 daha düşük (5 seed ortalaması) | **Test: ❌** SAC-TKAN USD Sharpe −0,130 (1/N 0,174), düşüş −27,4% (sınır −24,0%). 3. haftada revize edildi; öneri formundaki “reel TL Sharpe ≥ 1,0” eşiğini yüksek enflasyonda en basit stratejiler bile aşıyor ([İP3 raporu §9](docs/raporlar/ip3_raporu.md#9-nicel-hedeflerin-gözden-geçirilmesi)) |
| 2 | Ön-eğitimli Transformer-KAN ajanının ön-eğitimsiz temel ajana göre Sharpe oranında en az %15 iyileşme (bootstrap, p < 0,05) | **Test: ❌** +%54, p = 0,089 |
| 3 | ONNX modeliyle CPU'da öneri p95 < 50 ms; 100 eşzamanlı kullanıcıda API p95 < 300 ms | **✅** ONNX SAC-TKAN p95 0,85 ms ([defter 18](notebooks/18_onnx_sure.ipynb)) · API 100 kullanıcı p95 41 ms, 200 kullanıcı 74 ms, hatasız ([yük testi](docs/raporlar/yuk_testi.md)) |

## Klasör yapısı

```
config/      Kaynak tablolar ve sonuç özetleri (BIST 30 değişiklikleri, test mührü, metrikler)
data/        İndirilen ve üretilen veriler — repoya girmez, defterlerle yeniden üretilir
backend/     FastAPI, PostgreSQL erişimi, zamanlayıcı ve API testleri
docs/        Öneri formu, isterler, diyagramlar, veritabanı, veri hattı, raporlar, mockup'lar
mobile/      Expo / React Native uygulaması
notebooks/   Veri hattı ve deney defterleri (01 → 18; 15 test okumasıdır, yeniden çalıştırılmaz)
scripts/     Yardımcı betikler
src/         Ortak kod: backtest motoru, RL ortamı, test erişim kapısı
```

## Veri hattı defterleri

| Defter | Ne yapar |
|---|---|
| `01_veri_cekme` | yfinance'ten ham fiyatları indirir, değiştirmeden saklar |
| `02_temizleme` | Karantina, BIST takvimi, 18:30 hizalaması, TL dönüşümü |
| `03_eda` | Getiri, risk, korelasyon, kuyruk analizi |
| `04_bist30` | BIST 30'un tarihsel bileşimi ve günlük güven etiketi |
| `05_temettu` | Temettü ve bölünme tablosu, `adj_close` doğrulaması |
| `06_evds` | TCMB EVDS makro verileri, `available_at` ile |
| `07_bolme` | Zaman sıralı bölme, test mührü; temel modeller (1/N, XU100, Markowitz) |
| `09_ppo_basit` | Ortak motor ve RL ortamı, basit PPO (5 seed) |
| `10_ozdenetim`, `11_ozdenetim_v2` | PatchTST öz-denetimli ön-eğitim (maskeleme + InfoNCE), temsil sınaması |
| `12_ppo_ssl`, `13_teshis` | SSL gözlemli PPO, pürüzlülük teşhisi ve 5 günlük yumuşatma |
| `14_transformer_kan` | Varlıklar arası Transformer + KAN ile PPO/SAC/TD3 (5 seed) |
| `15_test_degerlendirme` | **Test setinin tek okuması** — Hedef 1 ve 2 (yeniden çalıştırılmaz) |
| `16_ablasyon_hata` | Maliyet, işlem bandı, SSL ablation'ı, davranış ve alt dönem analizi |
| `17_makro_ablasyon` | Makro öznitelikler (enflasyon, faiz, reel faiz, kur) ve bileşen karşılaştırması |
| `18_onnx_sure` | SAC-TKAN modelinin ONNX çıktısı ve CPU süre ölçümü |

EVDS için proje kökünde `.env` dosyasına `EVDS_API_KEY=...` yazılmalıdır (`.env` repoya girmez).

## Dokümanlar

- [Fonksiyonel isterler](docs/requirements/fonksiyonel_isterler.md) · [Fonksiyonel olmayan isterler](docs/requirements/fonksiyonel_olmayan_isterler.md)
- [Use case](docs/diagrams/use_case.md) · [Sistem mimarisi](docs/diagrams/sistem_mimarisi.md) · [Akış diyagramları](docs/diagrams/akis_diyagramlari.md) · [AI pipeline](docs/diagrams/ai_pipeline.md)
- [Veritabanı şeması](docs/database/veritabani_semasi.md) · [Teknoloji yığını](docs/teknoloji_yigini.md) · [Mockup'lar](docs/mockups/README.md)
- [Veri hattı](docs/veri/veri_hatti.md) · [İP3 raporu](docs/raporlar/ip3_raporu.md) · [İP5–6 raporu](docs/raporlar/ip5_6_raporu.md)
