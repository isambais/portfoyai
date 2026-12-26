-- ═══════════════════════════════════════════════════════════════════
-- PortföyAI · Veritabanı şeması · PostgreSQL 16
-- Sürüm 1.19 · Hafta 5 · Ayrıntılı açıklama: veritabani_semasi.md
-- v1.1: assets.asset_type'a İP3 evrenindeki silver, commodity, crypto eklendi
-- v1.7: kart tasarımlarına 'sanal' eklendi
-- v1.11: recommendations.edited_weights (düzenleyerek uygula), recommendation_variants.expected_return
-- v1.13: simulation_runs (simülatör son denemeleri)
-- v1.14: dividends (hisse temettü geçmişi)
-- v1.15: recurring_orders, conditional_orders, dividend_payments; portfolios.dividend_mode/since
-- v1.16: cash_movements transfer_in/out + other_portfolio_id; gifts
-- v1.17: tracked_accounts (Gerçek hesaplarım)
-- v1.18: user_avatars (profil görseli)
-- v1.19: user_privacy (gizlilik tercihleri)
-- v1.12: whatif_trials ("Ya şöyle yapsaydım?" denemeleri)
-- v1.8: risk_assessments.details (test özeti) eklendi
-- v1.9: goal_movements (hedef hareketleri) ve goals.auto_* (otomatik aylık birikim) eklendi
-- v1.10: notifications.kind 'goal', notification_settings.goal_reminder, goals.completed_at eklendi
-- v1.6: virtual_cards.network (kart tipi: visa / mastercard / troy; yalnız görünüm)
-- v1.5: virtual_cards'a tasarım, kullanıma açık/kapalı, aylık limit ve yeni renkler
-- v1.4: virtual_cards tablosu ve cash_movements.card_id (Cüzdan → Kartlarım; gerçek kart değil)
-- v1.2: orders tablosu (serbest al/sat emirleri, t+1 kapanışta gerçekleşir; FR-129)
-- v1.3: portfolios.auto_topup_since (otomatik para ekleme planının başladığı gün; FR-032)
-- Bu dosyayı değiştirirken veritabani_semasi.md içindeki ER diyagramını
-- ve veri sözlüğünü de güncelleyin. Kurallar: schema_test.sql
-- ═══════════════════════════════════════════════════════════════════

BEGIN;


-- ───────────── 1. Hesap ve Güvenlik ─────────────

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  email_enc bytea NOT NULL,
  email_hash bytea NOT NULL UNIQUE,
  phone_enc bytea NOT NULL,
  phone_hash bytea NOT NULL UNIQUE,
  password_hash text NOT NULL,
  email_verified_at timestamptz,
  phone_verified_at timestamptz,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user','admin')),
  risk_profile text NOT NULL DEFAULT 'dengeli' CHECK (risk_profile IN ('temkinli','dengeli','cesur')),
  language text NOT NULL DEFAULT 'tr' CHECK (language IN ('tr','en','ar')),
  theme text NOT NULL DEFAULT 'system' CHECK (theme IN ('light','dark','system')),
  failed_logins smallint NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
  locked_until timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','deleting')),
  deletion_requested_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE users IS 'Uygulama kullanıcısı. E-posta ve telefon şifreli saklanır; arama için ayrıca tek yönlü özet (hash) tutulur. [FR-001 – 010, FR-013, FR-014, FR-017, FR-120 · NFR-009, NFR-016, NFR-017]';
COMMENT ON COLUMN users.id IS 'Birincil anahtar';
COMMENT ON COLUMN users.full_name IS 'Ad soyad';
COMMENT ON COLUMN users.email_enc IS 'E-posta, AES-256-GCM ile şifreli (NFR-017)';
COMMENT ON COLUMN users.email_hash IS 'Normalize e-postanın HMAC-SHA256 özeti; girişte arama ve tekillik için (FR-001)';
COMMENT ON COLUMN users.phone_enc IS 'Telefon, şifreli (NFR-017)';
COMMENT ON COLUMN users.phone_hash IS 'Telefonun HMAC özeti (FR-001)';
COMMENT ON COLUMN users.password_hash IS 'bcrypt özeti; açık şifre asla saklanmaz (NFR-009)';
COMMENT ON COLUMN users.email_verified_at IS 'E-posta doğrulama zamanı; boşsa hesap aktif değil (FR-003)';
COMMENT ON COLUMN users.phone_verified_at IS 'Telefon doğrulama zamanı; sonradan da yapılabilir (FR-004)';
COMMENT ON COLUMN users.role IS 'Yetki rolü (FR-120, NFR-012)';
COMMENT ON COLUMN users.risk_profile IS 'Geçerli risk profili; test çözülmediyse dengeli (FR-017)';
COMMENT ON COLUMN users.language IS 'Arayüz dili (FR-014)';
COMMENT ON COLUMN users.theme IS 'Tema (FR-014)';
COMMENT ON COLUMN users.failed_logins IS 'Art arda hatalı giriş sayısı (FR-009)';
COMMENT ON COLUMN users.locked_until IS '5 hatadan sonra 15 dk kilit bitişi (FR-009)';
COMMENT ON COLUMN users.status IS 'pending: doğrulanmadı · deleting: silme talebi verildi';
COMMENT ON COLUMN users.deletion_requested_at IS 'Hesap silme talebi; 30 gün içinde tamamen silinir (FR-013, NFR-019)';
COMMENT ON COLUMN users.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN users.updated_at IS 'Son güncelleme';
CREATE INDEX users_deleting_idx ON users (deletion_requested_at) WHERE status = 'deleting';

CREATE TABLE verification_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email','sms')),
  purpose text NOT NULL CHECK (purpose IN ('register','login','reset','contact_change')),
  code_hash text NOT NULL,
  attempts smallint NOT NULL DEFAULT 0,
  sent_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  CHECK (expires_at > sent_at)
);
COMMENT ON TABLE verification_codes IS 'E-posta / SMS ile gönderilen 6 haneli tek kullanımlık kodlar. [FR-003, FR-004, FR-007, FR-008, FR-011]';
COMMENT ON COLUMN verification_codes.id IS 'Birincil anahtar';
COMMENT ON COLUMN verification_codes.user_id IS 'Kodun sahibi';
COMMENT ON COLUMN verification_codes.channel IS 'Gönderim kanalı';
COMMENT ON COLUMN verification_codes.purpose IS 'Kodun amacı';
COMMENT ON COLUMN verification_codes.code_hash IS 'Kodun özeti; kod açık saklanmaz';
COMMENT ON COLUMN verification_codes.attempts IS 'Bu koda yapılan hatalı deneme sayısı';
COMMENT ON COLUMN verification_codes.sent_at IS 'Gönderim zamanı; 60 sn dolmadan yenisi gönderilmez (FR-008)';
COMMENT ON COLUMN verification_codes.expires_at IS 'sent_at + 5 dakika (FR-008)';
COMMENT ON COLUMN verification_codes.used_at IS 'Kullanıldıysa zamanı; ikinci kez kullanılamaz (FR-008)';
CREATE INDEX verification_codes_lookup_idx ON verification_codes (user_id, purpose, channel, sent_at DESC);

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash text NOT NULL UNIQUE,
  device_label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
COMMENT ON TABLE sessions IS 'Oturumlar. Kısa ömürlü erişim token’ı (JWT) burada tutulmaz; sadece yenileme token’ının özeti tutulur. [FR-007, FR-010 · NFR-011]';
COMMENT ON COLUMN sessions.id IS 'Birincil anahtar';
COMMENT ON COLUMN sessions.user_id IS 'Oturum sahibi';
COMMENT ON COLUMN sessions.refresh_token_hash IS 'Yenileme token’ının özeti';
COMMENT ON COLUMN sessions.device_label IS 'Cihaz adı (ör. "Android · Pixel 7")';
COMMENT ON COLUMN sessions.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN sessions.expires_at IS 'Bitiş; sonrası 401 → giriş ekranı (FR-010)';
COMMENT ON COLUMN sessions.revoked_at IS 'Çıkış veya şifre değişikliğinde iptal (FR-011)';
CREATE INDEX sessions_user_idx ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE consent_documents (
  id smallserial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('kvkk','disclaimer')),
  version text NOT NULL,
  body_sha256 text NOT NULL,
  published_at timestamptz NOT NULL,
  UNIQUE (kind, version)
);
COMMENT ON TABLE consent_documents IS 'KVKK aydınlatma metni ve "yatırım tavsiyesi değildir" metninin sürümleri. [FR-005 · NFR-020]';
COMMENT ON COLUMN consent_documents.id IS 'Birincil anahtar';
COMMENT ON COLUMN consent_documents.kind IS 'Metin türü';
COMMENT ON COLUMN consent_documents.version IS 'Sürüm (ör. v1.3)';
COMMENT ON COLUMN consent_documents.body_sha256 IS 'Metnin özeti; hangi metnin onaylandığını kanıtlar';
COMMENT ON COLUMN consent_documents.published_at IS 'Yayın zamanı; en yenisi geçerlidir';

CREATE TABLE user_consents (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  document_id smallint NOT NULL REFERENCES consent_documents(id),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, document_id)
);
COMMENT ON TABLE user_consents IS 'Kullanıcının hangi metin sürümünü ne zaman onayladığı. Yeni sürüm yayınlanınca girişte yeniden onay istenir. [FR-005 · NFR-020]';
COMMENT ON COLUMN user_consents.user_id IS 'Onaylayan';
COMMENT ON COLUMN user_consents.document_id IS 'Onaylanan metin sürümü';
COMMENT ON COLUMN user_consents.accepted_at IS 'Onay zamanı';

CREATE TABLE risk_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers jsonb NOT NULL,
  score smallint NOT NULL CHECK (score BETWEEN 6 AND 18),
  profile text NOT NULL CHECK (profile IN ('temkinli','dengeli','cesur')),
  risk_lambda numeric(4,2) NOT NULL CHECK (risk_lambda > 0),
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE risk_assessments IS 'Risk profili testinin her çözülüşü. Eski öneriler değişmesin diye geçmiş saklanır. [FR-015, FR-016, FR-018]';
COMMENT ON COLUMN risk_assessments.id IS 'Birincil anahtar';
COMMENT ON COLUMN risk_assessments.user_id IS 'Testi çözen';
COMMENT ON COLUMN risk_assessments.answers IS '6 sorunun cevapları (soru no → seçenek)';
COMMENT ON COLUMN risk_assessments.score IS 'Toplam puan (6 soru × 1–3)';
COMMENT ON COLUMN risk_assessments.profile IS 'Sonuç profili';
COMMENT ON COLUMN risk_assessments.risk_lambda IS 'Modelin kullandığı risk katsayısı λ (FR-016)';
COMMENT ON COLUMN risk_assessments.details IS 'Özet: {kaynak: ai|sabit, cevaplar: [{soru, cevap}]} (v1.8, eski kayıtlarda boş)';
COMMENT ON COLUMN risk_assessments.created_at IS 'Oluşturulma zamanı';
CREATE INDEX risk_assessments_user_idx ON risk_assessments (user_id, created_at DESC);

