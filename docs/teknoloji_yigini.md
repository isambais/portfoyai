# Teknoloji Yığını

> **Proje:** PortföyAI · **Sürüm:** 1.0 · **Hafta:** 2 · **İlgili:** [sistem_mimarisi.md](diagrams/sistem_mimarisi.md) · [ai_pipeline.md](diagrams/ai_pipeline.md) · [veritabani_semasi.md](database/veritabani_semasi.md) · [fonksiyonel_olmayan_isterler.md](requirements/fonksiyonel_olmayan_isterler.md)

Bu doküman PortföyAI'de kullanılan teknolojileri, **neden seçildiklerini** ve hangi isteri karşıladıklarını anlatır. Her seçimde üç soruya cevap aranmıştır:

1. **İsteri karşılıyor mu?** Örneğin öneri p95 < 50 ms (NFR-001), tek komutla kurulum (NFR-048).
2. **Tek kişilik, 10 haftalık bir projede öğrenilip bitirilebilir mi?**
3. **Ücretsiz ve açık kaynak mı?** Projenin sonunda kod ve ortam açık kaynak olarak paylaşılacaktır.

**Sürüm durumu:**
- ✅ **Kullanılıyor:** Projede kurulu. Sürüm, `package.json` dosyasındaki tam sürümdür.
- 🔜 **Planlandı:** İlgili haftada kurulacak. Ana sürümü belli olanlarda ana sürüm, diğerlerinde "güncel" yazılıdır. Tam sürümler kurulumda `requirements.txt` ve `package-lock.json` dosyalarına sabitlenecektir (NFR-046).

## 1. Genel bakış

```mermaid
%%{init: {'theme':'base', 'themeVariables': {'fontFamily':'Arial', 'lineColor':'#64748B', 'clusterBkg':'#F8FAFC', 'clusterBorder':'#CBD5E1'}}}%%
flowchart TB
    subgraph L1[" 1 · Mobil uygulama "]
        M1[Expo SDK 58 · React Native 0.88<br/>TypeScript · Expo Router]
        M2[react-native-svg<br/>grafikler]
        M3[SecureStore · Notifications<br/>TanStack Query]
    end

    subgraph L2[" 2 · Backend "]
        B1[FastAPI · Pydantic v2<br/>Swagger otomatik]
        B2[SQLAlchemy 2 · Alembic<br/>asyncpg]
        B3[PyJWT · bcrypt · slowapi]
        B4[APScheduler<br/>18:30 işleri]
    end

    subgraph L3[" 3 · AI ve veri "]
        A1[PyTorch 2<br/>PatchTST · Transformer · KAN]
        A2[Stable-Baselines3 · Gymnasium<br/>PPO · SAC · TD3]
        A3[HF Transformers<br/>BERTurk]
        A4[ONNX Runtime<br/>canlı çıkarım]
        A5[pandas · PyArrow<br/>yfinance · TEFAS · EVDS]
    end

    subgraph L4[" 4 · Veri katmanı "]
        D1[(PostgreSQL 16)]
        D2[(Redis 7)]
        D3[(Parquet<br/>ham veri)]
        D4[(MLflow<br/>model deposu)]
    end

    subgraph L5[" 5 · Altyapı ve kalite "]
        O1[Docker · docker compose]
        O2[GitHub Actions CI]
        O3[pytest · Jest · Maestro<br/>Locust · OWASP ZAP]
        O4[ruff · ESLint · Prettier]
    end

    M1 -->|HTTPS · JSON| B1
    B1 --> B2 --> D1
    B3 --> D2
    B4 --> A5 --> D3
    B4 --> A4
    A1 & A2 -.eğitim.-> D4
    D4 -.ONNX.-> A4
    A3 --> D1

    classDef mobile fill:#1E293B,stroke:#1E293B,color:#FFFFFF
    classDef api fill:#E0E7FF,stroke:#6366F1,color:#1E1B4B
    classDef ai fill:#ECFDF5,stroke:#10B981,color:#064E3B
    classDef data fill:#FFF7ED,stroke:#F97316,color:#7C2D12
    classDef ops fill:#F1F5F9,stroke:#94A3B8,color:#334155
    class M1,M2,M3 mobile
    class B1,B2,B3,B4 api
    class A1,A2,A3,A4,A5 ai
    class D1,D2,D3,D4 data
    class O1,O2,O3,O4 ops
```

## 2. Mobil uygulama

