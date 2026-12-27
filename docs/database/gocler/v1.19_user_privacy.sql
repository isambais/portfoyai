-- v1.18 → v1.19: Gizlilik tercihleri (user_privacy)
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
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
COMMIT;