-- ───────────── 2. Kişisel Plan ─────────────

CREATE TABLE goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  category text NOT NULL DEFAULT 'diger' CHECK (category IN ('ev','araba','egitim','tatil','acil','diger')),
  target_amount numeric(14,2) NOT NULL CHECK (target_amount > 0),
  target_date date NOT NULL,
  current_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  portfolio_id uuid,
  auto_amount numeric(14,2) CHECK (auto_amount > 0),
  auto_day smallint CHECK (auto_day BETWEEN 1 AND 28),
  auto_next date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE goals IS 'Finansal hedefler (ev, araba, acil durum fonu…). [FR-019 – 021]';
COMMENT ON COLUMN goals.id IS 'Birincil anahtar';
COMMENT ON COLUMN goals.user_id IS 'Hedefin sahibi';
COMMENT ON COLUMN goals.name IS 'Hedef adı';
COMMENT ON COLUMN goals.category IS 'Simge / renk için kategori';
COMMENT ON COLUMN goals.target_amount IS 'Hedef tutar (bugünkü TL)';
COMMENT ON COLUMN goals.target_date IS 'Hedef tarihi';
COMMENT ON COLUMN goals.current_amount IS 'Mevcut birikim';
COMMENT ON COLUMN goals.portfolio_id IS 'İsteğe bağlı bağlı portföy (FK aşağıda)';
COMMENT ON COLUMN goals.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN goals.auto_amount IS 'Otomatik aylık birikim tutarı (boşsa kapalı) (v1.9)';
COMMENT ON COLUMN goals.auto_day IS 'Otomatik birikimin ayın kaçında ekleneceği (1–28)';
COMMENT ON COLUMN goals.auto_next IS 'Bir sonraki otomatik birikim günü';
COMMENT ON COLUMN goals.completed_at IS 'Hedefe ilk ulaşıldığı an; birikim hedefin altına düşerse boşalır (v1.10)';
COMMENT ON COLUMN goals.updated_at IS 'Son güncelleme';

CREATE TABLE goal_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  amount numeric(14,2) NOT NULL CHECK (amount <> 0),
  kind text NOT NULL CHECK (kind IN ('baslangic','ekleme','cekme','otomatik','duzeltme')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE goal_movements IS 'Hedefe eklenen / çekilen her tutar (v1.9). Artı = ekleme, eksi = çekme.';
COMMENT ON COLUMN goal_movements.id IS 'Birincil anahtar';
COMMENT ON COLUMN goal_movements.goal_id IS 'Hangi hedef';
COMMENT ON COLUMN goal_movements.amount IS 'Tutar (TL); eksi değer çekme demektir';
COMMENT ON COLUMN goal_movements.kind IS 'baslangic: hedef açılırken girilen birikim · ekleme / cekme: elle · otomatik: aylık otomatik birikim · duzeltme: düzenle ekranında birikim değiştirildi';
COMMENT ON COLUMN goal_movements.created_at IS 'Hareket zamanı';
CREATE INDEX goal_movements_goal_idx ON goal_movements (goal_id, created_at DESC);

CREATE TABLE whatif_trials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  weights jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE whatif_trials IS '"Ya şöyle yapsaydım?" ekranında kaydedilen deneme dağılımları (v1.12, FR-078). Gerçek portföyü değiştirmez.';
COMMENT ON COLUMN whatif_trials.id IS 'Birincil anahtar';
COMMENT ON COLUMN whatif_trials.user_id IS 'Denemeyi kaydeden kullanıcı';
COMMENT ON COLUMN whatif_trials.name IS 'Denemenin adı (kullanıcı verir)';
COMMENT ON COLUMN whatif_trials.weights IS 'Dağılım {varlık kodu: yüzde}; NAKIT ve MEVDUAT da olabilir';
COMMENT ON COLUMN whatif_trials.created_at IS 'Kayıt zamanı';
CREATE INDEX whatif_trials_user_idx ON whatif_trials (user_id, created_at DESC);

CREATE TABLE simulation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool text NOT NULL CHECK (tool IN ('stres','backtest','ikiz','nerede','masraf')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary text CHECK (summary IS NULL OR length(summary) <= 80),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE simulation_runs IS 'Simülatör araçlarında yapılan son denemeler (v1.13). Aynı araç + başlık tekrar çalışınca yeni satır açılmaz, zaman güncellenir.';
COMMENT ON COLUMN simulation_runs.id IS 'Birincil anahtar';
COMMENT ON COLUMN simulation_runs.user_id IS 'Denemeyi yapan kullanıcı';
COMMENT ON COLUMN simulation_runs.tool IS 'Araç: stres, backtest, ikiz, nerede, masraf';
COMMENT ON COLUMN simulation_runs.title IS 'Listede görünen ad (ör. "2018 kur krizi")';
COMMENT ON COLUMN simulation_runs.params IS 'Aracı aynı ayarlarla yeniden açmak için ayarlar';
COMMENT ON COLUMN simulation_runs.summary IS 'Kısa sonuç (ör. "−%12,4")';
COMMENT ON COLUMN simulation_runs.created_at IS 'Son çalıştırma zamanı';
CREATE INDEX simulation_runs_user_idx ON simulation_runs (user_id, created_at DESC);

CREATE TABLE budget_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (extract(day FROM month) = 1),
  kind text NOT NULL CHECK (kind IN ('income','expense')),
  category text NOT NULL CHECK (category IN ('maas','kira','fatura','market','ulasim','eglence','diger')),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE budget_entries IS 'Aylık gelir ve kategori bazlı gider/harcama kayıtları. [FR-022, FR-023, FR-026 (⚪ Could)]';
COMMENT ON COLUMN budget_entries.id IS 'Birincil anahtar';
COMMENT ON COLUMN budget_entries.user_id IS 'Sahibi';
COMMENT ON COLUMN budget_entries.month IS 'Ay (ayın 1’i)';
COMMENT ON COLUMN budget_entries.kind IS 'Gelir mi gider mi';
COMMENT ON COLUMN budget_entries.category IS 'Kategori';
COMMENT ON COLUMN budget_entries.amount IS 'Tutar (TL)';
COMMENT ON COLUMN budget_entries.note IS 'İsteğe bağlı not';
COMMENT ON COLUMN budget_entries.created_at IS 'Oluşturulma zamanı';
CREATE INDEX budget_entries_user_month_idx ON budget_entries (user_id, month);

CREATE TABLE recurring_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  day_of_month smallint NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  amount numeric(12,2),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE recurring_reminders IS 'Maaş, kira, fatura gibi tekrarlayan tarihler; bir gün önce hatırlatılır. [FR-027 (⚪ Could)]';
COMMENT ON COLUMN recurring_reminders.id IS 'Birincil anahtar';
COMMENT ON COLUMN recurring_reminders.user_id IS 'Sahibi';
COMMENT ON COLUMN recurring_reminders.title IS 'Başlık (ör. "Kira")';
COMMENT ON COLUMN recurring_reminders.day_of_month IS 'Ayın kaçı';
COMMENT ON COLUMN recurring_reminders.amount IS 'İsteğe bağlı tutar';
COMMENT ON COLUMN recurring_reminders.is_active IS 'Açık / kapalı';
COMMENT ON COLUMN recurring_reminders.created_at IS 'Oluşturulma zamanı';

-- ───────────── 3. Piyasa Verisi ─────────────

CREATE TABLE assets (
  id smallserial PRIMARY KEY,
  symbol text NOT NULL UNIQUE,
  name text NOT NULL,
  asset_type text NOT NULL CHECK (asset_type IN ('stock','gold','silver','fx','commodity','crypto','fund','deposit','index')),
  sector text,
  quote_currency text NOT NULL DEFAULT 'TRY' CHECK (quote_currency IN ('TRY','USD','EUR')),
  tradable boolean NOT NULL DEFAULT true,
  listed_on date,
  delisted_on date
);
COMMENT ON TABLE assets IS 'Varlık evreni: hisse, altın, döviz, fon, mevduat, endeks. [FR-028, FR-037, FR-045, FR-049, FR-084, FR-103]';
COMMENT ON COLUMN assets.id IS 'Birincil anahtar';
COMMENT ON COLUMN assets.symbol IS 'Kod (THYAO, XAU_TRY_G, USDTRY, XU100…)';
COMMENT ON COLUMN assets.name IS 'Görünen ad (Gram altın, Türk Hava Yolları…)';
COMMENT ON COLUMN assets.asset_type IS 'Tür; masraf ve vergi oranı buna göre seçilir (FR-084)';
COMMENT ON COLUMN assets.sector IS 'Sektör; yoğunlaşma uyarısı için (FR-045)';
COMMENT ON COLUMN assets.quote_currency IS 'Fiyatın orijinal para birimi; tüm fiyatlar ayrıca TL’ye çevrilir';
COMMENT ON COLUMN assets.tradable IS 'Portföye alınabilir mi (endeksler hayır)';
COMMENT ON COLUMN assets.listed_on IS 'İşlem görmeye başladığı tarih';
COMMENT ON COLUMN assets.delisted_on IS 'İşlemden kalktıysa tarihi; geçmiş veri silinmez (NFR-028)';

CREATE TABLE index_memberships (
  index_code text NOT NULL CHECK (index_code IN ('XU030','XU100')),
  asset_id smallint NOT NULL REFERENCES assets(id),
  valid_from date NOT NULL,
  valid_to date,
  PRIMARY KEY (index_code, asset_id, valid_from),
  CHECK (valid_to IS NULL OR valid_to > valid_from)
);
COMMENT ON TABLE index_memberships IS 'Endeks bileşimi tarih aralıklarıyla. Backtest her tarihte o günkü BIST 30’u kullanır. [FR-073, FR-106 · NFR-028]';
COMMENT ON COLUMN index_memberships.index_code IS 'Endeks';
COMMENT ON COLUMN index_memberships.asset_id IS 'Bileşen';
COMMENT ON COLUMN index_memberships.valid_from IS 'Endekse girdiği tarih';
COMMENT ON COLUMN index_memberships.valid_to IS 'Çıktığı tarih; boşsa hâlâ bileşen';

CREATE TABLE fetch_runs (
  id bigserial PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('yfinance','tefas','evds','kap','news','tuik')),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','ok','partial','failed')),
  attempt smallint NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 3),
  rows_loaded integer NOT NULL DEFAULT 0,
  raw_path text,
  error text
);
COMMENT ON TABLE fetch_runs IS 'Her veri çekme işi ve sonucu. "Son güncelleme" ve "veri eski" uyarısı buradan okunur. [FR-091, FR-092, FR-102, FR-104, FR-125]';
COMMENT ON COLUMN fetch_runs.id IS 'Birincil anahtar';
COMMENT ON COLUMN fetch_runs.source IS 'Veri kaynağı';
COMMENT ON COLUMN fetch_runs.started_at IS 'Başlangıç';
COMMENT ON COLUMN fetch_runs.finished_at IS 'Bitiş';
COMMENT ON COLUMN fetch_runs.status IS 'Sonuç';
COMMENT ON COLUMN fetch_runs.attempt IS 'Deneme no; 5 dk arayla en fazla 3 (FR-104)';
COMMENT ON COLUMN fetch_runs.rows_loaded IS 'Yüklenen kayıt';
COMMENT ON COLUMN fetch_runs.raw_path IS 'Ham verinin Parquet dosya yolu (NFR-022)';
COMMENT ON COLUMN fetch_runs.error IS 'Hata mesajı (kişisel veri içermez, NFR-018)';
CREATE INDEX fetch_runs_source_idx ON fetch_runs (source, started_at DESC);

