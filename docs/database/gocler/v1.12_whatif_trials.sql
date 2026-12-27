-- v1.11 → v1.12: "Ya şöyle yapsaydım?" denemeleri artık backend'de saklanır (FR-078).
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
CREATE TABLE IF NOT EXISTS whatif_trials (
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
CREATE INDEX IF NOT EXISTS whatif_trials_user_idx ON whatif_trials (user_id, created_at DESC);
COMMIT;
