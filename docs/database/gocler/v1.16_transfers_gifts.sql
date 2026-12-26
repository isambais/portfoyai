-- v1.15 → v1.16: Portföyler arası para aktarma (cash_movements transfer_in/out) ve hediye hisse/altın (gifts).
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE cash_movements DROP CONSTRAINT IF EXISTS cash_movements_kind_check;
ALTER TABLE cash_movements DROP CONSTRAINT IF EXISTS cash_movements_amount_check;
ALTER TABLE cash_movements ADD CONSTRAINT cash_movements_kind_check
  CHECK (kind IN ('initial','topup','auto_topup','transfer_in','transfer_out'));
ALTER TABLE cash_movements ADD CONSTRAINT cash_movements_amount_check
  CHECK (amount <> 0 AND abs(amount) <= 1000000 AND (amount > 0) = (kind <> 'transfer_out'));
ALTER TABLE cash_movements ADD COLUMN IF NOT EXISTS other_portfolio_id uuid REFERENCES portfolios(id) ON DELETE SET NULL;
COMMENT ON COLUMN cash_movements.other_portfolio_id IS 'Aktarımda karşı portföy (v1.16)';
CREATE TABLE IF NOT EXISTS gifts (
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
CREATE INDEX IF NOT EXISTS gifts_to_idx ON gifts (to_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gifts_from_idx ON gifts (from_user_id, created_at DESC);
COMMIT;