CREATE TABLE prices_daily (
  asset_id smallint NOT NULL REFERENCES assets(id),
  trade_date date NOT NULL,
  version smallint NOT NULL DEFAULT 1,
  open numeric(18,6),
  high numeric(18,6),
  low numeric(18,6),
  close numeric(18,6) NOT NULL CHECK (close > 0),
  open_try numeric(18,6),
  close_try numeric(18,6) NOT NULL,
  volume numeric(20,2),
  quality text NOT NULL DEFAULT 'ok' CHECK (quality IN ('ok','filled','suspect')),
  fetch_run_id bigint NOT NULL REFERENCES fetch_runs(id),
  is_current boolean NOT NULL DEFAULT true,
  PRIMARY KEY (asset_id, trade_date, version)
);
COMMENT ON TABLE prices_daily IS 'Gün sonu fiyatları. Düzeltilen veri üzerine yazılmaz, yeni sürüm eklenir. [FR-038, FR-094, FR-103, FR-105 · NFR-023, NFR-024]';
COMMENT ON COLUMN prices_daily.asset_id IS 'Varlık';
COMMENT ON COLUMN prices_daily.trade_date IS 'İşlem günü';
COMMENT ON COLUMN prices_daily.version IS 'Sürüm; düzeltmede +1 (NFR-024)';
COMMENT ON COLUMN prices_daily.open IS 'Açılış (orijinal para birimi)';
COMMENT ON COLUMN prices_daily.high IS 'En yüksek';
COMMENT ON COLUMN prices_daily.low IS 'En düşük';
COMMENT ON COLUMN prices_daily.close IS 'Kapanış; sıfır/negatif reddedilir (FR-105)';
COMMENT ON COLUMN prices_daily.open_try IS 'Açılış TL karşılığı (bilgi amaçlı; işlem fiyatı close_try)';
COMMENT ON COLUMN prices_daily.close_try IS 'Kapanış TL karşılığı (FR-103)';
COMMENT ON COLUMN prices_daily.volume IS 'Hacim; likidite sınırı için (FR-111)';
COMMENT ON COLUMN prices_daily.quality IS 'filled: eksik gün dolduruldu · suspect: olağandışı sıçrama (FR-093)';
COMMENT ON COLUMN prices_daily.fetch_run_id IS 'Hangi çekimden geldi (NFR-023)';
COMMENT ON COLUMN prices_daily.is_current IS 'En güncel sürüm mü';
CREATE UNIQUE INDEX prices_daily_current_idx ON prices_daily (asset_id, trade_date) WHERE is_current;

CREATE TABLE macro_series (
  id smallserial PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  unit text NOT NULL,
  source text NOT NULL CHECK (source IN ('evds','tuik','yfinance','fed'))
);
COMMENT ON TABLE macro_series IS 'Makro göstergeler (TÜFE, politika faizi, CDS, VIX, USD/TRY…). [FR-103, FR-115]';
COMMENT ON COLUMN macro_series.id IS 'Birincil anahtar';
COMMENT ON COLUMN macro_series.code IS 'Kod (TUFE_YILLIK, POLITIKA_FAIZI, CDS_5Y, VIX…)';
COMMENT ON COLUMN macro_series.name IS 'Görünen ad';
COMMENT ON COLUMN macro_series.unit IS 'Birim (%, baz puan, endeks)';
COMMENT ON COLUMN macro_series.source IS 'Kaynak';

CREATE TABLE macro_values (
  series_id smallint NOT NULL REFERENCES macro_series(id),
  period date NOT NULL,
  released_at timestamptz NOT NULL,
  version smallint NOT NULL DEFAULT 1,
  value numeric(14,6) NOT NULL,
  fetch_run_id bigint NOT NULL REFERENCES fetch_runs(id),
  PRIMARY KEY (series_id, period, version)
);
COMMENT ON TABLE macro_values IS 'Makro değerler YAYIN TARİHİYLE. Model t gününde yalnızca o güne kadar yayınlanmış değeri görür. [FR-106 · NFR-024, NFR-027]';
COMMENT ON COLUMN macro_values.series_id IS 'Gösterge';
COMMENT ON COLUMN macro_values.period IS 'Değerin ait olduğu dönem (ör. Ekim 2026 enflasyonu)';
COMMENT ON COLUMN macro_values.released_at IS 'Açıklandığı an; geleceği görme yanlılığına karşı (NFR-027)';
COMMENT ON COLUMN macro_values.version IS 'Revizyon sürümü (NFR-024)';
COMMENT ON COLUMN macro_values.value IS 'Değer';
COMMENT ON COLUMN macro_values.fetch_run_id IS 'Kaynak çekim';
CREATE INDEX macro_values_release_idx ON macro_values (series_id, released_at);

CREATE TABLE news_items (
  id bigserial PRIMARY KEY,
  source text NOT NULL,
  published_at timestamptz NOT NULL,
  title text NOT NULL,
  url text NOT NULL UNIQUE,
  asset_id smallint REFERENCES assets(id),
  sentiment numeric(4,3) CHECK (sentiment BETWEEN -1 AND 1),
  fetch_run_id bigint REFERENCES fetch_runs(id)
);
COMMENT ON TABLE news_items IS 'KAP duyuruları ve haber başlıkları. [FR-107]';
COMMENT ON COLUMN news_items.id IS 'Birincil anahtar';
COMMENT ON COLUMN news_items.source IS 'Kaynak (KAP, AA, Bloomberg HT…)';
COMMENT ON COLUMN news_items.published_at IS 'Yayın zamanı';
COMMENT ON COLUMN news_items.title IS 'Başlık';
COMMENT ON COLUMN news_items.url IS 'Bağlantı; aynı haber iki kez eklenmez';
COMMENT ON COLUMN news_items.asset_id IS 'İlgili varlık (genel haberse boş)';
COMMENT ON COLUMN news_items.sentiment IS 'BERTurk duygu skoru';
COMMENT ON COLUMN news_items.fetch_run_id IS 'Kaynak çekim';
CREATE INDEX news_items_asset_idx ON news_items (asset_id, published_at DESC);

CREATE TABLE sentiment_daily (
  asset_id smallint NOT NULL REFERENCES assets(id),
  day date NOT NULL,
  score numeric(4,3) NOT NULL DEFAULT 0 CHECK (score BETWEEN -1 AND 1),
  n_items smallint NOT NULL DEFAULT 0,
  model_version text NOT NULL,
  PRIMARY KEY (asset_id, day)
);
COMMENT ON TABLE sentiment_daily IS 'Varlık × gün haber skoru (modele giren değer). Haber yoksa 0 (nötr). [FR-107, FR-108]';
COMMENT ON COLUMN sentiment_daily.asset_id IS 'Varlık';
COMMENT ON COLUMN sentiment_daily.day IS 'Gün';
COMMENT ON COLUMN sentiment_daily.score IS 'Ortalama skor; veri yoksa 0 (FR-108)';
COMMENT ON COLUMN sentiment_daily.n_items IS 'Kaç haberden hesaplandı';
COMMENT ON COLUMN sentiment_daily.model_version IS 'BERTurk model sürümü';

CREATE TABLE data_quality_issues (
  id bigserial PRIMARY KEY,
  fetch_run_id bigint NOT NULL REFERENCES fetch_runs(id),
  asset_id smallint REFERENCES assets(id),
  day date,
  rule text NOT NULL CHECK (rule IN ('missing_day','non_positive','jump','fx_mismatch','stale')),
  detail jsonb,
  resolved_at timestamptz
);
COMMENT ON TABLE data_quality_issues IS 'Doğrulama kurallarının yakaladığı sorunlar; arayüzde ⚠ olarak gösterilir. [FR-093, FR-105 · NFR-026]';
COMMENT ON COLUMN data_quality_issues.id IS 'Birincil anahtar';
COMMENT ON COLUMN data_quality_issues.fetch_run_id IS 'Hangi çekimde bulundu';
COMMENT ON COLUMN data_quality_issues.asset_id IS 'Etkilenen varlık';
COMMENT ON COLUMN data_quality_issues.day IS 'Etkilenen gün';
COMMENT ON COLUMN data_quality_issues.rule IS 'Hangi kural';
COMMENT ON COLUMN data_quality_issues.detail IS 'Ayrıntı (ör. {"change": 0.42})';
COMMENT ON COLUMN data_quality_issues.resolved_at IS 'Çözüldüyse zamanı';
CREATE INDEX dq_open_idx ON data_quality_issues (asset_id) WHERE resolved_at IS NULL;

CREATE TABLE economic_events (
  id serial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('tcmb_rate','tuik_cpi','fed_rate')),
  event_date date NOT NULL,
  previous numeric(8,3),
  expected numeric(8,3),
  actual numeric(8,3),
  UNIQUE (kind, event_date)
);
COMMENT ON TABLE economic_events IS 'Ekonomik takvim: TCMB faiz, TÜİK enflasyon, FED kararları. [FR-089, FR-090 (⚪ Could)]';
COMMENT ON COLUMN economic_events.id IS 'Birincil anahtar';
COMMENT ON COLUMN economic_events.kind IS 'Olay türü';
COMMENT ON COLUMN economic_events.event_date IS 'Tarih (yapılandırma dosyasından)';
COMMENT ON COLUMN economic_events.previous IS 'Önceki değer';
COMMENT ON COLUMN economic_events.expected IS 'Beklenti';
COMMENT ON COLUMN economic_events.actual IS 'Açıklanan değer (EVDS’ten otomatik)';