| Teknoloji | Sürüm | Ne için? | Neden seçildi? | İster |
|---|---|---|---|---|
| **Expo SDK** | ✅ 58 | Uygulama çatısı, derleme, telefonda anında deneme (Expo Go) | Android Studio kurmadan geliştirme; tek kod tabanından Android (ve gerekirse iOS) | NFR-057 |
| **React Native** | ✅ 0.88.1 | Yerel (native) arayüz bileşenleri | Web'deki React bilgisi doğrudan kullanılır; topluluğu ve kütüphanesi çok geniş | — |
| **React** | ✅ 19.3 | Bileşen ve durum (state) modeli | — | — |
| **TypeScript** | ✅ 6.0 | Tip kontrolü | Rota adları ve veri tipleri derleme anında kontrol edilir; hatalar telefona gitmeden yakalanır | NFR-050 |
| **Expo Router** | ✅ 58 | Dosya tabanlı gezinme (`app/` klasörü = ekranlar) | Ekran eklemek dosya eklemek kadar kolay; tipli rotalar | — |
| **react-native-svg** | ✅ 15.16 | Tüm grafikler (çizgi, halka, ısı haritası, küre) | Hazır grafik kütüphanesi yerine kendi bileşenlerimiz: renk sistemi, Türkçe biçim ve dokunarak okuma tam kontrolde | FR-040, FR-058 |
| **Reanimated · Gesture Handler** | ✅ 4.7 · 3.3 | Akıcı animasyon ve dokunma | Animasyonlar arayüz iş parçacığında çalışır, takılmaz | NFR-003 |
| **react-native-tab-view · pager-view** | ✅ 4.3 · 9.0 | Sekmeler arası kaydırma | Yerel sayfa kaydırıcı; Android'de akıcı | — |
| **expo-secure-store** | 🔜 58 | Yenileme token'ını telefonun güvenli alanında saklama | Android Keystore'u kullanır | NFR-011 |
| **expo-notifications** | 🔜 58 | Push bildirimleri | Expo Push servisi FCM'i bizim yerimize yönetir | FR-096 – 101 |
| **TanStack Query** | 🔜 güncel | Sunucu verisini önbellekleme, yeniden deneme | İnternet yokken son veriyi gösterme (kalıcı önbellek) | NFR-008, NFR-005 |
| **i18next** | 🔜 güncel | Türkçe / İngilizce / Arapça | Arapçada sağdan sola (RTL) desteği | FR-014 |

**Grafik kütüphanesi neden yok?** Uygulamadaki grafik türleri az (çizgi, halka, çubuk, ısı haritası) ama hepsinde özel davranış isteniyor: dokunarak değer okuma, "yatırdığın para" referans çizgisi, Türkçe sayı biçimi, sekme kaydırmayla çakışmama. `react-native-svg` ile yazılan küçük bileşenler bunları tam kontrolle sağlıyor ve ek bağımlılık getirmiyor.

## 3. Backend

| Teknoloji | Sürüm | Ne için? | Neden seçildi? | Alternatif · neden değil? | İster |
|---|---|---|---|---|---|
| **Python** | 🔜 3.12 | Backend ve AI aynı dilde | Model ve API aynı dilde; ONNX ve pandas kodu doğrudan paylaşılır | — | — |
| **FastAPI** | 🔜 güncel | REST API | Asenkron ve hızlı; Swagger dokümanı **otomatik** üretilir; Pydantic ile girdi doğrulama | Django: projeye gereğinden ağır · Flask: asenkron ve tip desteği zayıf | NFR-002, NFR-049 |
| **Pydantic** | 🔜 2 | İstek / yanıt şemaları, girdi doğrulama | FastAPI ile yerleşik; hatalı girdi 422 ile reddedilir | — | NFR-014 |
| **SQLAlchemy** | 🔜 2 | ORM ve SQL oluşturma | Parametreli sorgular SQL injection'ı önler | Ham SQL: bakım zor | NFR-014 |
| **Alembic** | 🔜 güncel | Veritabanı sürüm geçişleri (migration) | Şema değişiklikleri kodla birlikte sürümlenir | — | NFR-051 |
| **asyncpg** | 🔜 güncel | PostgreSQL sürücüsü | En hızlı Python PostgreSQL sürücüsü | psycopg | NFR-002 |
| **PyJWT** | 🔜 güncel | Erişim token'ı (JWT) | Kısa ömürlü (15 dk) erişim + yenileme token'ı | — | FR-007, FR-010, NFR-011 |
| **bcrypt** | 🔜 güncel | Şifre özeti | Yavaş (maliyet ayarlı) özet; kaba kuvvet denemelerini pahalı yapar | Argon2id da uygundur; isterlerde bcrypt belirtildiği için o kullanılır | NFR-009 |
| **cryptography** (AES-GCM) | 🔜 güncel | E-posta ve telefonu şifreleme | Veritabanı sızsa bile adresler okunamaz | — | NFR-017 |
| **slowapi** | 🔜 güncel | İstek sınırı (rate limit) | Redis ile sayaç; IP başına 100/dk, giriş için 5/dk | — | NFR-013 |
| **APScheduler** | 🔜 güncel | Her iş günü 18:30 veri çekme ve öneri; 09:00 özet | Uygulamanın içinde çalışır, ayrı servis gerekmez | Celery: bu iş yükü için fazla karmaşık · cron: hata yönetimi zayıf | FR-102, FR-116 |
| **ReportLab · openpyxl** | 🔜 güncel | PDF rapor, Excel dışa aktarma | Saf Python, ek sistem paketi gerektirmez | WeasyPrint: Docker imajını büyütür | FR-051, FR-052 |

