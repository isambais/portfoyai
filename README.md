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
| İP4 | 4 | Backend (PostgreSQL, JWT, Swagger), CI, öz-denetimli ön-eğitim | ⏳ |
| İP5–10 | 5–10 | Simülasyon ve RL deneyleri, haber/makro, MVP, canlıya alma, test, teslim | — |

## Nicel hedefler

| # | Hedef | Not |
|---|---|---|
| 1 | 2023–2025 test döneminde **USD bazında Sharpe oranı 1/N'den yüksek** ve USD bazında maksimum düşüş XU100'den en az %25 daha düşük (5 seed ortalaması) | 3. haftada revize edildi; öneri formundaki “reel TL Sharpe ≥ 1,0” eşiğini yüksek enflasyonda en basit stratejiler bile aşıyor ([İP3 raporu §9](docs/raporlar/ip3_raporu.md#9-nicel-hedeflerin-gözden-geçirilmesi)) |
| 2 | Ön-eğitimli Transformer-KAN ajanının ön-eğitimsiz temel ajana göre Sharpe oranında en az %15 iyileşme (bootstrap, p < 0,05) | |
| 3 | ONNX modeliyle CPU'da öneri p95 < 50 ms; 100 eşzamanlı kullanıcıda API p95 < 300 ms | |

## Klasör yapısı

```
config/      Kaynak tablolar ve sonuç özetleri (BIST 30 değişiklikleri, test mührü, metrikler)
data/        İndirilen ve üretilen veriler — repoya girmez, defterlerle yeniden üretilir
docs/        Öneri formu, isterler, diyagramlar, veritabanı, veri hattı, raporlar, mockup'lar
mobile/      Expo / React Native uygulaması
notebooks/   Veri hattı ve deney defterleri (01 → 09, sırayla çalıştırılır)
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

EVDS için proje kökünde `.env` dosyasına `EVDS_API_KEY=...` yazılmalıdır (`.env` repoya girmez).

## Dokümanlar

- [Fonksiyonel isterler](docs/requirements/fonksiyonel_isterler.md) · [Fonksiyonel olmayan isterler](docs/requirements/fonksiyonel_olmayan_isterler.md)
- [Use case](docs/diagrams/use_case.md) · [Sistem mimarisi](docs/diagrams/sistem_mimarisi.md) · [Akış diyagramları](docs/diagrams/akis_diyagramlari.md) · [AI pipeline](docs/diagrams/ai_pipeline.md)
- [Veritabanı şeması](docs/database/veritabani_semasi.md) · [Teknoloji yığını](docs/teknoloji_yigini.md) · [Mockup'lar](docs/mockups/README.md)
- [Veri hattı](docs/veri/veri_hatti.md) · [İP3 raporu](docs/raporlar/ip3_raporu.md)
