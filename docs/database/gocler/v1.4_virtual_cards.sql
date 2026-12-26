-- v1.3 → v1.4: sanal kartlar (Cüzdan → Kartlarım). Uygulama: backend/ klasöründe  python -m app.sema_guncelle
-- Gerçek kart numarası SAKLANMAZ: son 4 hane uygulamanın ürettiği rastgele bir sayıdır, ödeme yapılmaz.
BEGIN;
CREATE TABLE IF NOT EXISTS virtual_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES portfolios(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 24),
  color text NOT NULL CHECK (color IN ('indigo','green','orange','pink','sky','slate')),
  last4 char(4) NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE virtual_cards IS 'Sanal kartlar: kullanıcının sanal parayı hangi "cep"ten yüklediğini ayırması için (v1.4). Gerçek kart değildir.';
COMMENT ON COLUMN virtual_cards.name IS 'Kartın adı (ör. Harçlık)';
COMMENT ON COLUMN virtual_cards.color IS 'Kart rengi';
COMMENT ON COLUMN virtual_cards.last4 IS 'Rastgele üretilmiş 4 hane (gerçek kart numarası değil)';
CREATE INDEX IF NOT EXISTS virtual_cards_portfolio_idx ON virtual_cards (portfolio_id, created_at);
ALTER TABLE cash_movements ADD COLUMN IF NOT EXISTS card_id uuid REFERENCES virtual_cards(id) ON DELETE SET NULL;
COMMENT ON COLUMN cash_movements.card_id IS 'Para hangi sanal kartla yüklendi (yoksa doğrudan eklendi)';
COMMIT;