## 4. AI ve veri

| Teknoloji | Sürüm | Ne için? | Neden seçildi? | İster |
|---|---|---|---|---|
| **PyTorch** | 🔜 2 | PatchTST kodlayıcı, varlıklar arası Transformer, KAN actor | Araştırma kodunun büyük çoğunluğu PyTorch'ta; özel katman yazmak kolay | — |
| **KAN** (efficient-kan) | 🔜 — | Karar katmanı | Orijinal pykan'a göre çok daha hızlı; B planı FastKAN / ChebyKAN | Öneri formu · İP5 |
| **Stable-Baselines3** | 🔜 2 | PPO, SAC, TD3 | Güvenilir, test edilmiş uygulamalar; özel politika ağıyla KAN takılabilir | NFR-033 |
| **Gymnasium** | 🔜 1 | Portföy simülasyon ortamı | RL ortamları için standart arayüz | NFR-027, NFR-029 |
| **HF Transformers + BERTurk** | 🔜 güncel · `dbmdz/bert-base-turkish-cased` | Haber duygu skoru | Türkçe için en yaygın önceden eğitilmiş model | FR-107 |
| **ONNX Runtime** | 🔜 güncel | Canlı çıkarım | CPU'da PyTorch'tan hızlı, GPU gerektirmez | NFR-001 (p95 < 50 ms) |
| **MLflow** | 🔜 güncel | Deney kaydı, model deposu, sürümleme | Her deney: yapılandırma + metrik + veri özeti + commit | NFR-045, NFR-047, NFR-051 |
| **pandas · NumPy · PyArrow** | 🔜 güncel | Veri işleme, Parquet ham veri deposu | Sütunlu ve sıkıştırılmış; ham veri değişmeden saklanır | NFR-022 |
| **yfinance · tefas-crawler · evds** | 🔜 güncel | Fiyat, fon ve makro veri | Ücretsiz; TCMB EVDS resmî kaynak | FR-103 |
| **PyPortfolioOpt** | 🔜 güncel | Markowitz baseline | Hazır ve test edilmiş ortalama-varyans optimizasyonu | NFR-032 |
| **SciPy** | 🔜 güncel | Bootstrap testi, Deflated Sharpe hesapları | — | NFR-034 |

## 5. Veri katmanı

| Teknoloji | Sürüm | Ne tutar? | Neden seçildi? | İster |
|---|---|---|---|---|
| **PostgreSQL** | 🔜 16 | Kullanıcı, portföy, öneri, temizlenmiş piyasa verisi ([şema](database/veritabani_semasi.md)) | `CHECK`, kısmi `UNIQUE` indeks ve tetikleyicilerle kurallar veritabanında da korunur; `jsonb` ile esnek alanlar | FR-053, FR-131 |
| **Redis** | 🔜 7 | İstek sınırı sayaçları, backtest önbelleği | Bellekte, çok hızlı; süre dolunca kendiliğinden silinir | NFR-013, FR-076 |
| **Parquet dosyaları** | 🔜 — | Kaynaktan gelen ham veri | Ham veri asla değiştirilmez; temizleme ayrı katmanda | NFR-022 |
| **MLflow model deposu** | 🔜 güncel | ONNX model dosyaları | Büyük dosyalar veritabanı dışında, sürümlü | NFR-062 |

