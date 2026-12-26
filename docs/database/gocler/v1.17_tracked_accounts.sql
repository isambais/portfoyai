-- v1.16 → v1.17: Gerçek hesaplarım (tracked_accounts) — elle yazılan bakiyeler, yalnız takip.
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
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