CREATE TABLE crisis_alerts (
  id serial PRIMARY KEY,
  day date NOT NULL,
  indicator text NOT NULL CHECK (indicator IN ('usdtry','cds','vix')),
  value numeric(10,4) NOT NULL,
  threshold numeric(10,4) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (day, indicator)
);
COMMENT ON TABLE crisis_alerts IS 'Kriz alarmı tetiklenmeleri (USD/TRY +%3, CDS +50 bp, VIX > 30). [FR-115]';
COMMENT ON COLUMN crisis_alerts.id IS 'Birincil anahtar';
COMMENT ON COLUMN crisis_alerts.day IS 'Gün';
COMMENT ON COLUMN crisis_alerts.indicator IS 'Gösterge';
COMMENT ON COLUMN crisis_alerts.value IS 'Ölçülen değer / değişim';
COMMENT ON COLUMN crisis_alerts.threshold IS 'Eşik (yapılandırmadan, NFR-052)';
COMMENT ON COLUMN crisis_alerts.created_at IS 'Oluşturulma zamanı';

-- ───────────── 7. Model ve Yönetim ─────────────

CREATE TABLE model_versions (
  id serial PRIMARY KEY,
  semver text NOT NULL UNIQUE CHECK (semver ~ '^v[0-9]+\.[0-9]+(\.[0-9]+)?$'),
  mlflow_run_id text NOT NULL,
  artifact_uri text NOT NULL,
  config jsonb NOT NULL,
  metrics jsonb NOT NULL,
  trained_at timestamptz NOT NULL,
  data_until date NOT NULL,
  status text NOT NULL DEFAULT 'candidate' CHECK (status IN ('candidate','live','retired','rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE model_versions IS 'Yayına alınan / aday model sürümleri. Model dosyası MLflow’da, burada sadece kaydı var. [FR-061, FR-095, FR-123, FR-124 · NFR-051, NFR-062]';
COMMENT ON COLUMN model_versions.id IS 'Birincil anahtar';
COMMENT ON COLUMN model_versions.semver IS 'Sürüm (v1.3.0) (NFR-051)';
COMMENT ON COLUMN model_versions.mlflow_run_id IS 'MLflow deney kimliği';
COMMENT ON COLUMN model_versions.artifact_uri IS 'ONNX dosyasının yeri (DB dışında, NFR-062)';
COMMENT ON COLUMN model_versions.config IS '{"algo":"PPO","ssl":true,"head":"KAN","seeds":5}';
COMMENT ON COLUMN model_versions.metrics IS 'Test metrikleri (Sharpe, Sortino, MDD…) ortalama ± std';
COMMENT ON COLUMN model_versions.trained_at IS 'Eğitim tarihi (FR-095)';
COMMENT ON COLUMN model_versions.data_until IS 'Gördüğü son veri günü (FR-095)';
COMMENT ON COLUMN model_versions.status IS 'Durum; baseline’ı geçemeyen rejected (NFR-032)';
COMMENT ON COLUMN model_versions.created_at IS 'Oluşturulma zamanı';
CREATE UNIQUE INDEX model_versions_one_live_idx ON model_versions ((true)) WHERE status = 'live';

-- ───────────── 4. Portföy ve İşlemler ─────────────

CREATE TABLE portfolios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  kind text NOT NULL CHECK (kind IN ('virtual','real')),
  model_config jsonb,
  initial_capital numeric(14,2) CHECK (initial_capital >= 1000),
  cash numeric(14,2) NOT NULL DEFAULT 0 CHECK (cash >= 0),
  auto_topup_amount numeric(12,2) CHECK (auto_topup_amount > 0),
  auto_topup_day smallint CHECK (auto_topup_day BETWEEN 1 AND 28),
  auto_topup_since date,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (kind = 'real' OR initial_capital IS NOT NULL)
);
COMMENT ON TABLE portfolios IS 'Sanal ya da gerçek portföy. Bir kullanıcının birden fazla portföyü olabilir. [FR-028 – 030, FR-032, FR-037, FR-039]';
COMMENT ON COLUMN portfolios.id IS 'Birincil anahtar';
COMMENT ON COLUMN portfolios.user_id IS 'Sahibi';
COMMENT ON COLUMN portfolios.name IS 'Ad (Ana portföy, Emeklilik…)';
COMMENT ON COLUMN portfolios.kind IS 'Sanal / gerçek; arayüzde her zaman etiketlenir (FR-039)';
COMMENT ON COLUMN portfolios.model_config IS 'Seçilen ajan (FR-028); gerçek portföyde boş';
COMMENT ON COLUMN portfolios.initial_capital IS 'Başlangıç sermayesi ≥ 1.000 TL (FR-029)';
COMMENT ON COLUMN portfolios.cash IS 'Yatırılmamış nakit (sanal bakiye)';
COMMENT ON COLUMN portfolios.auto_topup_amount IS 'Aylık otomatik sanal para (FR-032)';
COMMENT ON COLUMN portfolios.auto_topup_day IS 'Ayın kaçında eklenir';
COMMENT ON COLUMN portfolios.auto_topup_since IS 'Planın kurulduğu gün; ilk ekleme bu günden SONRAKİ ilk ödeme günüdür (v1.3)';
COMMENT ON COLUMN portfolios.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN portfolios.deleted_at IS 'Silindiyse zamanı (FR-030)';
CREATE INDEX portfolios_user_idx ON portfolios (user_id) WHERE deleted_at IS NULL;

CREATE TABLE portfolio_universe (
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  PRIMARY KEY (portfolio_id, asset_id)
);
COMMENT ON TABLE portfolio_universe IS 'Sanal portföyün yatırım yapabileceği varlıklar (en az 2). [FR-028, FR-029]';
COMMENT ON COLUMN portfolio_universe.portfolio_id IS 'Portföy';
COMMENT ON COLUMN portfolio_universe.asset_id IS 'Varlık';

CREATE TABLE holdings (
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  quantity numeric(20,6) NOT NULL CHECK (quantity >= 0),
  avg_cost_try numeric(18,6),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (portfolio_id, asset_id)
);
COMMENT ON TABLE holdings IS 'Portföydeki güncel miktarlar. Sanal portföyde işlemlerden güncellenir; gerçek portföyde kullanıcı girer. [FR-037, FR-038]';
COMMENT ON COLUMN holdings.portfolio_id IS 'Portföy';
COMMENT ON COLUMN holdings.asset_id IS 'Varlık';
COMMENT ON COLUMN holdings.quantity IS 'Miktar (lot, gram, $…)';
COMMENT ON COLUMN holdings.avg_cost_try IS 'Ortalama alış fiyatı (gerçek portföyde isteğe bağlı) (FR-037)';
COMMENT ON COLUMN holdings.updated_at IS 'Son güncelleme';

CREATE TABLE virtual_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 24),
  color text NOT NULL CONSTRAINT virtual_cards_color_check
    CHECK (color IN ('black','gray','rose','almond','teal','indigo','green','orange','pink','sky','slate')),
  last4 char(4) NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  design text NOT NULL DEFAULT 'klasik' CONSTRAINT virtual_cards_design_check
    CHECK (design IN ('klasik','cizgili','dalga','minimal','sanal')),
  is_active boolean NOT NULL DEFAULT true,
  monthly_limit numeric(14,2) CHECK (monthly_limit IS NULL OR (monthly_limit > 0 AND monthly_limit <= 1000000)),
  network text NOT NULL DEFAULT 'troy' CHECK (network IN ('visa','mastercard','troy'))
);
COMMENT ON TABLE virtual_cards IS 'Sanal kartlar: kullanıcının sanal parayı hangi "cep"ten yüklediğini ayırması için (v1.4). Gerçek kart değildir.';
COMMENT ON COLUMN virtual_cards.name IS 'Kartın adı (ör. Harçlık)';
COMMENT ON COLUMN virtual_cards.color IS 'Kart rengi';
COMMENT ON COLUMN virtual_cards.last4 IS 'Rastgele üretilmiş 4 hane (gerçek kart numarası değil)';
COMMENT ON COLUMN virtual_cards.design IS 'Kart tasarımı (klasik, çizgili, dalga, minimal)';
COMMENT ON COLUMN virtual_cards.is_active IS 'Kullanıma açık mı (kapalıysa kartla yükleme yapılamaz)';
COMMENT ON COLUMN virtual_cards.monthly_limit IS 'Bu kartla bir ayda yüklenebilecek en fazla tutar (boşsa sınırsız)';
COMMENT ON COLUMN virtual_cards.network IS 'Kart tipi (görünüm): visa, mastercard, troy';
CREATE INDEX virtual_cards_portfolio_idx ON virtual_cards (portfolio_id, created_at);

CREATE TABLE cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT cash_movements_kind_check CHECK (kind IN ('initial','topup','auto_topup','transfer_in','transfer_out')),
  amount numeric(14,2) NOT NULL CONSTRAINT cash_movements_amount_check
    CHECK (amount <> 0 AND abs(amount) <= 1000000 AND (amount > 0) = (kind <> 'transfer_out')),
  created_at timestamptz NOT NULL DEFAULT now(),
  card_id uuid REFERENCES virtual_cards(id) ON DELETE SET NULL
);
COMMENT ON TABLE cash_movements IS 'Sanal bakiyeye eklenen paralar. [FR-031, FR-032]';
COMMENT ON COLUMN cash_movements.id IS 'Birincil anahtar';
COMMENT ON COLUMN cash_movements.portfolio_id IS 'Portföy';
COMMENT ON COLUMN cash_movements.kind IS 'Başlangıç / tek seferlik / otomatik';
COMMENT ON COLUMN cash_movements.amount IS 'Tutar (en fazla 1.000.000 TL)';
COMMENT ON COLUMN cash_movements.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN cash_movements.card_id IS 'Para hangi sanal kartla yüklendi (yoksa doğrudan eklendi)';
CREATE INDEX cash_movements_portfolio_idx ON cash_movements (portfolio_id, created_at DESC);

CREATE TABLE portfolio_snapshots (
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  day date NOT NULL,
  value_try numeric(16,2) NOT NULL,
  cash_try numeric(16,2) NOT NULL,
  weights jsonb NOT NULL,
  PRIMARY KEY (portfolio_id, day)
);
COMMENT ON TABLE portfolio_snapshots IS 'Portföyün gün sonu değeri. Grafikler ve risk metrikleri bundan hesaplanır. [FR-040 – 043, FR-047]';
COMMENT ON COLUMN portfolio_snapshots.portfolio_id IS 'Portföy';
COMMENT ON COLUMN portfolio_snapshots.day IS 'Gün';
COMMENT ON COLUMN portfolio_snapshots.value_try IS 'Toplam değer (nominal TL); reel TL ve USD TÜFE/kurla hesaplanır (FR-041)';
COMMENT ON COLUMN portfolio_snapshots.cash_try IS 'Nakit kısmı';
COMMENT ON COLUMN portfolio_snapshots.weights IS 'O günkü ağırlıklar {"THYAO": 0.12, …}';

CREATE TABLE favorites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, asset_id)
);
COMMENT ON TABLE favorites IS 'Favori varlıklar. [FR-048 (⚪ Could)]';
COMMENT ON COLUMN favorites.user_id IS 'Kullanıcı';
COMMENT ON COLUMN favorites.asset_id IS 'Varlık';
COMMENT ON COLUMN favorites.created_at IS 'Oluşturulma zamanı';