**Neden zaman serisi veritabanı (TimescaleDB, InfluxDB) değil?** Günlük kapanış verisi yaklaşık 45 varlık × 16 yıl ≈ 180 bin satırdır. Bu boyut düz PostgreSQL için çok küçüktür. Ayrıca kullanıcı verisiyle aynı yerde olması işlemleri (transaction) basitleştirir.

## 6. Dış servisler

| Servis | Ne için? | Durum | İster |
|---|---|---|---|
| **Expo Push (FCM)** | Push bildirimleri | 🔜 İP7 | FR-096 |
| **E-posta servisi** | Doğrulama kodu, haftalık rapor | Açık karar: SMTP / işlemsel e-posta servisi | FR-003, FR-117 |
| **SMS servisi** | Doğrulama kodu | Açık karar: Türkiye'de çalışan bir SMS sağlayıcı | FR-004 |
| **LLM servisi** | AI asistan cevapları | Açık karar (İP7) | FR-064 – 067, NFR-021 |

## 7. Altyapı, test ve kalite

| Teknoloji | Ne için? | Ölçüt | İster |
|---|---|---|---|
| **Docker · docker compose** | Backend, veritabanı, Redis ve model servisi tek komutla | `docker compose up` temiz makinede çalışır | NFR-048 |
| **GitHub Actions** | Her push'ta lint + test | Kırmızı test ana dala birleşemez | NFR-044 |
| **ruff** | Python stil ve hata denetimi | CI'da hatasız | NFR-050 |
| **ESLint · Prettier** | TypeScript stil denetimi | CI'da hatasız | NFR-050 |
| **pytest** | Backend birim ve entegrasyon testleri | Kapsam en az %70 | NFR-037 – 040 |
| **Jest** | Mobil bileşen testleri | CI'da çalışır | NFR-041 |
| **Maestro** | Mobil uçtan uca testler (kayıt, giriş, öneriyi uygulama) | CI'da çalışır | NFR-041 |
| **Locust** | Yük testi | 100 kullanıcıda p95 < 300 ms | NFR-002, NFR-042 |
| **OWASP ZAP** | Güvenlik taraması | Yüksek seviye bulgu yok | NFR-043 |
| **Bulut sunucu** | Canlı ortam | Açık karar (İP8): Docker imajını çalıştırabilen ücretsiz/öğrenci planlı bir sağlayıcı | NFR-006 |

## 8. Öneri formundan farklar

Öneri formu yazıldıktan sonra yapılan değişiklikler ve gerekçeleri:

| Öneri formunda | Şimdi | Neden? |
|---|---|---|
| React web arayüzü | **Expo / React Native mobil uygulama** | Hedef kullanıcı (bireysel yatırımcı) uygulamayı telefondan kullanır; push bildirim ve günlük öneri telefona daha uygun. React bilgisi aynen kullanılır. |
| Figma prototip (9 ekran) | **Kodla yapılmış etkileşimli prototip** (`mobile/`, 30+ ekran) | Prototip doğrudan gerçek uygulamaya dönüşüyor; tasarım iki kez yapılmıyor. Ekran görüntüleri [mockups](mockups/) klasöründe. |
| Telegram bildirimi | **Push bildirimi** | Uygulama mobil olduğu için ek bir uygulama kurdurmaya gerek kalmadı. |

## 9. Açık kararlar

| Karar | Ne zaman? | Seçim ölçütü |
|---|---|---|
| E-posta ve SMS sağlayıcısı | İP4 (backend) | Türkiye'ye gönderim, ücretsiz deneme kotası, KVKK uyumu |
| LLM sağlayıcısı | İP7 | Türkçe cevap kalitesi, kişisel veri işlememe taahhüdü (NFR-021), maliyet |
| Bulut sağlayıcı | İP8 | Docker desteği, ücretsiz/öğrenci planı, Avrupa bölgesi |

## 10. Geliştirme ortamı

| Araç | Kullanım |
|---|---|
| Windows 11 + VS Code | Geliştirme |
| Node.js LTS + npm | Mobil bağımlılıklar |
| Expo Go (Android) | Telefonda anında deneme |
| Git + GitHub | Sürüm kontrolü, Issues ile ister takibi |
