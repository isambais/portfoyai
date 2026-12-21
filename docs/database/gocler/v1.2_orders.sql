-- v1.1 → v1.2: serbest al/sat emirleri (FR-129). Uygulama: backend/ klasöründe  python -m app.sema_guncelle
BEGIN;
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
COMMIT;