CREATE TABLE notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  portfolio_id uuid REFERENCES portfolios(id) ON DELETE CASCADE,
  trade_id uuid,
  note_date date NOT NULL DEFAULT current_date,
  body text NOT NULL CHECK (length(body) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE notes IS 'Kullanıcının bir işleme ya da tarihe bağlı yatırım notları. [FR-050 (⚪ Could)]';
COMMENT ON COLUMN notes.id IS 'Birincil anahtar';
COMMENT ON COLUMN notes.user_id IS 'Sahibi';
COMMENT ON COLUMN notes.portfolio_id IS 'İlgili portföy';
COMMENT ON COLUMN notes.trade_id IS 'İlgili işlem (FK aşağıda)';
COMMENT ON COLUMN notes.note_date IS 'Notun tarihi';
COMMENT ON COLUMN notes.body IS 'Not';
COMMENT ON COLUMN notes.created_at IS 'Oluşturulma zamanı';

-- ───────────── 5. Öneri ve Kararlar ─────────────

CREATE TABLE recommendations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  rec_date date NOT NULL,
  model_version_id integer NOT NULL REFERENCES model_versions(id),
  risk_profile text NOT NULL CHECK (risk_profile IN ('temkinli','dengeli','cesur')),
  confidence text NOT NULL CHECK (confidence IN ('high','medium','low')),
  explanation text NOT NULL,
  agent_contrib jsonb NOT NULL,
  attention jsonb,
  kan_curves jsonb,
  expected_cost_try numeric(12,2) NOT NULL DEFAULT 0,
  is_stale boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','applied','edited','rejected','expired')),
  reject_reason text CHECK (reject_reason IN ('risky','cost','disagree','other')),
  reject_note text CHECK (length(reject_note) <= 140),
  decided_at timestamptz,
  edited_weights jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (portfolio_id, rec_date),
  CHECK (reject_reason IS NULL OR status = 'rejected'),
  CHECK ((status IN ('pending','expired')) = (decided_at IS NULL))
);
COMMENT ON TABLE recommendations IS 'Günlük öneri (portföy × gün). Kullanıcının kararı ve durumu da burada. [FR-053 – 063, FR-068, FR-109 – 113, FR-130, FR-131]';
COMMENT ON COLUMN recommendations.id IS 'Birincil anahtar';
COMMENT ON COLUMN recommendations.portfolio_id IS 'Portföy';
COMMENT ON COLUMN recommendations.rec_date IS 'Öneri günü';
COMMENT ON COLUMN recommendations.model_version_id IS 'Üreten model (FR-061, FR-095)';
COMMENT ON COLUMN recommendations.risk_profile IS 'Üretildiği andaki profil (FR-018)';
COMMENT ON COLUMN recommendations.confidence IS 'Güven; 5 seed’in uyuşmasından (FR-054)';
COMMENT ON COLUMN recommendations.explanation IS 'Türkçe sade açıklama (FR-057)';
COMMENT ON COLUMN recommendations.agent_contrib IS 'Ajan katkıları {"trend":40,"macro":30,"news":20,"risk":10} (FR-068)';
COMMENT ON COLUMN recommendations.attention IS 'Varlıklar arası attention matrisi (FR-058)';
COMMENT ON COLUMN recommendations.kan_curves IS 'Gelişmiş görünüm: KAN katmanının girdi → etki eğrileri (FR-059)';
COMMENT ON COLUMN recommendations.expected_cost_try IS 'Tahmini işlem maliyeti (FR-060)';
COMMENT ON COLUMN recommendations.is_stale IS 'Model hata verdiyse son öneri "güncel değil" (FR-112)';
COMMENT ON COLUMN recommendations.status IS 'Kararın durumu (FR-131)';
COMMENT ON COLUMN recommendations.reject_reason IS 'Reddetme sebebi; isteğe bağlı (FR-130)';
COMMENT ON COLUMN recommendations.reject_note IS '"Diğer" seçilirse kısa not';
COMMENT ON COLUMN recommendations.decided_at IS 'Kullanıcının karar verdiği an';
COMMENT ON COLUMN recommendations.edited_weights IS 'Kullanıcının düzenlediği ağırlıklar {asset_id: yüzde}; status = edited iken uygulanır (v1.11)';
COMMENT ON COLUMN recommendations.created_at IS 'Oluşturulma zamanı';
CREATE UNIQUE INDEX recommendations_one_pending_idx ON recommendations (portfolio_id) WHERE status = 'pending';

CREATE TABLE recommendation_weights (
  recommendation_id uuid NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  prev_weight numeric(5,2) NOT NULL CHECK (prev_weight BETWEEN 0 AND 100),
  weight numeric(5,2) NOT NULL CHECK (weight BETWEEN 0 AND 40),
  seed_std numeric(5,2),
  PRIMARY KEY (recommendation_id, asset_id)
);
COMMENT ON TABLE recommendation_weights IS 'Önerideki her varlığın dünkü ve önerilen ağırlığı. [FR-053, FR-054, FR-056, FR-111]';
COMMENT ON COLUMN recommendation_weights.recommendation_id IS 'Öneri';
COMMENT ON COLUMN recommendation_weights.asset_id IS 'Varlık';
COMMENT ON COLUMN recommendation_weights.prev_weight IS 'Dünkü ağırlık (%) (FR-056)';
COMMENT ON COLUMN recommendation_weights.weight IS 'Önerilen ağırlık; tek varlık ≤ %40 (FR-053)';
COMMENT ON COLUMN recommendation_weights.seed_std IS '5 seed arasındaki standart sapma (FR-054)';
CREATE INDEX recommendation_weights_asset_idx ON recommendation_weights (asset_id);

CREATE TABLE recommendation_variants (
  recommendation_id uuid NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
  risk_profile text NOT NULL CHECK (risk_profile IN ('temkinli','dengeli','cesur')),
  weights jsonb NOT NULL,
  volatility numeric(6,3),
  expected_return numeric(6,3),
  PRIMARY KEY (recommendation_id, risk_profile)
);
COMMENT ON TABLE recommendation_variants IS 'Aynı günün temkinli / dengeli / cesur halleri (kaydırıcı için). [FR-135, FR-136 (⚪ Could)]';
COMMENT ON COLUMN recommendation_variants.recommendation_id IS 'Ana öneri';
COMMENT ON COLUMN recommendation_variants.risk_profile IS 'Profil';
COMMENT ON COLUMN recommendation_variants.weights IS 'Ağırlıklar {"THYAO": 8, …}';
COMMENT ON COLUMN recommendation_variants.volatility IS 'Tahmini volatilite';
COMMENT ON COLUMN recommendation_variants.expected_return IS 'Karışımın geçmiş 1 yıla göre yıllık beklenen getirisi (oran, v1.11)';

CREATE TABLE rebalances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  recommendation_id uuid REFERENCES recommendations(id),
  kind text NOT NULL CHECK (kind IN ('applied','edited','manual')),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  executed_on date NOT NULL,
  old_weights jsonb NOT NULL,
  new_weights jsonb NOT NULL,
  total_cost_try numeric(12,2) NOT NULL DEFAULT 0,
  value_before_try numeric(16,2) NOT NULL,
  CHECK ((kind = 'manual') = (recommendation_id IS NULL))
);
COMMENT ON TABLE rebalances IS 'Uygulanan (ya da düzenlenerek uygulanan) her öneri ve serbest al/sat. [FR-033 – 036, FR-127 – 129]';
COMMENT ON COLUMN rebalances.id IS 'Birincil anahtar';
COMMENT ON COLUMN rebalances.portfolio_id IS 'Portföy';
COMMENT ON COLUMN rebalances.recommendation_id IS 'Kaynak öneri; serbest al/satta boş (FR-129)';
COMMENT ON COLUMN rebalances.kind IS 'Aynen / düzenlenerek / serbest';
COMMENT ON COLUMN rebalances.confirmed_at IS 'Kullanıcı onayı (FR-034)';
COMMENT ON COLUMN rebalances.executed_on IS 'Gerçekleşme günü = bir sonraki işlem günü (t+1) (FR-035)';
COMMENT ON COLUMN rebalances.old_weights IS 'Eski ağırlıklar (FR-036)';
COMMENT ON COLUMN rebalances.new_weights IS 'Yeni ağırlıklar (FR-036)';
COMMENT ON COLUMN rebalances.total_cost_try IS 'Komisyon + kayma + vergi toplamı';
COMMENT ON COLUMN rebalances.value_before_try IS 'İşlem öncesi portföy değeri';
CREATE INDEX rebalances_portfolio_idx ON rebalances (portfolio_id, executed_on DESC);

CREATE TABLE trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rebalance_id uuid NOT NULL REFERENCES rebalances(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  side text NOT NULL CHECK (side IN ('buy','sell')),
  quantity numeric(20,6) NOT NULL CHECK (quantity > 0),
  price_try numeric(18,6) NOT NULL CHECK (price_try > 0),
  commission_try numeric(12,2) NOT NULL DEFAULT 0,
  slippage_try numeric(12,2) NOT NULL DEFAULT 0,
  tax_try numeric(12,2) NOT NULL DEFAULT 0
);
COMMENT ON TABLE trades IS 'Bir uygulamanın içindeki tek tek al / sat emirleri. [FR-035, FR-036, FR-051]';
COMMENT ON COLUMN trades.id IS 'Birincil anahtar';
COMMENT ON COLUMN trades.rebalance_id IS 'Ait olduğu uygulama';
COMMENT ON COLUMN trades.asset_id IS 'Varlık';
COMMENT ON COLUMN trades.side IS 'Al / sat';
COMMENT ON COLUMN trades.quantity IS 'Miktar';
COMMENT ON COLUMN trades.price_try IS 't+1 kapanış fiyatı (FR-035)';
COMMENT ON COLUMN trades.commission_try IS 'Komisyon (NFR-029)';
COMMENT ON COLUMN trades.slippage_try IS 'Kayma (NFR-029)';
COMMENT ON COLUMN trades.tax_try IS 'Stopaj / BSMV';

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  side text NOT NULL CHECK (side IN ('buy','sell')),
  amount_try numeric(14,2) CHECK (amount_try > 0),
  quantity numeric(20,6) CHECK (quantity > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','executed','cancelled','rejected')),
  order_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  executed_on date,
  rebalance_id uuid REFERENCES rebalances(id),
  reject_reason text,
  closed_at timestamptz,
  CHECK ((side = 'buy') = (amount_try IS NOT NULL)),
  CHECK ((side = 'sell') = (quantity IS NOT NULL)),
  CHECK ((status = 'executed') = (rebalance_id IS NOT NULL AND executed_on IS NOT NULL))
);
COMMENT ON TABLE orders IS 'Serbest al / sat emirleri: verildiği gün bekler, ertesi işlem günü kapanışında gerçekleşir. [FR-035, FR-129] (v1.2)';
COMMENT ON COLUMN orders.id IS 'Birincil anahtar';
COMMENT ON COLUMN orders.portfolio_id IS 'Sanal portföy';
COMMENT ON COLUMN orders.asset_id IS 'Varlık (portföy evreninde olmalı)';
COMMENT ON COLUMN orders.side IS 'Al / sat';
COMMENT ON COLUMN orders.amount_try IS 'Alışta harcanacak TL (maliyet dahil)';
COMMENT ON COLUMN orders.quantity IS 'Satışta satılacak miktar';
COMMENT ON COLUMN orders.status IS 'Bekliyor / gerçekleşti / iptal / reddedildi';
COMMENT ON COLUMN orders.order_date IS 'Verildiği gün (İstanbul saati); gerçekleşme bundan SONRAKİ ilk işlem günü (FR-035)';
COMMENT ON COLUMN orders.created_at IS 'Verilme zamanı';
COMMENT ON COLUMN orders.executed_on IS 'Gerçekleştiği işlem günü (t+1)';
COMMENT ON COLUMN orders.rebalance_id IS 'Gerçekleşince oluşan işlem kaydı (rebalances, kind = manual)';
COMMENT ON COLUMN orders.reject_reason IS 'Reddedildiyse nedeni (ör. yetersiz nakit)';
COMMENT ON COLUMN orders.closed_at IS 'Gerçekleşme / iptal / ret zamanı';
CREATE INDEX orders_pending_idx ON orders (portfolio_id) WHERE status = 'pending';

