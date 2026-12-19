# Veritabanı Şeması

> **Proje:** PortföyAI · **Sürüm:** 1.0 · **Hafta:** 2 · **VTYS:** PostgreSQL 16 · **İlgili:** [schema.sql](schema.sql) · [schema_test.sql](schema_test.sql) · [sistem_mimarisi.md](../diagrams/sistem_mimarisi.md) · [fonksiyonel_isterler.md](../requirements/fonksiyonel_isterler.md) · [fonksiyonel_olmayan_isterler.md](../requirements/fonksiyonel_olmayan_isterler.md)

Bu doküman PortföyAI'nin ilişkisel veritabanını anlatır: **48 tablo**, **360 kolon**, 7 bölüm (v1.2: `orders` eklendi). Çalıştırılabilir tanım [schema.sql](schema.sql) dosyasındadır. Şema PostgreSQL 16 üzerinde kurulup aşağıdaki kurallar ([§ 10](#10-kurallar-ve-testleri)) örnek veriyle test edilmiştir.

## İçindekiler
1. [Veri nerede tutulur?](#1-veri-nerede-tutulur)
2. [Tasarım ilkeleri](#2-tasarım-ilkeleri)
3. [Genel bakış](#3-genel-bakış)
4. [Hesap ve Güvenlik](#4-hesap-ve-güvenlik)
5. [Kişisel Plan](#5-kişisel-plan)
6. [Piyasa Verisi](#6-piyasa-verisi)
7. [Portföy ve İşlemler](#7-portföy-ve-işlemler)
8. [Öneri ve Kararlar](#8-öneri-ve-kararlar)
9. [Araçlar, Bildirim ve Asistan](#9-araçlar-bildirim-ve-asistan) · [Model ve Yönetim](#model-ve-yönetim)
10. [Kurallar ve testleri](#10-kurallar-ve-testleri)
11. [Saklama süreleri ve silme](#11-saklama-süreleri-ve-silme)
12. [İster → tablo izlenebilirliği](#12-ister--tablo-izlenebilirliği)
13. [Kurulum](#13-kurulum)

## 1. Veri nerede tutulur?

Her veri türü kendisine en uygun depoda tutulur. Bu doküman yalnızca **PostgreSQL** kısmını ayrıntılandırır.

| Depo | Ne tutulur? | Neden burada? | İlgili ister |
|---|---|---|---|
| **PostgreSQL** | Kullanıcı, portföy, öneri, işlem, bildirim, temizlenmiş piyasa verisi | İlişkisel bütünlük, işlem (transaction) güvencesi, kısıtlarla kural denetimi | — |
| **Ham Veri Deposu (Parquet)** | Kaynaktan gelen **değiştirilmemiş** ham veri | Ham veri asla değiştirilmez; temizleme ayrı katmanda yapılır | NFR-022 |
| **Model Deposu (MLflow)** | Model dosyaları (ONNX), deney kayıtları | Büyük ikili dosyalar DB dışında, yedekli | NFR-047, NFR-062 |
| **Önbellek (Redis)** | İstek sınırı sayaçları, sık okunan sonuçlar | Hızlı ve geçici | NFR-013 |
| **Yapılandırma dosyaları** | Vergi/komisyon oranları, eşikler, takvim tarihleri, eğitim kartları | Kod değişmeden güncellenebilir | NFR-052, FR-085, FR-090 |

## 2. Tasarım ilkeleri

| İlke | Şemada nasıl uygulandı? | İster |
|---|---|---|
| **Kişisel veri şifreli** | E-posta ve telefon `bytea` olarak AES-256-GCM ile şifreli tutulur. Girişte arama için ayrıca HMAC özeti (`email_hash`, `phone_hash`) vardır. Böylece veritabanı sızsa bile adresler okunamaz. | NFR-017 |
| **Şifre ve kodlar açık değil** | `password_hash` (bcrypt), `code_hash`, `refresh_token_hash` | NFR-009, NFR-011 |
| **Veri minimizasyonu** | Kullanıcıdan sadece ad, e-posta, telefon, şifre. TC kimlik, adres, banka bilgisi kolonu yok. | NFR-016 |
| **Geleceği görme yok** | Makro değerler `released_at` (yayın anı) ile, endeks bileşimi tarih aralığıyla tutulur. Model t gününde sadece o ana kadar bilinenleri sorgulayabilir. | NFR-027, NFR-028, FR-106 |
| **Veri üzerine yazılmaz** | Fiyat ve makro verilerde `version`; düzeltme yeni satır olarak eklenir, `is_current` en güncelini gösterir. | NFR-024 |
| **Her verinin kaynağı belli** | Piyasa tablolarında `fetch_run_id` → hangi kaynaktan, ne zaman çekildi. | NFR-023, FR-091 |
| **Kurallar veritabanında da** | Ağırlık ≤ %40, toplam %100, tek bekleyen öneri, en fazla 10 alarm, sermaye ≥ 1.000 TL gibi kurallar `CHECK`, kısmi `UNIQUE` indeks ve tetikleyicilerle korunur. Uygulama kodunda hata olsa bile yanlış veri yazılamaz. | FR-029, FR-053, FR-099, FR-131 |
| **Silme gerçekten siler** | Kullanıcıya bağlı tüm tablolar `ON DELETE CASCADE`. Tek istisna değiştirilemeyen denetim kaydı (`audit_log`). | FR-013, NFR-019 |
| **Durumlar metin + CHECK** | `CREATE TYPE … ENUM` yerine `text` + `CHECK (… IN (…))`. Yeni durum eklemek tek satırlık migration'dır. | NFR-050 |
| **Para tipi** | Tutarlar `numeric(14,2)` (kayan nokta hatası yok); fiyatlar `numeric(18,6)`. | NFR-038 |

**Adlandırma:** tablo ve kolon adları İngilizce, `snake_case`, tablo adları çoğul. Kimlikler kullanıcıya açık tablolarda `uuid` (tahmin edilemez, IDOR'a karşı, NFR-043); referans tablolarında küçük tamsayı.

## 3. Genel bakış

```mermaid
%%{init: {'theme':'base', 'themeVariables': {'fontFamily':'Arial', 'lineColor':'#64748B', 'primaryColor':'#E0E7FF', 'primaryBorderColor':'#6366F1', 'primaryTextColor':'#1E1B4B'}}}%%
flowchart LR
    H[" 1 · Hesap ve Güvenlik<br/>6 tablo "]
    P[" 2 · Kişisel Plan<br/>3 tablo "]
    M[" 3 · Piyasa Verisi<br/>11 tablo "]
    PF[" 4 · Portföy ve İşlemler<br/>7 tablo "]
    O[" 5 · Öneri ve Kararlar<br/>7 tablo "]
    A[" 6 · Araçlar, Bildirim, Asistan<br/>8 tablo "]
    MD[" 7 · Model ve Yönetim<br/>5 tablo "]

    H -->|users| P
    H -->|users| PF
    H -->|users| A
    M -->|assets| PF
    M -->|assets| O
    PF -->|portfolios| O
    MD -->|model_versions| O
    O -->|recommendations| A

    classDef user fill:#E0E7FF,stroke:#6366F1,color:#1E1B4B
    classDef data fill:#FFF7ED,stroke:#F97316,color:#7C2D12
    classDef core fill:#10B981,stroke:#047857,color:#FFFFFF,font-weight:bold
    classDef ops fill:#ECFDF5,stroke:#10B981,color:#064E3B
    class H,P,A user
    class M data
    class PF,O core
    class MD ops
```

**Okuma rehberi:** Her bölümde önce ER diyagramı, sonra veri sözlüğü gelir. Diyagramlarda yer kazanmak için her tablonun anahtar kolonları ve ilk birkaç kolonu gösterilir; tam liste veri sözlüğündedir. Başka bölümde tanımlanan tablolar diyagramda `ref baska_bolumde` ile gösterilir.

| Simge | Anlamı |
|---|---|
| `\|\|--o{` | bire-çok, ilişki zorunlu (FK `NOT NULL`) |
| `\|o--o{` | bire-çok, ilişki isteğe bağlı (FK boş olabilir) |
| `\|\|--o\|` | bire-bir |
| PK · FK · UK | birincil anahtar · yabancı anahtar · tekil |

## 4. Hesap ve Güvenlik

Kayıt, giriş, doğrulama kodları, oturumlar, KVKK onayları ve risk profili.

```mermaid
erDiagram
    users ||--o{ verification_codes : "user_id"
    users ||--o{ sessions : "user_id"
    users ||--o{ user_consents : "user_id"
    consent_documents ||--o{ user_consents : "document_id"
    users ||--o{ risk_assessments : "user_id"
    users {
        uuid id PK
        text full_name
        bytea email_enc
        bytea email_hash UK
        bytea phone_enc
        bytea phone_hash UK
        text password_hash
    }
    verification_codes {
        uuid id PK
        uuid user_id FK
        text channel
        text purpose
        text code_hash
        smallint attempts
    }
    sessions {
        uuid id PK
        uuid user_id FK
        text refresh_token_hash UK
        text device_label
        timestamptz created_at
        timestamptz expires_at
        timestamptz revoked_at
    }
    consent_documents {
        smallint id PK
        text kind
        text version
        text body_sha256
        timestamptz published_at
    }
    user_consents {
        uuid user_id PK,FK
        smallint document_id PK,FK
        timestamptz accepted_at
    }
    risk_assessments {
        uuid id PK
        uuid user_id FK
        jsonb answers
        smallint score
        text profile
        numeric risk_lambda
    }
```

### Veri sözlüğü

#### `users`
Uygulama kullanıcısı. E-posta ve telefon şifreli saklanır; arama için ayrıca tek yönlü özet (hash) tutulur.  
**İsterler:** FR-001 – 010, FR-013, FR-014, FR-017, FR-120 · NFR-009, NFR-016, NFR-017

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `full_name` | text | zorunlu · `length(full_name) BETWEEN 2 AND 80` | Ad soyad |
| `email_enc` | bytea | zorunlu | E-posta, AES-256-GCM ile şifreli (NFR-017) |
| `email_hash` | bytea | UNIQUE · zorunlu | Normalize e-postanın HMAC-SHA256 özeti; girişte arama ve tekillik için (FR-001) |
| `phone_enc` | bytea | zorunlu | Telefon, şifreli (NFR-017) |
| `phone_hash` | bytea | UNIQUE · zorunlu | Telefonun HMAC özeti (FR-001) |
| `password_hash` | text | zorunlu | bcrypt özeti; açık şifre asla saklanmaz (NFR-009) |
| `email_verified_at` | timestamptz |  | E-posta doğrulama zamanı; boşsa hesap aktif değil (FR-003) |
| `phone_verified_at` | timestamptz |  | Telefon doğrulama zamanı; sonradan da yapılabilir (FR-004) |
| `role` | text | zorunlu · varsayılan `'user'` · `user,admin` | Yetki rolü (FR-120, NFR-012) |
| `risk_profile` | text | zorunlu · varsayılan `'dengeli'` · `temkinli,dengeli,cesur` | Geçerli risk profili; test çözülmediyse dengeli (FR-017) |
| `language` | text | zorunlu · varsayılan `'tr'` · `tr,en,ar` | Arayüz dili (FR-014) |
| `theme` | text | zorunlu · varsayılan `'system'` · `light,dark,system` | Tema (FR-014) |
| `failed_logins` | smallint | zorunlu · varsayılan `0` · `failed_logins >= 0` | Art arda hatalı giriş sayısı (FR-009) |
| `locked_until` | timestamptz |  | 5 hatadan sonra 15 dk kilit bitişi (FR-009) |
| `status` | text | zorunlu · varsayılan `'pending'` · `pending,active,deleting` | pending: doğrulanmadı · deleting: silme talebi verildi |
| `deletion_requested_at` | timestamptz |  | Hesap silme talebi; 30 gün içinde tamamen silinir (FR-013, NFR-019) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |
| `updated_at` | timestamptz | zorunlu · varsayılan `now()` | Son güncelleme |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX users_deleting_idx ON users (deletion_requested_at) WHERE status = 'deleting';
```
</details>

#### `verification_codes`
E-posta / SMS ile gönderilen 6 haneli tek kullanımlık kodlar.  
**İsterler:** FR-003, FR-004, FR-007, FR-008, FR-011

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Kodun sahibi |
| `channel` | text | zorunlu · `email,sms` | Gönderim kanalı |
| `purpose` | text | zorunlu · `register,login,reset,contact_change` | Kodun amacı |
| `code_hash` | text | zorunlu | Kodun özeti; kod açık saklanmaz |
| `attempts` | smallint | zorunlu · varsayılan `0` | Bu koda yapılan hatalı deneme sayısı |
| `sent_at` | timestamptz | zorunlu · varsayılan `now()` | Gönderim zamanı; 60 sn dolmadan yenisi gönderilmez (FR-008) |
| `expires_at` | timestamptz | zorunlu | sent_at + 5 dakika (FR-008) |
| `used_at` | timestamptz |  | Kullanıldıysa zamanı; ikinci kez kullanılamaz (FR-008) |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CHECK (expires_at > sent_at);
CREATE INDEX verification_codes_lookup_idx ON verification_codes (user_id, purpose, channel, sent_at DESC);
```
</details>

#### `sessions`
Oturumlar. Kısa ömürlü erişim token’ı (JWT) burada tutulmaz; sadece yenileme token’ının özeti tutulur.  
**İsterler:** FR-007, FR-010 · NFR-011

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Oturum sahibi |
| `refresh_token_hash` | text | UNIQUE · zorunlu | Yenileme token’ının özeti |
| `device_label` | text |  | Cihaz adı (ör. "Android · Pixel 7") |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |
| `expires_at` | timestamptz | zorunlu | Bitiş; sonrası 401 → giriş ekranı (FR-010) |
| `revoked_at` | timestamptz |  | Çıkış veya şifre değişikliğinde iptal (FR-011) |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX sessions_user_idx ON sessions (user_id) WHERE revoked_at IS NULL;
```
</details>

#### `consent_documents`
KVKK aydınlatma metni ve "yatırım tavsiyesi değildir" metninin sürümleri.  
**İsterler:** FR-005 · NFR-020

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | smallserial | PK · zorunlu | Birincil anahtar |
| `kind` | text | zorunlu · `kvkk,disclaimer` | Metin türü |
| `version` | text | zorunlu | Sürüm (ör. v1.3) |
| `body_sha256` | text | zorunlu | Metnin özeti; hangi metnin onaylandığını kanıtlar |
| `published_at` | timestamptz | zorunlu | Yayın zamanı; en yenisi geçerlidir |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
UNIQUE (kind, version);
```
</details>

#### `user_consents`
Kullanıcının hangi metin sürümünü ne zaman onayladığı. Yeni sürüm yayınlanınca girişte yeniden onay istenir.  
**İsterler:** FR-005 · NFR-020

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `user_id` | uuid | PK · FK → `users` · zorunlu | Onaylayan |
| `document_id` | smallint | PK · FK → `consent_documents` · zorunlu | Onaylanan metin sürümü |
| `accepted_at` | timestamptz | zorunlu · varsayılan `now()` | Onay zamanı |

#### `risk_assessments`
Risk profili testinin her çözülüşü. Eski öneriler değişmesin diye geçmiş saklanır.  
**İsterler:** FR-015, FR-016, FR-018

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Testi çözen |
| `answers` | jsonb | zorunlu | 6 sorunun cevapları (soru no → seçenek) |
| `score` | smallint | zorunlu · `score BETWEEN 6 AND 18` | Toplam puan (6 soru × 1–3) |
| `profile` | text | zorunlu · `temkinli,dengeli,cesur` | Sonuç profili |
| `risk_lambda` | numeric(4,2) | zorunlu · `risk_lambda > 0` | Modelin kullandığı risk katsayısı λ (FR-016) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX risk_assessments_user_idx ON risk_assessments (user_id, created_at DESC);
```
</details>


## 5. Kişisel Plan

Hedefler (🟡 Should) ile bütçe ve hatırlatmalar (⚪ Could).

```mermaid
erDiagram
    users ||--o{ goals : "user_id"
    portfolios |o--o{ goals : "portfolio_id"
    users ||--o{ budget_entries : "user_id"
    users ||--o{ recurring_reminders : "user_id"
    goals {
        uuid id PK
        uuid user_id FK
        text name
        text category
        numeric target_amount
        date target_date
        uuid portfolio_id FK
    }
    budget_entries {
        uuid id PK
        uuid user_id FK
        date month
        text kind
        text category
        numeric amount
    }
    recurring_reminders {
        uuid id PK
        uuid user_id FK
        text title
        smallint day_of_month
        numeric amount
        boolean is_active
    }
    portfolios {
        ref baska_bolumde
    }
    users {
        ref baska_bolumde
    }
```

### Veri sözlüğü

#### `goals`
Finansal hedefler (ev, araba, acil durum fonu…).  
**İsterler:** FR-019 – 021

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Hedefin sahibi |
| `name` | text | zorunlu · `length(name) BETWEEN 1 AND 60` | Hedef adı |
| `category` | text | zorunlu · varsayılan `'diger'` · `ev,araba,egitim,tatil,acil,diger` | Simge / renk için kategori |
| `target_amount` | numeric(14,2) | zorunlu · `target_amount > 0` | Hedef tutar (bugünkü TL) |
| `target_date` | date | zorunlu | Hedef tarihi |
| `current_amount` | numeric(14,2) | zorunlu · varsayılan `0` · `current_amount >= 0` | Mevcut birikim |
| `portfolio_id` | uuid | FK → `portfolios` | İsteğe bağlı bağlı portföy (FK aşağıda) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |
| `updated_at` | timestamptz | zorunlu · varsayılan `now()` | Son güncelleme |

#### `budget_entries`
Aylık gelir ve kategori bazlı gider/harcama kayıtları.  
**İsterler:** FR-022, FR-023, FR-026 (⚪ Could)

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Sahibi |
| `month` | date | zorunlu · `extract(day FROM month) = 1` | Ay (ayın 1’i) |
| `kind` | text | zorunlu · `income,expense` | Gelir mi gider mi |
| `category` | text | zorunlu · `maas,kira,fatura,market,ulasim,eglence,diger` | Kategori |
| `amount` | numeric(12,2) | zorunlu · `amount >= 0` | Tutar (TL) |
| `note` | text |  | İsteğe bağlı not |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX budget_entries_user_month_idx ON budget_entries (user_id, month);
```
</details>

#### `recurring_reminders`
Maaş, kira, fatura gibi tekrarlayan tarihler; bir gün önce hatırlatılır.  
**İsterler:** FR-027 (⚪ Could)

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Sahibi |
| `title` | text | zorunlu | Başlık (ör. "Kira") |
| `day_of_month` | smallint | zorunlu · `day_of_month BETWEEN 1 AND 31` | Ayın kaçı |
| `amount` | numeric(12,2) |  | İsteğe bağlı tutar |
| `is_active` | boolean | zorunlu · varsayılan `true` | Açık / kapalı |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |


## 6. Piyasa Verisi

Arka planda her iş günü 18:30'da doldurulur. Ham veri Parquet'te, temizlenmiş hali burada.

```mermaid
erDiagram
    assets ||--o{ index_memberships : "asset_id"
    assets ||--o{ prices_daily : "asset_id"
    fetch_runs ||--o{ prices_daily : "fetch_run_id"
    macro_series ||--o{ macro_values : "series_id"
    fetch_runs ||--o{ macro_values : "fetch_run_id"
    assets |o--o{ news_items : "asset_id"
    fetch_runs |o--o{ news_items : "fetch_run_id"
    assets ||--o{ sentiment_daily : "asset_id"
    fetch_runs ||--o{ data_quality_issues : "fetch_run_id"
    assets |o--o{ data_quality_issues : "asset_id"
    assets {
        smallint id PK
        text symbol UK
        text name
        text asset_type
        text sector
        text quote_currency
    }
    index_memberships {
        text index_code PK
        smallint asset_id PK,FK
        date valid_from PK
        date valid_to
    }
    fetch_runs {
        bigint id PK
        text source
        timestamptz started_at
        timestamptz finished_at
        text status
    }
    prices_daily {
        smallint asset_id PK,FK
        date trade_date PK
        smallint version PK
        numeric open
        numeric high
        numeric low
        numeric close
        bigint fetch_run_id FK
    }
    macro_series {
        smallint id PK
        text code UK
        text name
        text unit
        text source
    }
    macro_values {
        smallint series_id PK,FK
        date period PK
        timestamptz released_at
        smallint version PK
        numeric value
        bigint fetch_run_id FK
    }
    news_items {
        bigint id PK
        text source
        timestamptz published_at
        text title
        text url UK
        smallint asset_id FK
        numeric sentiment
        bigint fetch_run_id FK
    }
    sentiment_daily {
        smallint asset_id PK,FK
        date day PK
        numeric score
        smallint n_items
        text model_version
    }
    data_quality_issues {
        bigint id PK
        bigint fetch_run_id FK
        smallint asset_id FK
        date day
        text rule
        jsonb detail
        timestamptz resolved_at
    }
    economic_events {
        int id PK
        text kind
        date event_date
        numeric previous
        numeric expected
    }
    crisis_alerts {
        int id PK
        date day
        text indicator
        numeric value
        numeric threshold
    }
```

### Veri sözlüğü

#### `assets`
Varlık evreni: hisse, altın, döviz, fon, mevduat, endeks.  
**İsterler:** FR-028, FR-037, FR-045, FR-049, FR-084, FR-103

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | smallserial | PK · zorunlu | Birincil anahtar |
| `symbol` | text | UNIQUE · zorunlu | Kod (THYAO, XAU_TRY_G, USDTRY, XU100…) |
| `name` | text | zorunlu | Görünen ad (Gram altın, Türk Hava Yolları…) |
| `asset_type` | text | zorunlu · `stock,gold,silver,fx,commodity,crypto,fund,deposit,index` (v1.1) | Tür; masraf ve vergi oranı buna göre seçilir (FR-084) |
| `sector` | text |  | Sektör; yoğunlaşma uyarısı için (FR-045) |
| `quote_currency` | text | zorunlu · varsayılan `'TRY'` · `TRY,USD,EUR` | Fiyatın orijinal para birimi; tüm fiyatlar ayrıca TL’ye çevrilir |
| `tradable` | boolean | zorunlu · varsayılan `true` | Portföye alınabilir mi (endeksler hayır) |
| `listed_on` | date |  | İşlem görmeye başladığı tarih |
| `delisted_on` | date |  | İşlemden kalktıysa tarihi; geçmiş veri silinmez (NFR-028) |

#### `index_memberships`
Endeks bileşimi tarih aralıklarıyla. Backtest her tarihte o günkü BIST 30’u kullanır.  
**İsterler:** FR-073, FR-106 · NFR-028

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `index_code` | text | PK · zorunlu · `XU030,XU100` | Endeks |
| `asset_id` | smallint | PK · FK → `assets` · zorunlu | Bileşen |
| `valid_from` | date | PK · zorunlu | Endekse girdiği tarih |
| `valid_to` | date |  | Çıktığı tarih; boşsa hâlâ bileşen |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CHECK (valid_to IS NULL OR valid_to > valid_from);
```
</details>

#### `fetch_runs`
Her veri çekme işi ve sonucu. "Son güncelleme" ve "veri eski" uyarısı buradan okunur.  
**İsterler:** FR-091, FR-092, FR-102, FR-104, FR-125

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | bigserial | PK · zorunlu | Birincil anahtar |
| `source` | text | zorunlu · `yfinance,tefas,evds,kap,news,tuik` | Veri kaynağı |
| `started_at` | timestamptz | zorunlu · varsayılan `now()` | Başlangıç |
| `finished_at` | timestamptz |  | Bitiş |
| `status` | text | zorunlu · varsayılan `'running'` · `running,ok,partial,failed` | Sonuç |
| `attempt` | smallint | zorunlu · varsayılan `1` · `attempt BETWEEN 1 AND 3` | Deneme no; 5 dk arayla en fazla 3 (FR-104) |
| `rows_loaded` | integer | zorunlu · varsayılan `0` | Yüklenen kayıt |
| `raw_path` | text |  | Ham verinin Parquet dosya yolu (NFR-022) |
| `error` | text |  | Hata mesajı (kişisel veri içermez, NFR-018) |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX fetch_runs_source_idx ON fetch_runs (source, started_at DESC);
```
</details>

#### `prices_daily`
Gün sonu fiyatları. Düzeltilen veri üzerine yazılmaz, yeni sürüm eklenir.  
**İsterler:** FR-038, FR-094, FR-103, FR-105 · NFR-023, NFR-024

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `asset_id` | smallint | PK · FK → `assets` · zorunlu | Varlık |
| `trade_date` | date | PK · zorunlu | İşlem günü |
| `version` | smallint | PK · zorunlu · varsayılan `1` | Sürüm; düzeltmede +1 (NFR-024) |
| `open` | numeric(18,6) |  | Açılış (orijinal para birimi) |
| `high` | numeric(18,6) |  | En yüksek |
| `low` | numeric(18,6) |  | En düşük |
| `close` | numeric(18,6) | zorunlu · `close > 0` | Kapanış; sıfır/negatif reddedilir (FR-105) |
| `open_try` | numeric(18,6) |  | Açılış TL karşılığı (bilgi amaçlı; işlem fiyatı `close_try`) |
| `close_try` | numeric(18,6) | zorunlu | Kapanış TL karşılığı; t+1 işlemleri bununla yapılır (FR-035, FR-103) |
| `volume` | numeric(20,2) |  | Hacim; likidite sınırı için (FR-111) |
| `quality` | text | zorunlu · varsayılan `'ok'` · `ok,filled,suspect` | filled: eksik gün dolduruldu · suspect: olağandışı sıçrama (FR-093) |
| `fetch_run_id` | bigint | FK → `fetch_runs` · zorunlu | Hangi çekimden geldi (NFR-023) |
| `is_current` | boolean | zorunlu · varsayılan `true` | En güncel sürüm mü |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE UNIQUE INDEX prices_daily_current_idx ON prices_daily (asset_id, trade_date) WHERE is_current;
```
</details>

#### `macro_series`
Makro göstergeler (TÜFE, politika faizi, CDS, VIX, USD/TRY…).  
**İsterler:** FR-103, FR-115

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | smallserial | PK · zorunlu | Birincil anahtar |
| `code` | text | UNIQUE · zorunlu | Kod (TUFE_YILLIK, POLITIKA_FAIZI, CDS_5Y, VIX…) |
| `name` | text | zorunlu | Görünen ad |
| `unit` | text | zorunlu | Birim (%, baz puan, endeks) |
| `source` | text | zorunlu · `evds,tuik,yfinance,fed` | Kaynak |

#### `macro_values`
Makro değerler YAYIN TARİHİYLE. Model t gününde yalnızca o güne kadar yayınlanmış değeri görür.  
**İsterler:** FR-106 · NFR-024, NFR-027

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `series_id` | smallint | PK · FK → `macro_series` · zorunlu | Gösterge |
| `period` | date | PK · zorunlu | Değerin ait olduğu dönem (ör. Ekim 2026 enflasyonu) |
| `released_at` | timestamptz | zorunlu | Açıklandığı an; geleceği görme yanlılığına karşı (NFR-027) |
| `version` | smallint | PK · zorunlu · varsayılan `1` | Revizyon sürümü (NFR-024) |
| `value` | numeric(14,6) | zorunlu | Değer |
| `fetch_run_id` | bigint | FK → `fetch_runs` · zorunlu | Kaynak çekim |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX macro_values_release_idx ON macro_values (series_id, released_at);
```
</details>

#### `news_items`
KAP duyuruları ve haber başlıkları.  
**İsterler:** FR-107

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | bigserial | PK · zorunlu | Birincil anahtar |
| `source` | text | zorunlu | Kaynak (KAP, AA, Bloomberg HT…) |
| `published_at` | timestamptz | zorunlu | Yayın zamanı |
| `title` | text | zorunlu | Başlık |
| `url` | text | UNIQUE · zorunlu | Bağlantı; aynı haber iki kez eklenmez |
| `asset_id` | smallint | FK → `assets` | İlgili varlık (genel haberse boş) |
| `sentiment` | numeric(4,3) | `sentiment BETWEEN -1 AND 1` | BERTurk duygu skoru |
| `fetch_run_id` | bigint | FK → `fetch_runs` | Kaynak çekim |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX news_items_asset_idx ON news_items (asset_id, published_at DESC);
```
</details>

#### `sentiment_daily`
Varlık × gün haber skoru (modele giren değer). Haber yoksa 0 (nötr).  
**İsterler:** FR-107, FR-108

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `asset_id` | smallint | PK · FK → `assets` · zorunlu | Varlık |
| `day` | date | PK · zorunlu | Gün |
| `score` | numeric(4,3) | zorunlu · varsayılan `0` · `score BETWEEN -1 AND 1` | Ortalama skor; veri yoksa 0 (FR-108) |
| `n_items` | smallint | zorunlu · varsayılan `0` | Kaç haberden hesaplandı |
| `model_version` | text | zorunlu | BERTurk model sürümü |

#### `data_quality_issues`
Doğrulama kurallarının yakaladığı sorunlar; arayüzde ⚠ olarak gösterilir.  
**İsterler:** FR-093, FR-105 · NFR-026

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | bigserial | PK · zorunlu | Birincil anahtar |
| `fetch_run_id` | bigint | FK → `fetch_runs` · zorunlu | Hangi çekimde bulundu |
| `asset_id` | smallint | FK → `assets` | Etkilenen varlık |
| `day` | date |  | Etkilenen gün |
| `rule` | text | zorunlu · `missing_day,non_positive,jump,fx_mismatch,stale` | Hangi kural |
| `detail` | jsonb |  | Ayrıntı (ör. {"change": 0.42}) |
| `resolved_at` | timestamptz |  | Çözüldüyse zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX dq_open_idx ON data_quality_issues (asset_id) WHERE resolved_at IS NULL;
```
</details>

#### `economic_events`
Ekonomik takvim: TCMB faiz, TÜİK enflasyon, FED kararları.  
**İsterler:** FR-089, FR-090 (⚪ Could)

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | serial | PK · zorunlu | Birincil anahtar |
| `kind` | text | zorunlu · `tcmb_rate,tuik_cpi,fed_rate` | Olay türü |
| `event_date` | date | zorunlu | Tarih (yapılandırma dosyasından) |
| `previous` | numeric(8,3) |  | Önceki değer |
| `expected` | numeric(8,3) |  | Beklenti |
| `actual` | numeric(8,3) |  | Açıklanan değer (EVDS’ten otomatik) |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
UNIQUE (kind, event_date);
```
</details>

#### `crisis_alerts`
Kriz alarmı tetiklenmeleri (USD/TRY +%3, CDS +50 bp, VIX > 30).  
**İsterler:** FR-115

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | serial | PK · zorunlu | Birincil anahtar |
| `day` | date | zorunlu | Gün |
| `indicator` | text | zorunlu · `usdtry,cds,vix` | Gösterge |
| `value` | numeric(10,4) | zorunlu | Ölçülen değer / değişim |
| `threshold` | numeric(10,4) | zorunlu | Eşik (yapılandırmadan, NFR-052) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
UNIQUE (day, indicator);
```
</details>


## 7. Portföy ve İşlemler

Sanal ve gerçek portföyler, varlık miktarları, sanal para hareketleri, günlük değer geçmişi.

```mermaid
erDiagram
    users ||--o{ portfolios : "user_id"
    portfolios ||--o{ portfolio_universe : "portfolio_id"
    assets ||--o{ portfolio_universe : "asset_id"
    portfolios ||--o{ holdings : "portfolio_id"
    assets ||--o{ holdings : "asset_id"
    portfolios ||--o{ cash_movements : "portfolio_id"
    portfolios ||--o{ portfolio_snapshots : "portfolio_id"
    users ||--o{ favorites : "user_id"
    assets ||--o{ favorites : "asset_id"
    users ||--o{ notes : "user_id"
    portfolios |o--o{ notes : "portfolio_id"
    trades |o--o{ notes : "trade_id"
    portfolios {
        uuid id PK
        uuid user_id FK
        text name
        text kind
        jsonb model_config
        numeric initial_capital
    }
    portfolio_universe {
        uuid portfolio_id PK,FK
        smallint asset_id PK,FK
    }
    holdings {
        uuid portfolio_id PK,FK
        smallint asset_id PK,FK
        numeric quantity
        numeric avg_cost_try
        timestamptz updated_at
    }
    cash_movements {
        uuid id PK
        uuid portfolio_id FK
        text kind
        numeric amount
        timestamptz created_at
    }
    portfolio_snapshots {
        uuid portfolio_id PK,FK
        date day PK
        numeric value_try
        numeric cash_try
        jsonb weights
    }
    favorites {
        uuid user_id PK,FK
        smallint asset_id PK,FK
        timestamptz created_at
    }
    notes {
        uuid id PK
        uuid user_id FK
        uuid portfolio_id FK
        uuid trade_id FK
        date note_date
        text body
        timestamptz created_at
    }
    assets {
        ref baska_bolumde
    }
    trades {
        ref baska_bolumde
    }
    users {
        ref baska_bolumde
    }
```

### Veri sözlüğü

#### `portfolios`
Sanal ya da gerçek portföy. Bir kullanıcının birden fazla portföyü olabilir.  
**İsterler:** FR-028 – 030, FR-032, FR-037, FR-039

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Sahibi |
| `name` | text | zorunlu · `length(name) BETWEEN 1 AND 40` | Ad (Ana portföy, Emeklilik…) |
| `kind` | text | zorunlu · `virtual,real` | Sanal / gerçek; arayüzde her zaman etiketlenir (FR-039) |
| `model_config` | jsonb |  | Seçilen ajan (FR-028); gerçek portföyde boş |
| `initial_capital` | numeric(14,2) | `initial_capital >= 1000` | Başlangıç sermayesi ≥ 1.000 TL (FR-029) |
| `cash` | numeric(14,2) | zorunlu · varsayılan `0` · `cash >= 0` | Yatırılmamış nakit (sanal bakiye) |
| `auto_topup_amount` | numeric(12,2) | `auto_topup_amount > 0` | Aylık otomatik sanal para (FR-032) |
| `auto_topup_day` | smallint | `auto_topup_day BETWEEN 1 AND 28` | Ayın kaçında eklenir |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |
| `deleted_at` | timestamptz |  | Silindiyse zamanı (FR-030) |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CHECK (kind = 'real' OR initial_capital IS NOT NULL);
CREATE INDEX portfolios_user_idx ON portfolios (user_id) WHERE deleted_at IS NULL;
```
</details>

#### `portfolio_universe`
Sanal portföyün yatırım yapabileceği varlıklar (en az 2).  
**İsterler:** FR-028, FR-029

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `portfolio_id` | uuid | PK · FK → `portfolios` · zorunlu | Portföy |
| `asset_id` | smallint | PK · FK → `assets` · zorunlu | Varlık |

#### `holdings`
Portföydeki güncel miktarlar. Sanal portföyde işlemlerden güncellenir; gerçek portföyde kullanıcı girer.  
**İsterler:** FR-037, FR-038

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `portfolio_id` | uuid | PK · FK → `portfolios` · zorunlu | Portföy |
| `asset_id` | smallint | PK · FK → `assets` · zorunlu | Varlık |
| `quantity` | numeric(20,6) | zorunlu · `quantity >= 0` | Miktar (lot, gram, $…) |
| `avg_cost_try` | numeric(18,6) |  | Ortalama alış fiyatı (gerçek portföyde isteğe bağlı) (FR-037) |
| `updated_at` | timestamptz | zorunlu · varsayılan `now()` | Son güncelleme |

#### `cash_movements`
Sanal bakiyeye eklenen paralar.  
**İsterler:** FR-031, FR-032

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `portfolio_id` | uuid | FK → `portfolios` · zorunlu | Portföy |
| `kind` | text | zorunlu · `initial,topup,auto_topup` | Başlangıç / tek seferlik / otomatik |
| `amount` | numeric(14,2) | zorunlu · `amount > 0 AND amount <= 1000000` | Tutar (en fazla 1.000.000 TL) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX cash_movements_portfolio_idx ON cash_movements (portfolio_id, created_at DESC);
```
</details>

#### `portfolio_snapshots`
Portföyün gün sonu değeri. Grafikler ve risk metrikleri bundan hesaplanır.  
**İsterler:** FR-040 – 043, FR-047

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `portfolio_id` | uuid | PK · FK → `portfolios` · zorunlu | Portföy |
| `day` | date | PK · zorunlu | Gün |
| `value_try` | numeric(16,2) | zorunlu | Toplam değer (nominal TL); reel TL ve USD TÜFE/kurla hesaplanır (FR-041) |
| `cash_try` | numeric(16,2) | zorunlu | Nakit kısmı |
| `weights` | jsonb | zorunlu | O günkü ağırlıklar {"THYAO": 0.12, …} |

#### `favorites`
Favori varlıklar.  
**İsterler:** FR-048 (⚪ Could)

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `user_id` | uuid | PK · FK → `users` · zorunlu | Kullanıcı |
| `asset_id` | smallint | PK · FK → `assets` · zorunlu | Varlık |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

#### `notes`
Kullanıcının bir işleme ya da tarihe bağlı yatırım notları.  
**İsterler:** FR-050 (⚪ Could)

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Sahibi |
| `portfolio_id` | uuid | FK → `portfolios` | İlgili portföy |
| `trade_id` | uuid | FK → `trades` | İlgili işlem (FK aşağıda) |
| `note_date` | date | zorunlu · varsayılan `current_date` | Notun tarihi |
| `body` | text | zorunlu · `length(body) <= 1000` | Not |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |


## 8. Öneri ve Kararlar

Sistemin kalbi: günlük öneri, kullanıcının kararı (uygula / düzenle / reddet), işlemler ve "uygulasaydın ne olurdu?" sonuçları.

```mermaid
erDiagram
    portfolios ||--o{ recommendations : "portfolio_id"
    model_versions ||--o{ recommendations : "model_version_id"
    recommendations ||--o{ recommendation_weights : "recommendation_id"
    assets ||--o{ recommendation_weights : "asset_id"
    recommendations ||--o{ recommendation_variants : "recommendation_id"
    portfolios ||--o{ rebalances : "portfolio_id"
    recommendations |o--o{ rebalances : "recommendation_id"
    rebalances ||--o{ trades : "rebalance_id"
    assets ||--o{ trades : "asset_id"
    portfolios ||--o{ orders : "portfolio_id"
    assets ||--o{ orders : "asset_id"
    rebalances |o--o| orders : "rebalance_id"
    recommendations ||--o{ recommendation_outcomes : "recommendation_id"
    users ||--o{ scenarios : "user_id"
    portfolios |o--o{ scenarios : "portfolio_id"
    recommendations {
        uuid id PK
        uuid portfolio_id FK
        date rec_date
        int model_version_id FK
        text risk_profile
        text confidence
        text explanation
    }
    recommendation_weights {
        uuid recommendation_id PK,FK
        smallint asset_id PK,FK
        numeric prev_weight
        numeric weight
        numeric seed_std
    }
    recommendation_variants {
        uuid recommendation_id PK,FK
        text risk_profile PK
        jsonb weights
        numeric volatility
    }
    rebalances {
        uuid id PK
        uuid portfolio_id FK
        uuid recommendation_id FK
        text kind
        timestamptz confirmed_at
        date executed_on
        jsonb old_weights
    }
    trades {
        uuid id PK
        uuid rebalance_id FK
        smallint asset_id FK
        text side
        numeric quantity
        numeric price_try
        numeric commission_try
    }
    orders {
        uuid id PK
        uuid portfolio_id FK
        smallint asset_id FK
        text side
        numeric amount_try
        numeric quantity
        text status
    }
    recommendation_outcomes {
        uuid recommendation_id PK,FK
        text horizon PK
        numeric rec_return
        numeric prev_return
        numeric xu100_return
        timestamptz computed_at
    }
    scenarios {
        uuid id PK
        uuid user_id FK
        uuid portfolio_id FK
        text name
        jsonb weights
        jsonb result
        timestamptz created_at
    }
    assets {
        ref baska_bolumde
    }
    model_versions {
        ref baska_bolumde
    }
    portfolios {
        ref baska_bolumde
    }
    users {
        ref baska_bolumde
    }
```

### Veri sözlüğü

#### `recommendations`
Günlük öneri (portföy × gün). Kullanıcının kararı ve durumu da burada.  
**İsterler:** FR-053 – 063, FR-068, FR-109 – 113, FR-130, FR-131

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `portfolio_id` | uuid | FK → `portfolios` · zorunlu | Portföy |
| `rec_date` | date | zorunlu | Öneri günü |
| `model_version_id` | integer | FK → `model_versions` · zorunlu | Üreten model (FR-061, FR-095) |
| `risk_profile` | text | zorunlu · `temkinli,dengeli,cesur` | Üretildiği andaki profil (FR-018) |
| `confidence` | text | zorunlu · `high,medium,low` | Güven; 5 seed’in uyuşmasından (FR-054) |
| `explanation` | text | zorunlu | Türkçe sade açıklama (FR-057) |
| `agent_contrib` | jsonb | zorunlu | Ajan katkıları {"trend":40,"macro":30,"news":20,"risk":10} (FR-068) |
| `attention` | jsonb |  | Varlıklar arası attention matrisi (FR-058) |
| `kan_curves` | jsonb |  | Gelişmiş görünüm: KAN katmanının girdi → etki eğrileri (FR-059) |
| `expected_cost_try` | numeric(12,2) | zorunlu · varsayılan `0` | Tahmini işlem maliyeti (FR-060) |
| `is_stale` | boolean | zorunlu · varsayılan `false` | Model hata verdiyse son öneri "güncel değil" (FR-112) |
| `status` | text | zorunlu · varsayılan `'pending'` · `pending,applied,edited,rejected,expired` | Kararın durumu (FR-131) |
| `reject_reason` | text | `risky,cost,disagree,other` | Reddetme sebebi; isteğe bağlı (FR-130) |
| `reject_note` | text | `length(reject_note) <= 140` | "Diğer" seçilirse kısa not |
| `decided_at` | timestamptz |  | Kullanıcının karar verdiği an |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
UNIQUE (portfolio_id, rec_date);
CHECK (reject_reason IS NULL OR status = 'rejected');
CHECK ((status IN ('pending','expired')) = (decided_at IS NULL));
CREATE UNIQUE INDEX recommendations_one_pending_idx ON recommendations (portfolio_id) WHERE status = 'pending';
```
</details>

#### `recommendation_weights`
Önerideki her varlığın dünkü ve önerilen ağırlığı.  
**İsterler:** FR-053, FR-054, FR-056, FR-111

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `recommendation_id` | uuid | PK · FK → `recommendations` · zorunlu | Öneri |
| `asset_id` | smallint | PK · FK → `assets` · zorunlu | Varlık |
| `prev_weight` | numeric(5,2) | zorunlu · `prev_weight BETWEEN 0 AND 100` | Dünkü ağırlık (%) (FR-056) |
| `weight` | numeric(5,2) | zorunlu · `weight BETWEEN 0 AND 40` | Önerilen ağırlık; tek varlık ≤ %40 (FR-053) |
| `seed_std` | numeric(5,2) |  | 5 seed arasındaki standart sapma (FR-054) |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX recommendation_weights_asset_idx ON recommendation_weights (asset_id);
```
</details>

#### `recommendation_variants`
Aynı günün temkinli / dengeli / cesur halleri (kaydırıcı için).  
**İsterler:** FR-135, FR-136 (⚪ Could)

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `recommendation_id` | uuid | PK · FK → `recommendations` · zorunlu | Ana öneri |
| `risk_profile` | text | PK · zorunlu · `temkinli,dengeli,cesur` | Profil |
| `weights` | jsonb | zorunlu | Ağırlıklar {"THYAO": 8, …} |
| `volatility` | numeric(6,3) |  | Tahmini volatilite |

#### `rebalances`
Uygulanan (ya da düzenlenerek uygulanan) her öneri ve serbest al/sat.  
**İsterler:** FR-033 – 036, FR-127 – 129

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `portfolio_id` | uuid | FK → `portfolios` · zorunlu | Portföy |
| `recommendation_id` | uuid | FK → `recommendations` | Kaynak öneri; serbest al/satta boş (FR-129) |
| `kind` | text | zorunlu · `applied,edited,manual` | Aynen / düzenlenerek / serbest |
| `confirmed_at` | timestamptz | zorunlu · varsayılan `now()` | Kullanıcı onayı (FR-034) |
| `executed_on` | date | zorunlu | Gerçekleşme günü = bir sonraki işlem günü (t+1) (FR-035) |
| `old_weights` | jsonb | zorunlu | Eski ağırlıklar (FR-036) |
| `new_weights` | jsonb | zorunlu | Yeni ağırlıklar (FR-036) |
| `total_cost_try` | numeric(12,2) | zorunlu · varsayılan `0` | Komisyon + kayma + vergi toplamı |
| `value_before_try` | numeric(16,2) | zorunlu | İşlem öncesi portföy değeri |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CHECK ((kind = 'manual') = (recommendation_id IS NULL));
CREATE INDEX rebalances_portfolio_idx ON rebalances (portfolio_id, executed_on DESC);
```
</details>

#### `trades`
Bir uygulamanın içindeki tek tek al / sat emirleri.  
**İsterler:** FR-035, FR-036, FR-051

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `rebalance_id` | uuid | FK → `rebalances` · zorunlu | Ait olduğu uygulama |
| `asset_id` | smallint | FK → `assets` · zorunlu | Varlık |
| `side` | text | zorunlu · `buy,sell` | Al / sat |
| `quantity` | numeric(20,6) | zorunlu · `quantity > 0` | Miktar |
| `price_try` | numeric(18,6) | zorunlu · `price_try > 0` | t+1 kapanış fiyatı (FR-035) |
| `commission_try` | numeric(12,2) | zorunlu · varsayılan `0` | Komisyon (NFR-029) |
| `slippage_try` | numeric(12,2) | zorunlu · varsayılan `0` | Kayma (NFR-029) |
| `tax_try` | numeric(12,2) | zorunlu · varsayılan `0` | Stopaj / BSMV |

#### `orders`
Serbest al / sat emirleri (v1.2). Emir verildiği gün `pending` bekler; verildiği günden **sonraki** ilk gerçek fiyatlı işlem gününün kapanışında gerçekleşir, o anda bir `rebalances` (`kind = manual`) ve bir `trades` satırı oluşur.  
**İsterler:** FR-035, FR-129

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `portfolio_id` | uuid | FK → `portfolios` · zorunlu | Sanal portföy |
| `asset_id` | smallint | FK → `assets` · zorunlu | Varlık (portföy evreninde olmalı) |
| `side` | text | zorunlu · `buy,sell` | Al / sat |
| `amount_try` | numeric(14,2) | `amount_try > 0` · alışta zorunlu | Alışta harcanacak TL (maliyet dahil) |
| `quantity` | numeric(20,6) | `quantity > 0` · satışta zorunlu | Satışta satılacak miktar |
| `status` | text | zorunlu · varsayılan `pending` · `pending,executed,cancelled,rejected` | Durum |
| `order_date` | date | zorunlu | Verildiği gün (İstanbul saati) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Verilme zamanı |
| `executed_on` | date | | Gerçekleştiği işlem günü (t+1) |
| `rebalance_id` | uuid | FK → `rebalances` · `executed` ise zorunlu | Oluşan işlem kaydı |
| `reject_reason` | text | | Reddedildiyse nedeni |
| `closed_at` | timestamptz | | Gerçekleşme / iptal / ret zamanı |

#### `recommendation_outcomes`
1 hafta / 1 ay sonra önerinin sonucu: uygulasaydın ne olurdu?  
**İsterler:** FR-062, FR-130, FR-137

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `recommendation_id` | uuid | PK · FK → `recommendations` · zorunlu | Öneri |
| `horizon` | text | PK · zorunlu · `1w,1m` | Ufuk |
| `rec_return` | numeric(8,5) | zorunlu | Önerilen dağılımın getirisi |
| `prev_return` | numeric(8,5) | zorunlu | Önceki dağılımın getirisi |
| `xu100_return` | numeric(8,5) | zorunlu | XU100 getirisi |
| `computed_at` | timestamptz | zorunlu · varsayılan `now()` | Hesaplanma |

#### `scenarios`
"Ya şöyle yapsaydım" ile kaydedilen kopya senaryolar.  
**İsterler:** FR-077, FR-078

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Sahibi |
| `portfolio_id` | uuid | FK → `portfolios` | Kopyalanan portföy |
| `name` | text | zorunlu | Senaryo adı |
| `weights` | jsonb | zorunlu | Senaryo ağırlıkları |
| `result` | jsonb |  | Son hesaplanan sonuç (getiri, düşüş…) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |


## 9. Araçlar, Bildirim ve Asistan

Backtest önbelleği, alarmlar, bildirimler, AI asistan, raporlar ve eğitim ilerlemesi.

```mermaid
erDiagram
    users |o--o{ backtest_runs : "requested_by"
    users ||--o{ alarms : "user_id"
    assets |o--o{ alarms : "asset_id"
    portfolios |o--o{ alarms : "portfolio_id"
    users ||--o| notification_settings : "user_id"
    users ||--o{ push_devices : "user_id"
    users ||--o{ notifications : "user_id"
    alarms |o--o{ notifications : "alarm_id"
    users ||--o{ assistant_messages : "user_id"
    recommendations |o--o{ assistant_messages : "recommendation_id"
    users ||--o{ reports : "user_id"
    portfolios |o--o{ reports : "portfolio_id"
    users ||--o{ lesson_progress : "user_id"
    backtest_runs {
        uuid id PK
        text params_hash UK
        jsonb params
        uuid requested_by FK
        text status
        jsonb result
        timestamptz created_at
    }
    alarms {
        uuid id PK
        uuid user_id FK
        text kind
        smallint asset_id FK
        uuid portfolio_id FK
        text direction
        numeric threshold
        boolean is_active
    }
    notification_settings {
        uuid user_id PK,FK
        boolean rec_change
        boolean crisis
        boolean personal_alarm
        boolean daily_summary
    }
    push_devices {
        uuid id PK
        uuid user_id FK
        text expo_token UK
        text platform
        timestamptz created_at
    }
    notifications {
        uuid id PK
        uuid user_id FK
        text kind
        text title
        text body
        text deep_link
        uuid alarm_id FK
    }
    assistant_messages {
        uuid id PK
        uuid user_id FK
        uuid recommendation_id FK
        text question
        text answer
        jsonb sources
        boolean refused
    }
    reports {
        uuid id PK
        uuid user_id FK
        uuid portfolio_id FK
        text kind
        date period_start
        date period_end
        text file_uri
    }
    lesson_progress {
        uuid user_id PK,FK
        text lesson_code PK
        boolean quiz_correct
        timestamptz completed_at
    }
    assets {
        ref baska_bolumde
    }
    portfolios {
        ref baska_bolumde
    }
    recommendations {
        ref baska_bolumde
    }
    users {
        ref baska_bolumde
    }
```

### Veri sözlüğü

#### `backtest_runs`
Backtest işleri. Aynı parametreler tekrar istenirse önbellekten döner.  
**İsterler:** FR-072 – 076

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `params_hash` | text | UNIQUE · zorunlu | Parametrelerin özeti; önbellek anahtarı (FR-076) |
| `params` | jsonb | zorunlu | {"start":2018,"end":2025,"assets":[…],"agent":"full","costs":true} |
| `requested_by` | uuid | FK → `users` | İlk isteyen |
| `status` | text | zorunlu · varsayılan `'queued'` · `queued,running,done,failed` | >30 sn sürenler arka planda (FR-075) |
| `result` | jsonb |  | Değer serisi + metrikler (FR-074) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |
| `finished_at` | timestamptz |  | Bitiş |

#### `alarms`
Kişisel alarmlar. Kullanıcı başına en fazla 10 aktif (tetikleyici ile).  
**İsterler:** FR-098 – 100, FR-114

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Sahibi |
| `kind` | text | zorunlu · `price_pct,price_level,portfolio_loss,real_return_negative` | Alarm türü (FR-098) |
| `asset_id` | smallint | FK → `assets` | Fiyat alarmında varlık |
| `portfolio_id` | uuid | FK → `portfolios` | Portföy alarmında portföy |
| `direction` | text | `above,below` | Yukarı / aşağı |
| `threshold` | numeric(14,4) |  | Eşik (yüzde ya da seviye) |
| `is_active` | boolean | zorunlu · varsayılan `true` | Duraklatılabilir (FR-099) |
| `last_triggered_at` | timestamptz |  | 24 saatte en fazla bir kez (FR-100) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CHECK ((kind LIKE 'price%') = (asset_id IS NOT NULL));
CHECK (kind = 'real_return_negative' OR threshold IS NOT NULL);
CREATE INDEX alarms_active_idx ON alarms (user_id) WHERE is_active;
```
</details>

#### `notification_settings`
Bildirim tercihleri ve sessiz saatler (kullanıcı başına bir satır).  
**İsterler:** FR-096, FR-097, FR-113

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `user_id` | uuid | PK · FK → `users` · zorunlu | Kullanıcı |
| `rec_change` | boolean | zorunlu · varsayılan `true` | Öneri değişikliği |
| `crisis` | boolean | zorunlu · varsayılan `true` | Kriz alarmı |
| `personal_alarm` | boolean | zorunlu · varsayılan `true` | Kişisel alarmlar |
| `daily_summary` | boolean | zorunlu · varsayılan `true` | Günlük özet 09:00 (FR-116) |
| `weekly_email` | boolean | zorunlu · varsayılan `false` | Haftalık e-posta (FR-117) |
| `quiet_start` | time | zorunlu · varsayılan `'22:00'` | Sessiz saat başı (FR-097) |
| `quiet_end` | time | zorunlu · varsayılan `'08:00'` | Sessiz saat sonu |
| `rec_threshold_pct` | numeric(4,1) | zorunlu · varsayılan `10` · `rec_threshold_pct BETWEEN 1 AND 50` | Öneri bildirimi eşiği (FR-113) |

#### `push_devices`
Push bildirimi için cihaz token’ları.  
**İsterler:** FR-096

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Kullanıcı |
| `expo_token` | text | UNIQUE · zorunlu | Expo push token |
| `platform` | text | zorunlu · `android,ios` | Platform |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

#### `notifications`
Gönderilen bildirimler; 90 gün saklanır.  
**İsterler:** FR-097, FR-101, FR-113 – 117

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Alıcı |
| `kind` | text | zorunlu · `rec_change,crisis,alarm,daily_summary,weekly_email,backtest_done,system` | Tür |
| `title` | text | zorunlu | Başlık |
| `body` | text | zorunlu | Metin |
| `deep_link` | text |  | Dokununca açılacak ekran (ör. /oneri/…) (FR-101) |
| `alarm_id` | uuid | FK → `alarms` | Alarm bildirimi ise kaynağı |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |
| `send_after` | timestamptz | zorunlu · varsayılan `now()` | Sessiz saatteyse ertelenmiş gönderim zamanı (FR-097) |
| `sent_at` | timestamptz |  | Gönderildi |
| `read_at` | timestamptz |  | Okundu (FR-101) |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_queue_idx ON notifications (send_after) WHERE sent_at IS NULL;
```
</details>

#### `assistant_messages`
AI asistan soru-cevapları ve hazır sorular. Günlük 20 soru sınırı buradan sayılır.  
**İsterler:** FR-064 – 067, FR-132 · NFR-021

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Soran |
| `recommendation_id` | uuid | FK → `recommendations` | Bağlam olan öneri (FR-065) |
| `question` | text | zorunlu · `length(question) <= 300` | Soru |
| `answer` | text |  | Cevap |
| `sources` | jsonb |  | Cevapta kullanılan veriler (FR-065) |
| `refused` | boolean | zorunlu · varsayılan `false` | Al/sat talimatı istendi, reddedildi (FR-066) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE INDEX assistant_daily_idx ON assistant_messages (user_id, created_at);
```
</details>

#### `reports`
Üretilen raporlar ve dışa aktarımlar (dosyalar nesne depolamada).  
**İsterler:** FR-012, FR-051, FR-052, FR-117

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | uuid | PK · zorunlu · varsayılan `gen_random_uuid()` | Birincil anahtar |
| `user_id` | uuid | FK → `users` · zorunlu | Sahibi |
| `portfolio_id` | uuid | FK → `portfolios` | Portföy |
| `kind` | text | zorunlu · `monthly_pdf,weekly_email,export_csv,export_xlsx,export_json` | Tür; JSON = kişisel veri indirme (FR-012) |
| `period_start` | date |  | Dönem başı |
| `period_end` | date |  | Dönem sonu |
| `file_uri` | text |  | Dosya yeri |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

#### `lesson_progress`
Eğitim kartları ve mini test sonuçları (kart içerikleri yapılandırma dosyasında).  
**İsterler:** FR-086, FR-087

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `user_id` | uuid | PK · FK → `users` · zorunlu | Kullanıcı |
| `lesson_code` | text | PK · zorunlu | Kart kodu (ör. enflasyon_101) |
| `quiz_correct` | boolean |  | Mini test doğru mu |
| `completed_at` | timestamptz | zorunlu · varsayılan `now()` | Tamamlanma |


### Model ve Yönetim

Model sürümleri, canlı izleme, yeniden eğitim, ajan laboratuvarı sonuçları ve değiştirilemez denetim kaydı. Admin ekranı bu tabloları okur.

```mermaid
erDiagram
    model_versions ||--o{ model_monitoring : "model_version_id"
    users |o--o{ retrain_jobs : "requested_by"
    model_versions |o--o{ retrain_jobs : "result_model_id"
    model_versions {
        int id PK
        text semver UK
        text mlflow_run_id
        text artifact_uri
        jsonb config
        jsonb metrics
    }
    model_monitoring {
        date day PK
        int model_version_id PK,FK
        numeric rolling_sharpe_20
        numeric psi
        boolean alert
    }
    retrain_jobs {
        int id PK
        text trigger
        uuid requested_by FK
        text status
        int result_model_id FK
        timestamptz created_at
        timestamptz finished_at
    }
    lab_results {
        int id PK
        jsonb config
        text period
        jsonb metrics_mean
        jsonb metrics_std
    }
    audit_log {
        bigint id PK
        uuid actor_id
        text action
        text target
        jsonb details
    }
    users {
        ref baska_bolumde
    }
```

#### Veri sözlüğü

#### `model_versions`
Yayına alınan / aday model sürümleri. Model dosyası MLflow’da, burada sadece kaydı var.  
**İsterler:** FR-061, FR-095, FR-123, FR-124 · NFR-051, NFR-062

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | serial | PK · zorunlu | Birincil anahtar |
| `semver` | text | UNIQUE · zorunlu · `semver ~ '^v[0-9]+\.[0-9]+(\.[0-9]+)?$'` | Sürüm (v1.3.0) (NFR-051) |
| `mlflow_run_id` | text | zorunlu | MLflow deney kimliği |
| `artifact_uri` | text | zorunlu | ONNX dosyasının yeri (DB dışında, NFR-062) |
| `config` | jsonb | zorunlu | {"algo":"PPO","ssl":true,"head":"KAN","seeds":5} |
| `metrics` | jsonb | zorunlu | Test metrikleri (Sharpe, Sortino, MDD…) ortalama ± std |
| `trained_at` | timestamptz | zorunlu | Eğitim tarihi (FR-095) |
| `data_until` | date | zorunlu | Gördüğü son veri günü (FR-095) |
| `status` | text | zorunlu · varsayılan `'candidate'` · `candidate,live,retired,rejected` | Durum; baseline’ı geçemeyen rejected (NFR-032) |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

<details><summary>Tablo kısıtları ve indeksler</summary>

```sql
CREATE UNIQUE INDEX model_versions_one_live_idx ON model_versions ((true)) WHERE status = 'live';
```
</details>

#### `model_monitoring`
Canlı modelin günlük sağlık ölçümleri.  
**İsterler:** FR-118, FR-119, FR-121

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `day` | date | PK · zorunlu | Gün |
| `model_version_id` | integer | PK · FK → `model_versions` · zorunlu | Model |
| `rolling_sharpe_20` | numeric(7,4) |  | Kayan 20 günlük Sharpe |
| `psi` | numeric(7,4) |  | Girdi dağılım değişimi (PSI) |
| `alert` | boolean | zorunlu · varsayılan `false` | PSI > 0,25 ya da Sharpe < 0 (FR-119) |

#### `retrain_jobs`
Yeniden eğitim işleri.  
**İsterler:** FR-122

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | serial | PK · zorunlu | Birincil anahtar |
| `trigger` | text | zorunlu · `manual,monthly,drift` | Neden başladı |
| `requested_by` | uuid | FK → `users` | Elle başlattıysa admin |
| `status` | text | zorunlu · varsayılan `'queued'` · `queued,running,done,failed` | Durum |
| `result_model_id` | integer | FK → `model_versions` | Üretilen aday model |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |
| `finished_at` | timestamptz |  | Bitiş |

#### `lab_results`
Ajan laboratuvarı deney sonuçları (MLflow’dan özet).  
**İsterler:** FR-081 – 083

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | serial | PK · zorunlu | Birincil anahtar |
| `config` | jsonb | zorunlu | {"algo":"SAC","ssl":false,"head":"MLP"} |
| `period` | text | zorunlu · `test,covid_2020,fx_2021,inflation_2022,election_2023` | Dönem (FR-082) |
| `metrics_mean` | jsonb | zorunlu | 5 seed ortalaması |
| `metrics_std` | jsonb | zorunlu | 5 seed standart sapması |
| `mlflow_run_ids` | text[] | zorunlu | Kaynak deneyler |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |

#### `audit_log`
Admin işlemlerinin değiştirilemez kaydı. Uygulama kullanıcısının sadece INSERT yetkisi var.  
**İsterler:** FR-126

| Kolon | Tip | Anahtar / Kısıt | Açıklama |
|---|---|---|---|
| `id` | bigserial | PK · zorunlu | Birincil anahtar |
| `actor_id` | uuid |  | Kim (bilerek FK yok: kullanıcı silinse de kayıt değişmeden kalır) |
| `action` | text | zorunlu | Ne yaptı (retrain, rollback, …) |
| `target` | text |  | Neye (ör. model v1.3.0) |
| `details` | jsonb |  | Ayrıntı |
| `created_at` | timestamptz | zorunlu · varsayılan `now()` | Oluşturulma zamanı |


## 10. Kurallar ve testleri

Aşağıdaki kurallar veritabanı seviyesinde uygulanır. Her biri PostgreSQL 16 üzerinde örnek veriyle denenmiş, beklenen sonuç alınmıştır.

| # | Kural | Nasıl? | Test sonucu | İster |
|---|---|---|---|---|
| 1 | Aynı e-posta/telefonla ikinci hesap açılamaz | `UNIQUE (email_hash)`, `UNIQUE (phone_hash)` | ✅ ikinci kayıt reddedildi | FR-001 |
| 2 | Sanal portföy en az 1.000 TL ile açılır | `CHECK (initial_capital >= 1000)` | ✅ 500 TL reddedildi | FR-029 |
| 3 | Aynı anda tek canlı model | kısmi `UNIQUE` indeks `WHERE status = 'live'` | ✅ ikinci canlı model reddedildi | FR-123 |
| 4 | Tek varlık en fazla %40 | `CHECK (weight BETWEEN 0 AND 40)` | ✅ %45 reddedildi | FR-053, FR-111 |
| 5 | Ağırlık toplamı %100 | ertelenmiş tetikleyici (`COMMIT` anında kontrol) | ✅ toplam %80 olan öneri hiç kaydedilmedi | FR-053 |
| 6 | Portföyde aynı anda en fazla bir bekleyen öneri; yenisi gelince eskisi "süresi doldu" | kısmi `UNIQUE` indeks + `BEFORE INSERT` tetikleyici | ✅ eski öneri `expired` oldu | FR-131 |
| 7 | Reddetme sebebi sadece reddedilen öneride | `CHECK (reject_reason IS NULL OR status = 'rejected')` | ✅ bekleyen öneriye sebep yazılamadı | FR-130 |
| 8 | Kullanıcı başına en fazla 10 aktif alarm | `BEFORE INSERT/UPDATE` tetikleyici | ✅ 11. alarm reddedildi | FR-099 |
| 9 | Denetim kaydı değiştirilemez, silinemez | `BEFORE UPDATE OR DELETE` tetikleyici | ✅ silme reddedildi | FR-126 |
| 10 | Hesap silinince tüm kişisel veri gider, denetim kaydı kalır | `ON DELETE CASCADE`; `audit_log.actor_id` FK'sız | ✅ portföy, öneri, alarm 0; audit 1 | FR-013 |

**Uygulama katmanında kalan kurallar** (veritabanında ifade etmek ya pahalı ya da gereksiz):
- Portföy evreninde en az 2 varlık (FR-029): oluşturma işlemi tek transaction'da yapılır; servis kontrol eder.
- Kodu tekrar gönderme 60 sn sınırı ve 5 hatalı denemede 15 dk kilit (FR-008, FR-009): `verification_codes.sent_at` ve `users.locked_until` ile servis kontrol eder.
- Asistan günlük 20 soru (FR-067): `assistant_messages` üzerinde `(user_id, created_at)` indeksiyle sayılır.
- Alarm 24 saatte bir kez (FR-100): `alarms.last_triggered_at` ile bildirim motoru kontrol eder.

## 11. Saklama süreleri ve silme

| Veri | Süre | Nasıl? | İster |
|---|---|---|---|
| Silinen hesabın verisi | Talepten sonra en fazla 30 gün (yedekler dahil) | `status = 'deleting'` → gece işi `DELETE FROM users` (CASCADE) | FR-013, NFR-019 |
| Bildirimler | 90 gün | Gece işi `created_at < now() - 90 gün` olanları siler | FR-101 |
| Doğrulama kodları | 1 gün | Süresi dolan kodlar gece temizlenir | FR-008 |
| Süresi dolan oturumlar | 30 gün | `expires_at` geçenler temizlenir | NFR-011 |
| Piyasa verisi, öneriler, model kayıtları | Süresiz | Backtest ve karar geçmişi için gerekli | FR-061, FR-073 |
| Denetim kaydı | Süresiz | Değiştirilemez | FR-126 |
| Veritabanı yedekleri | 30 gün | Günlük otomatik `pg_dump` | NFR-059 |

## 12. İster → tablo izlenebilirliği

Şemanın karşıladığı **125 fonksiyonel** ve **13 fonksiyonel olmayan** ister. Listede olmayan fonksiyonel isterler ya mevcut tablolardan **hesaplanır** (risk metrikleri FR-043–046, simülasyon FR-069–071, stres testi FR-079–080, masraf FR-084–085, sağlık skoru FR-025) ya da **yapılandırma dosyasından** okunur (sözlük FR-088). FR-133/134 (tahmin oyunu) kapsamdan çıkarıldığı için şemada yoktur.

<details><summary>Tabloyu aç</summary>

| İster | Tablolar |
|---|---|
| FR-001 | `users` |
| FR-002 | `users` |
| FR-003 | `users`, `verification_codes` |
| FR-004 | `users`, `verification_codes` |
| FR-005 | `users`, `consent_documents`, `user_consents` |
| FR-006 | `users` |
| FR-007 | `users`, `verification_codes`, `sessions` |
| FR-008 | `users`, `verification_codes` |
| FR-009 | `users` |
| FR-010 | `users`, `sessions` |
| FR-011 | `verification_codes`, `sessions` |
| FR-012 | `reports` |
| FR-013 | `users` |
| FR-014 | `users` |
| FR-015 | `risk_assessments` |
| FR-016 | `users`, `risk_assessments` |
| FR-017 | `users` |
| FR-018 | `risk_assessments` |
| FR-019 | `goals` |
| FR-020 | `consent_documents`, `user_consents`, `goals` |
| FR-021 | `goals`, `assistant_messages` |
| FR-022 | `budget_entries` |
| FR-023 | `budget_entries`, `prices_daily` |
| FR-024 | `prices_daily`, `macro_values` |
| FR-026 | `budget_entries`, `data_quality_issues` |
| FR-027 | `recurring_reminders`, `macro_values` |
| FR-028 | `assets`, `index_memberships`, `portfolios`, `portfolio_universe` |
| FR-029 | `portfolios`, `portfolio_universe` |
| FR-030 | `portfolios` |
| FR-031 | `cash_movements` |
| FR-032 | `portfolios`, `cash_movements` |
| FR-033 | `rebalances` |
| FR-034 | `rebalances` |
| FR-035 | `rebalances`, `trades`, `orders` |
| FR-036 | `rebalances`, `trades` |
| FR-037 | `assets`, `portfolios`, `holdings` |
| FR-038 | `prices_daily`, `holdings` |
| FR-039 | `portfolios` |
| FR-040 | `portfolio_snapshots` |
| FR-041 | `portfolio_snapshots` |
| FR-042 | `portfolio_snapshots` |
| FR-043 | `portfolio_snapshots` |
| FR-045 | `assets` |
| FR-047 | `portfolio_snapshots` |
| FR-048 | `favorites` |
| FR-049 | `assets` |
| FR-050 | `notes` |
| FR-051 | `model_versions`, `trades`, `reports` |
| FR-052 | `reports` |
| FR-053 | `recommendations`, `recommendation_weights` |
| FR-054 | `recommendations`, `recommendation_weights` |
| FR-055 | `recommendations` |
| FR-056 | `recommendations`, `recommendation_weights` |
| FR-057 | `recommendations` |
| FR-058 | `recommendations` |
| FR-059 | `recommendations` |
| FR-060 | `recommendations` |
| FR-061 | `model_versions`, `recommendations` |
| FR-062 | `model_versions`, `recommendations`, `recommendation_outcomes` |
| FR-063 | `recommendations` |
| FR-064 | `assistant_messages` |
| FR-065 | `assistant_messages` |
| FR-066 | `assistant_messages` |
| FR-067 | `assistant_messages` |
| FR-068 | `recommendations` |
| FR-072 | `backtest_runs` |
| FR-073 | `index_memberships`, `backtest_runs` |
| FR-074 | `backtest_runs` |
| FR-075 | `backtest_runs` |
| FR-076 | `backtest_runs` |
| FR-077 | `scenarios` |
| FR-078 | `scenarios` |
| FR-081 | `lab_results` |
| FR-082 | `lab_results` |
| FR-083 | `lab_results` |
| FR-084 | `assets` |
| FR-086 | `lesson_progress` |
| FR-087 | `lesson_progress` |
| FR-089 | `economic_events` |
| FR-090 | `economic_events` |
| FR-091 | `fetch_runs` |
| FR-092 | `fetch_runs` |
| FR-093 | `data_quality_issues` |
| FR-094 | `prices_daily` |
| FR-095 | `model_versions` |
| FR-096 | `notification_settings`, `push_devices` |
| FR-097 | `notification_settings`, `notifications` |
| FR-098 | `alarms` |
| FR-099 | `alarms` |
| FR-100 | `alarms` |
| FR-101 | `notifications` |
| FR-102 | `fetch_runs` |
| FR-103 | `assets`, `prices_daily`, `macro_series` |
| FR-104 | `fetch_runs` |
| FR-105 | `prices_daily`, `data_quality_issues` |
| FR-106 | `index_memberships`, `macro_values` |
| FR-107 | `news_items`, `sentiment_daily` |
| FR-108 | `sentiment_daily` |
| FR-109 | `recommendations` |
| FR-110 | `recommendations` |
| FR-111 | `recommendations`, `recommendation_weights` |
| FR-112 | `recommendations` |
| FR-113 | `recommendations`, `notification_settings`, `notifications` |
| FR-114 | `alarms`, `notifications` |
| FR-115 | `macro_series`, `crisis_alerts`, `notifications` |
| FR-116 | `notifications` |
| FR-117 | `notifications`, `reports` |
| FR-118 | `model_monitoring` |
| FR-119 | `model_monitoring` |
| FR-120 | `users` |
| FR-121 | `model_monitoring` |
| FR-122 | `retrain_jobs` |
| FR-123 | `model_versions` |
| FR-124 | `model_versions` |
| FR-125 | `fetch_runs` |
| FR-126 | `audit_log` |
| FR-127 | `rebalances` |
| FR-128 | `rebalances` |
| FR-129 | `rebalances`, `orders` |
| FR-130 | `recommendations`, `recommendation_outcomes` |
| FR-131 | `recommendations` |
| FR-132 | `assistant_messages` |
| FR-135 | `recommendation_variants` |
| FR-136 | `recommendation_variants` |
| FR-137 | `recommendation_outcomes` |
| NFR-009 | `users` |
| NFR-011 | `sessions` |
| NFR-016 | `users` |
| NFR-017 | `users` |
| NFR-020 | `consent_documents`, `user_consents` |
| NFR-021 | `assistant_messages` |
| NFR-023 | `prices_daily` |
| NFR-024 | `prices_daily`, `macro_values` |
| NFR-026 | `data_quality_issues` |
| NFR-027 | `macro_values` |
| NFR-028 | `index_memberships` |
| NFR-051 | `model_versions` |
| NFR-062 | `model_versions` |

</details>

## 13. Kurulum

```bash
createdb portfoyai
psql -d portfoyai -v ON_ERROR_STOP=1 -f docs/database/schema.sql
```

Şema tek bir transaction içinde kurulur; bir hata olursa hiçbir tablo oluşmaz.

**Var olan veritabanını güncellemek** (ör. v1.1 → v1.2): `backend/` klasöründe `python -m app.sema_guncelle`. Göç dosyaları [gocler/](gocler/) klasöründedir; her biri yalnız bir kez uygulanır.

Kuralları ([§ 10](#10-kurallar-ve-testleri)) kendin denemek için boş bir test veritabanında:

```bash
createdb portfoyai_test
psql -d portfoyai_test -f docs/database/schema.sql
psql -d portfoyai_test -f docs/database/schema_test.sql
``` İlerleyen haftalarda değişiklikler Alembic migration'ları ile yönetilecektir.