CREATE TABLE recommendation_outcomes (
  recommendation_id uuid NOT NULL REFERENCES recommendations(id) ON DELETE CASCADE,
  horizon text NOT NULL CHECK (horizon IN ('1w','1m')),
  rec_return numeric(8,5) NOT NULL,
  prev_return numeric(8,5) NOT NULL,
  xu100_return numeric(8,5) NOT NULL,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (recommendation_id, horizon)
);
COMMENT ON TABLE recommendation_outcomes IS '1 hafta / 1 ay sonra önerinin sonucu: uygulasaydın ne olurdu? [FR-062, FR-130, FR-137]';
COMMENT ON COLUMN recommendation_outcomes.recommendation_id IS 'Öneri';
COMMENT ON COLUMN recommendation_outcomes.horizon IS 'Ufuk';
COMMENT ON COLUMN recommendation_outcomes.rec_return IS 'Önerilen dağılımın getirisi';
COMMENT ON COLUMN recommendation_outcomes.prev_return IS 'Önceki dağılımın getirisi';
COMMENT ON COLUMN recommendation_outcomes.xu100_return IS 'XU100 getirisi';
COMMENT ON COLUMN recommendation_outcomes.computed_at IS 'Hesaplanma';

CREATE TABLE scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  portfolio_id uuid REFERENCES portfolios(id) ON DELETE SET NULL,
  name text NOT NULL,
  weights jsonb NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE scenarios IS '"Ya şöyle yapsaydım" ile kaydedilen kopya senaryolar. [FR-077, FR-078]';
COMMENT ON COLUMN scenarios.id IS 'Birincil anahtar';
COMMENT ON COLUMN scenarios.user_id IS 'Sahibi';
COMMENT ON COLUMN scenarios.portfolio_id IS 'Kopyalanan portföy';
COMMENT ON COLUMN scenarios.name IS 'Senaryo adı';
COMMENT ON COLUMN scenarios.weights IS 'Senaryo ağırlıkları';
COMMENT ON COLUMN scenarios.result IS 'Son hesaplanan sonuç (getiri, düşüş…)';
COMMENT ON COLUMN scenarios.created_at IS 'Oluşturulma zamanı';

-- ───────────── 6. Araçlar, Bildirim ve Asistan ─────────────

CREATE TABLE backtest_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  params_hash text NOT NULL UNIQUE,
  params jsonb NOT NULL,
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
COMMENT ON TABLE backtest_runs IS 'Backtest işleri. Aynı parametreler tekrar istenirse önbellekten döner. [FR-072 – 076]';
COMMENT ON COLUMN backtest_runs.id IS 'Birincil anahtar';
COMMENT ON COLUMN backtest_runs.params_hash IS 'Parametrelerin özeti; önbellek anahtarı (FR-076)';
COMMENT ON COLUMN backtest_runs.params IS '{"start":2018,"end":2025,"assets":[…],"agent":"full","costs":true}';
COMMENT ON COLUMN backtest_runs.requested_by IS 'İlk isteyen';
COMMENT ON COLUMN backtest_runs.status IS '>30 sn sürenler arka planda (FR-075)';
COMMENT ON COLUMN backtest_runs.result IS 'Değer serisi + metrikler (FR-074)';
COMMENT ON COLUMN backtest_runs.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN backtest_runs.finished_at IS 'Bitiş';

CREATE TABLE alarms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('price_pct','price_level','portfolio_loss','real_return_negative')),
  asset_id smallint REFERENCES assets(id),
  portfolio_id uuid REFERENCES portfolios(id) ON DELETE CASCADE,
  direction text CHECK (direction IN ('above','below')),
  threshold numeric(14,4),
  is_active boolean NOT NULL DEFAULT true,
  last_triggered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind LIKE 'price%') = (asset_id IS NOT NULL)),
  CHECK (kind = 'real_return_negative' OR threshold IS NOT NULL)
);
COMMENT ON TABLE alarms IS 'Kişisel alarmlar. Kullanıcı başına en fazla 10 aktif (tetikleyici ile). [FR-098 – 100, FR-114]';
COMMENT ON COLUMN alarms.id IS 'Birincil anahtar';
COMMENT ON COLUMN alarms.user_id IS 'Sahibi';
COMMENT ON COLUMN alarms.kind IS 'Alarm türü (FR-098)';
COMMENT ON COLUMN alarms.asset_id IS 'Fiyat alarmında varlık';
COMMENT ON COLUMN alarms.portfolio_id IS 'Portföy alarmında portföy';
COMMENT ON COLUMN alarms.direction IS 'Yukarı / aşağı';
COMMENT ON COLUMN alarms.threshold IS 'Eşik (yüzde ya da seviye)';
COMMENT ON COLUMN alarms.is_active IS 'Duraklatılabilir (FR-099)';
COMMENT ON COLUMN alarms.last_triggered_at IS '24 saatte en fazla bir kez (FR-100)';
COMMENT ON COLUMN alarms.created_at IS 'Oluşturulma zamanı';
CREATE INDEX alarms_active_idx ON alarms (user_id) WHERE is_active;

CREATE TABLE notification_settings (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rec_change boolean NOT NULL DEFAULT true,
  crisis boolean NOT NULL DEFAULT true,
  personal_alarm boolean NOT NULL DEFAULT true,
  daily_summary boolean NOT NULL DEFAULT true,
  weekly_email boolean NOT NULL DEFAULT false,
  quiet_start time NOT NULL DEFAULT '22:00',
  quiet_end time NOT NULL DEFAULT '08:00',
  rec_threshold_pct numeric(4,1) NOT NULL DEFAULT 10 CHECK (rec_threshold_pct BETWEEN 1 AND 50),
  goal_reminder boolean NOT NULL DEFAULT true
);
COMMENT ON TABLE notification_settings IS 'Bildirim tercihleri ve sessiz saatler (kullanıcı başına bir satır). [FR-096, FR-097, FR-113]';
COMMENT ON COLUMN notification_settings.user_id IS 'Kullanıcı';
COMMENT ON COLUMN notification_settings.rec_change IS 'Öneri değişikliği';
COMMENT ON COLUMN notification_settings.crisis IS 'Kriz alarmı';
COMMENT ON COLUMN notification_settings.personal_alarm IS 'Kişisel alarmlar';
COMMENT ON COLUMN notification_settings.daily_summary IS 'Günlük özet 09:00 (FR-116)';
COMMENT ON COLUMN notification_settings.weekly_email IS 'Haftalık e-posta (FR-117)';
COMMENT ON COLUMN notification_settings.quiet_start IS 'Sessiz saat başı (FR-097)';
COMMENT ON COLUMN notification_settings.quiet_end IS 'Sessiz saat sonu';
COMMENT ON COLUMN notification_settings.rec_threshold_pct IS 'Öneri bildirimi eşiği (FR-113)';
COMMENT ON COLUMN notification_settings.goal_reminder IS 'Hedef hatırlatmaları: hedef geride kaldıysa ya da ay sonuna doğru o ay para eklenmediyse (v1.10)';

CREATE TABLE push_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expo_token text NOT NULL UNIQUE,
  platform text NOT NULL CHECK (platform IN ('android','ios')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE push_devices IS 'Push bildirimi için cihaz token’ları. [FR-096]';
COMMENT ON COLUMN push_devices.id IS 'Birincil anahtar';
COMMENT ON COLUMN push_devices.user_id IS 'Kullanıcı';
COMMENT ON COLUMN push_devices.expo_token IS 'Expo push token';
COMMENT ON COLUMN push_devices.platform IS 'Platform';
COMMENT ON COLUMN push_devices.created_at IS 'Oluşturulma zamanı';

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('rec_change','crisis','alarm','daily_summary','weekly_email','backtest_done','system','goal')),
  title text NOT NULL,
  body text NOT NULL,
  deep_link text,
  alarm_id uuid REFERENCES alarms(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  send_after timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  read_at timestamptz
);
COMMENT ON TABLE notifications IS 'Gönderilen bildirimler; 90 gün saklanır. [FR-097, FR-101, FR-113 – 117]';
COMMENT ON COLUMN notifications.id IS 'Birincil anahtar';
COMMENT ON COLUMN notifications.user_id IS 'Alıcı';
COMMENT ON COLUMN notifications.kind IS 'Tür (goal: hedef hatırlatması, v1.10)';
COMMENT ON COLUMN notifications.title IS 'Başlık';
COMMENT ON COLUMN notifications.body IS 'Metin';
COMMENT ON COLUMN notifications.deep_link IS 'Dokununca açılacak ekran (ör. /oneri/…) (FR-101)';
COMMENT ON COLUMN notifications.alarm_id IS 'Alarm bildirimi ise kaynağı';
COMMENT ON COLUMN notifications.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN notifications.send_after IS 'Sessiz saatteyse ertelenmiş gönderim zamanı (FR-097)';
COMMENT ON COLUMN notifications.sent_at IS 'Gönderildi';
COMMENT ON COLUMN notifications.read_at IS 'Okundu (FR-101)';
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_queue_idx ON notifications (send_after) WHERE sent_at IS NULL;

CREATE TABLE assistant_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recommendation_id uuid REFERENCES recommendations(id) ON DELETE SET NULL,
  question text NOT NULL CHECK (length(question) <= 300),
  answer text,
  sources jsonb,
  refused boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE assistant_messages IS 'AI asistan soru-cevapları ve hazır sorular. Günlük 20 soru sınırı buradan sayılır. [FR-064 – 067, FR-132 · NFR-021]';
COMMENT ON COLUMN assistant_messages.id IS 'Birincil anahtar';
COMMENT ON COLUMN assistant_messages.user_id IS 'Soran';
COMMENT ON COLUMN assistant_messages.recommendation_id IS 'Bağlam olan öneri (FR-065)';
COMMENT ON COLUMN assistant_messages.question IS 'Soru';
COMMENT ON COLUMN assistant_messages.answer IS 'Cevap';
COMMENT ON COLUMN assistant_messages.sources IS 'Cevapta kullanılan veriler (FR-065)';
COMMENT ON COLUMN assistant_messages.refused IS 'Al/sat talimatı istendi, reddedildi (FR-066)';
COMMENT ON COLUMN assistant_messages.created_at IS 'Oluşturulma zamanı';
CREATE INDEX assistant_daily_idx ON assistant_messages (user_id, created_at);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  portfolio_id uuid REFERENCES portfolios(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('monthly_pdf','weekly_email','export_csv','export_xlsx','export_json')),
  period_start date,
  period_end date,
  file_uri text,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE reports IS 'Üretilen raporlar ve dışa aktarımlar (dosyalar nesne depolamada). [FR-012, FR-051, FR-052, FR-117]';
COMMENT ON COLUMN reports.id IS 'Birincil anahtar';
COMMENT ON COLUMN reports.user_id IS 'Sahibi';
COMMENT ON COLUMN reports.portfolio_id IS 'Portföy';
COMMENT ON COLUMN reports.kind IS 'Tür; JSON = kişisel veri indirme (FR-012)';
COMMENT ON COLUMN reports.period_start IS 'Dönem başı';
COMMENT ON COLUMN reports.period_end IS 'Dönem sonu';
COMMENT ON COLUMN reports.file_uri IS 'Dosya yeri';
COMMENT ON COLUMN reports.created_at IS 'Oluşturulma zamanı';

CREATE TABLE lesson_progress (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_code text NOT NULL,
  quiz_correct boolean,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_code)
);
COMMENT ON TABLE lesson_progress IS 'Eğitim kartları ve mini test sonuçları (kart içerikleri yapılandırma dosyasında). [FR-086, FR-087]';
COMMENT ON COLUMN lesson_progress.user_id IS 'Kullanıcı';
COMMENT ON COLUMN lesson_progress.lesson_code IS 'Kart kodu (ör. enflasyon_101)';
COMMENT ON COLUMN lesson_progress.quiz_correct IS 'Mini test doğru mu';
COMMENT ON COLUMN lesson_progress.completed_at IS 'Tamamlanma';

-- ───────────── 7. Model ve Yönetim ─────────────

CREATE TABLE model_monitoring (
  day date NOT NULL,
  model_version_id integer NOT NULL REFERENCES model_versions(id),
  rolling_sharpe_20 numeric(7,4),
  psi numeric(7,4),
  alert boolean NOT NULL DEFAULT false,
  PRIMARY KEY (day, model_version_id)
);
COMMENT ON TABLE model_monitoring IS 'Canlı modelin günlük sağlık ölçümleri. [FR-118, FR-119, FR-121]';
COMMENT ON COLUMN model_monitoring.day IS 'Gün';
COMMENT ON COLUMN model_monitoring.model_version_id IS 'Model';
COMMENT ON COLUMN model_monitoring.rolling_sharpe_20 IS 'Kayan 20 günlük Sharpe';
COMMENT ON COLUMN model_monitoring.psi IS 'Girdi dağılım değişimi (PSI)';
COMMENT ON COLUMN model_monitoring.alert IS 'PSI > 0,25 ya da Sharpe < 0 (FR-119)';

CREATE TABLE retrain_jobs (
  id serial PRIMARY KEY,
  trigger text NOT NULL CHECK (trigger IN ('manual','monthly','drift')),
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  result_model_id integer REFERENCES model_versions(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
COMMENT ON TABLE retrain_jobs IS 'Yeniden eğitim işleri. [FR-122]';
COMMENT ON COLUMN retrain_jobs.id IS 'Birincil anahtar';
COMMENT ON COLUMN retrain_jobs.trigger IS 'Neden başladı';
COMMENT ON COLUMN retrain_jobs.requested_by IS 'Elle başlattıysa admin';
COMMENT ON COLUMN retrain_jobs.status IS 'Durum';
COMMENT ON COLUMN retrain_jobs.result_model_id IS 'Üretilen aday model';
COMMENT ON COLUMN retrain_jobs.created_at IS 'Oluşturulma zamanı';
COMMENT ON COLUMN retrain_jobs.finished_at IS 'Bitiş';

CREATE TABLE lab_results (
  id serial PRIMARY KEY,
  config jsonb NOT NULL,
  period text NOT NULL CHECK (period IN ('test','covid_2020','fx_2021','inflation_2022','election_2023')),
  metrics_mean jsonb NOT NULL,
  metrics_std jsonb NOT NULL,
  mlflow_run_ids text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE lab_results IS 'Ajan laboratuvarı deney sonuçları (MLflow’dan özet). [FR-081 – 083]';
COMMENT ON COLUMN lab_results.id IS 'Birincil anahtar';
COMMENT ON COLUMN lab_results.config IS '{"algo":"SAC","ssl":false,"head":"MLP"}';
COMMENT ON COLUMN lab_results.period IS 'Dönem (FR-082)';
COMMENT ON COLUMN lab_results.metrics_mean IS '5 seed ortalaması';
COMMENT ON COLUMN lab_results.metrics_std IS '5 seed standart sapması';
COMMENT ON COLUMN lab_results.mlflow_run_ids IS 'Kaynak deneyler';
COMMENT ON COLUMN lab_results.created_at IS 'Oluşturulma zamanı';

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  actor_id uuid,
  action text NOT NULL,
  target text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE audit_log IS 'Admin işlemlerinin değiştirilemez kaydı. Uygulama kullanıcısının sadece INSERT yetkisi var. [FR-126]';
COMMENT ON COLUMN audit_log.id IS 'Birincil anahtar';
COMMENT ON COLUMN audit_log.actor_id IS 'Kim (bilerek FK yok: kullanıcı silinse de kayıt değişmeden kalır)';
COMMENT ON COLUMN audit_log.action IS 'Ne yaptı (retrain, rollback, …)';
COMMENT ON COLUMN audit_log.target IS 'Neye (ör. model v1.3.0)';
COMMENT ON COLUMN audit_log.details IS 'Ayrıntı';
COMMENT ON COLUMN audit_log.created_at IS 'Oluşturulma zamanı';

-- ───────────── Sonradan eklenen yabancı anahtarlar ─────────────
ALTER TABLE goals ADD FOREIGN KEY (portfolio_id) REFERENCES portfolios(id) ON DELETE SET NULL;
ALTER TABLE notes ADD FOREIGN KEY (trade_id) REFERENCES trades(id) ON DELETE SET NULL;

-- ───────────── Kurallar (tetikleyiciler) ─────────────
-- FR-099: kullanıcı başına en fazla 10 aktif alarm
CREATE FUNCTION enforce_alarm_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_active AND (SELECT count(*) FROM alarms
                        WHERE user_id = NEW.user_id AND is_active AND id <> NEW.id) >= 10 THEN
    RAISE EXCEPTION 'En fazla 10 aktif alarm tanımlanabilir' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER alarms_limit BEFORE INSERT OR UPDATE OF is_active ON alarms
  FOR EACH ROW EXECUTE FUNCTION enforce_alarm_limit();

-- FR-131: yeni öneri gelince aynı portföyde bekleyen öneri "süresi doldu" olur
CREATE FUNCTION expire_pending_recommendation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE recommendations SET status = 'expired'
   WHERE portfolio_id = NEW.portfolio_id AND status = 'pending';
  RETURN NEW;
END $$;
CREATE TRIGGER recommendations_expire BEFORE INSERT ON recommendations
  FOR EACH ROW EXECUTE FUNCTION expire_pending_recommendation();

-- FR-053: önerinin ağırlık toplamı %100 olmalı (işlem sonunda kontrol)
CREATE FUNCTION check_weight_sum() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE total numeric;
BEGIN
  SELECT coalesce(sum(weight), 0) INTO total FROM recommendation_weights
   WHERE recommendation_id = NEW.recommendation_id;
  IF abs(total - 100) > 0.05 THEN
    RAISE EXCEPTION 'Öneri ağırlık toplamı %%100 değil: %', total USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER recommendation_weights_sum AFTER INSERT OR UPDATE ON recommendation_weights
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_weight_sum();

-- updated_at alanlarını otomatik güncelle
CREATE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER users_touch BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER goals_touch BEFORE UPDATE ON goals FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER holdings_touch BEFORE UPDATE ON holdings FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TABLE dividends (
  asset_id smallint NOT NULL REFERENCES assets(id),
  ex_date date NOT NULL,
  amount_try numeric(14,6) NOT NULL CHECK (amount_try > 0),
  source text NOT NULL DEFAULT 'yfinance',
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (asset_id, ex_date)
);
COMMENT ON TABLE dividends IS 'Hisselerin geçmiş temettü ödemeleri, hisse başı TL (v1.14). Portföy · Temettülerim kartı için.';
COMMENT ON COLUMN dividends.asset_id IS 'Hisse';
COMMENT ON COLUMN dividends.ex_date IS 'Hak kullanım (temettü) tarihi';
COMMENT ON COLUMN dividends.amount_try IS 'Hisse başı brüt temettü, TL';
COMMENT ON COLUMN dividends.source IS 'Veri kaynağı';
COMMENT ON COLUMN dividends.fetched_at IS 'Son çekim zamanı';

ALTER TABLE portfolios ADD COLUMN dividend_mode text NOT NULL DEFAULT 'off'
  CHECK (dividend_mode IN ('off','cash','reinvest'));
ALTER TABLE portfolios ADD COLUMN dividend_since date;
COMMENT ON COLUMN portfolios.dividend_mode IS 'Temettü: off (eklenmez) · cash (nakde eklenir) · reinvest (aynı hisseye yatırılır) (v1.15)';
COMMENT ON COLUMN portfolios.dividend_since IS 'Temettü ekleme açıldığı gün; bu günden sonraki temettüler eklenir';

CREATE TABLE recurring_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  amount_try numeric(14,2) NOT NULL CHECK (amount_try BETWEEN 10 AND 1000000),
  frequency text NOT NULL CHECK (frequency IN ('weekly','monthly')),
  day smallint NOT NULL CHECK (day BETWEEN 1 AND 28),
  next_date date NOT NULL,
  active boolean NOT NULL DEFAULT true,
  last_run date,
  last_result text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (frequency = 'monthly' OR day BETWEEN 1 AND 5)
);
COMMENT ON TABLE recurring_orders IS 'Düzenli yatırım talimatı: her hafta/ay belirli günde belirli tutarla alış emri (v1.15).';
COMMENT ON COLUMN recurring_orders.id IS 'Birincil anahtar';
COMMENT ON COLUMN recurring_orders.portfolio_id IS 'Portföy';
COMMENT ON COLUMN recurring_orders.asset_id IS 'Alınacak varlık';
COMMENT ON COLUMN recurring_orders.amount_try IS 'Her seferinde harcanacak TL (maliyet dahil)';
COMMENT ON COLUMN recurring_orders.frequency IS 'weekly | monthly';
COMMENT ON COLUMN recurring_orders.day IS 'Haftalıkta 1–5 (Pzt–Cum), aylıkta ayın 1–28. günü';
COMMENT ON COLUMN recurring_orders.next_date IS 'Bir sonraki emir günü';
COMMENT ON COLUMN recurring_orders.active IS 'Duraklatılırsa false';
COMMENT ON COLUMN recurring_orders.last_run IS 'Son çalıştığı gün';
COMMENT ON COLUMN recurring_orders.last_result IS 'Son sonuç (emir verildi / yetersiz nakit …)';
COMMENT ON COLUMN recurring_orders.created_at IS 'Oluşturma zamanı';
CREATE INDEX recurring_orders_due_idx ON recurring_orders (next_date) WHERE active;

CREATE TABLE conditional_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  kind text NOT NULL CHECK (kind IN ('limit_buy','limit_sell','stop_loss','take_profit')),
  trigger_price numeric(18,6) NOT NULL CHECK (trigger_price > 0),
  amount_try numeric(14,2) CHECK (amount_try BETWEEN 10 AND 1000000),
  quantity numeric(20,6) CHECK (quantity > 0),
  pct numeric(6,2),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','triggered','cancelled','failed')),
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  triggered_on date,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'limit_buy') = (amount_try IS NOT NULL))
);
COMMENT ON TABLE conditional_orders IS 'Şartlı emirler: limit al/sat, zarar durdur, kâr al. Kapanış fiyatı eşiği geçince emir verilir (v1.15).';
COMMENT ON COLUMN conditional_orders.id IS 'Birincil anahtar';
COMMENT ON COLUMN conditional_orders.portfolio_id IS 'Portföy';
COMMENT ON COLUMN conditional_orders.asset_id IS 'Varlık';
COMMENT ON COLUMN conditional_orders.kind IS 'limit_buy (≤ fiyat al) · limit_sell (≥ fiyat sat) · stop_loss (≤ fiyat sat) · take_profit (≥ fiyat sat)';
COMMENT ON COLUMN conditional_orders.trigger_price IS 'Tetik fiyatı, TL';
COMMENT ON COLUMN conditional_orders.amount_try IS 'Alışta harcanacak TL';
COMMENT ON COLUMN conditional_orders.quantity IS 'Satışta miktar; boşsa tetiklendiğinde eldekinin tamamı';
COMMENT ON COLUMN conditional_orders.pct IS 'Zarar durdur / kâr al: ortalama maliyete göre yüzde (bilgi için)';
COMMENT ON COLUMN conditional_orders.status IS 'active · triggered · cancelled · failed';
COMMENT ON COLUMN conditional_orders.order_id IS 'Tetiklenince verilen emir';
COMMENT ON COLUMN conditional_orders.triggered_on IS 'Tetiklendiği gün';
COMMENT ON COLUMN conditional_orders.note IS 'Başarısızsa nedeni';
COMMENT ON COLUMN conditional_orders.created_at IS 'Oluşturma zamanı';
CREATE INDEX conditional_orders_active_idx ON conditional_orders (asset_id) WHERE status = 'active';

CREATE TABLE dividend_payments (
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  asset_id smallint NOT NULL REFERENCES assets(id),
  ex_date date NOT NULL,
  quantity numeric(20,6) NOT NULL CHECK (quantity > 0),
  amount_try numeric(14,2) NOT NULL CHECK (amount_try > 0),
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  paid_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (portfolio_id, asset_id, ex_date)
);
COMMENT ON TABLE dividend_payments IS 'Sanal portföye eklenen temettüler (brüt) ve yeniden yatırım emri (v1.15).';
COMMENT ON COLUMN dividend_payments.portfolio_id IS 'Portföy';
COMMENT ON COLUMN dividend_payments.asset_id IS 'Temettüyü ödeyen hisse';
COMMENT ON COLUMN dividend_payments.ex_date IS 'Hak kullanım tarihi';
COMMENT ON COLUMN dividend_payments.quantity IS 'Hak kullanım gününden önceki eldeki adet';
COMMENT ON COLUMN dividend_payments.amount_try IS 'Nakde eklenen brüt tutar';
COMMENT ON COLUMN dividend_payments.order_id IS 'Yeniden yatırım için verilen alış emri';
COMMENT ON COLUMN dividend_payments.paid_at IS 'Nakde eklendiği zaman';

ALTER TABLE cash_movements ADD COLUMN other_portfolio_id uuid REFERENCES portfolios(id) ON DELETE SET NULL;
COMMENT ON COLUMN cash_movements.other_portfolio_id IS 'Aktarımda karşı portföy (v1.16)';
CREATE TABLE gifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_portfolio_id uuid REFERENCES portfolios(id) ON DELETE SET NULL,
  to_portfolio_id uuid REFERENCES portfolios(id) ON DELETE SET NULL,
  from_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  to_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  asset_id smallint NOT NULL REFERENCES assets(id),
  quantity numeric(20,6) NOT NULL CHECK (quantity > 0),
  price_try numeric(18,6) NOT NULL CHECK (price_try > 0),
  note text CHECK (note IS NULL OR length(note) <= 140),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_user_id IS DISTINCT FROM to_user_id)
);
COMMENT ON TABLE gifts IS 'Kullanıcılar arası sanal hisse/altın hediyesi (v1.16). Gönderenden düşer, alıcıya o günkü fiyatla eklenir.';
COMMENT ON COLUMN gifts.id IS 'Birincil anahtar';
COMMENT ON COLUMN gifts.from_portfolio_id IS 'Gönderen portföy';
COMMENT ON COLUMN gifts.to_portfolio_id IS 'Alıcı portföy (alıcının ilk sanal portföyü)';
COMMENT ON COLUMN gifts.from_user_id IS 'Gönderen';
COMMENT ON COLUMN gifts.to_user_id IS 'Alıcı';
COMMENT ON COLUMN gifts.asset_id IS 'Hediye edilen varlık';
COMMENT ON COLUMN gifts.quantity IS 'Miktar';
COMMENT ON COLUMN gifts.price_try IS 'Hediye günündeki son kapanış (alıcının maliyeti)';
COMMENT ON COLUMN gifts.note IS 'Kısa not';
COMMENT ON COLUMN gifts.created_at IS 'Gönderim zamanı';
CREATE INDEX gifts_to_idx ON gifts (to_user_id, created_at DESC);
CREATE INDEX gifts_from_idx ON gifts (from_user_id, created_at DESC);

-- FR-126: denetim kaydı değiştirilemez
CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_log kayıtları değiştirilemez ve silinemez'; END $$;
CREATE TRIGGER audit_log_immutable BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- ── v1.17: Gerçek hesaplarım ──
CREATE TABLE IF NOT EXISTS tracked_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 40),
  kind text NOT NULL CHECK (kind IN ('vadesiz','vadeli','doviz','altin')),
  balance_try numeric(16,2) NOT NULL CHECK (balance_try >= 0 AND balance_try <= 1000000000),
  note text CHECK (note IS NULL OR length(note) <= 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tracked_accounts_user_idx ON tracked_accounts (user_id, created_at);
COMMENT ON TABLE tracked_accounts IS 'Gerçek hesaplarım (v1.17): kullanıcının elle yazdığı banka hesabı bakiyeleri. SADECE TAKİP; para hareket etmez, banka bilgisi tutulmaz.';
COMMENT ON COLUMN tracked_accounts.id IS 'Birincil anahtar';
COMMENT ON COLUMN tracked_accounts.user_id IS 'Hesabın sahibi';
COMMENT ON COLUMN tracked_accounts.name IS 'Kullanıcının verdiği ad (ör. Maaş hesabım)';
COMMENT ON COLUMN tracked_accounts.kind IS 'Türü: vadesiz, vadeli, doviz, altin';
COMMENT ON COLUMN tracked_accounts.balance_try IS 'Kullanıcının yazdığı güncel bakiye (TL)';
COMMENT ON COLUMN tracked_accounts.note IS 'Kısa not (ör. faiz oranı, vade)';
COMMENT ON COLUMN tracked_accounts.created_at IS 'Eklenme zamanı';
COMMENT ON COLUMN tracked_accounts.updated_at IS 'Bakiyenin son güncellendiği zaman';

COMMIT;

-- ── v1.18: Profil görseli ──
CREATE TABLE IF NOT EXISTS user_avatars (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png')),
  image bytea NOT NULL CHECK (octet_length(image) <= 400000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE user_avatars IS 'Profil görseli (v1.18): kullanıcının yüklediği küçültülmüş fotoğraf (en çok ~400 KB). Hesap silinince silinir.';
COMMENT ON COLUMN user_avatars.user_id IS 'Görselin sahibi';
COMMENT ON COLUMN user_avatars.mime IS 'Görsel türü: image/jpeg ya da image/png';
COMMENT ON COLUMN user_avatars.image IS 'Görselin kendisi (ikili)';
COMMENT ON COLUMN user_avatars.updated_at IS 'Son yükleme zamanı';

-- ── v1.19: Gizlilik tercihleri ──
CREATE TABLE IF NOT EXISTS user_privacy (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hide_amounts boolean NOT NULL DEFAULT false,
  usage_stats boolean NOT NULL DEFAULT false,
  model_contrib boolean NOT NULL DEFAULT false,
  marketing_email boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE user_privacy IS 'Gizlilik tercihleri (v1.19). Açık rıza gerektirdiği için hepsi varsayılan KAPALI; satır yoksa hepsi kapalı sayılır. [KVKK]';
COMMENT ON COLUMN user_privacy.user_id IS 'Tercihlerin sahibi';
COMMENT ON COLUMN user_privacy.hide_amounts IS 'Uygulama açılınca tutarlar gizli görünsün';
COMMENT ON COLUMN user_privacy.usage_stats IS 'Anonim kullanım istatistiklerine izin';
COMMENT ON COLUMN user_privacy.model_contrib IS 'Öneri kararlarının anonim olarak modeli geliştirmede kullanılmasına izin';
COMMENT ON COLUMN user_privacy.marketing_email IS 'Duyuru ve kampanya e-postalarına (ticari ileti) izin';
COMMENT ON COLUMN user_privacy.updated_at IS 'Son değişiklik zamanı (rıza kaydı)';
