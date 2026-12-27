-- v1.14 → v1.15: Düzenli yatırım talimatı, şartlı emirler (limit, zarar durdur, kâr al), temettü ekleme/yeniden yatırım.
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS dividend_mode text NOT NULL DEFAULT 'off'
  CHECK (dividend_mode IN ('off','cash','reinvest'));
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS dividend_since date;
COMMENT ON COLUMN portfolios.dividend_mode IS 'Temettü: off (eklenmez) · cash (nakde eklenir) · reinvest (aynı hisseye yatırılır) (v1.15)';
COMMENT ON COLUMN portfolios.dividend_since IS 'Temettü ekleme açıldığı gün; bu günden sonraki temettüler eklenir';
CREATE TABLE IF NOT EXISTS recurring_orders (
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
CREATE INDEX IF NOT EXISTS recurring_orders_due_idx ON recurring_orders (next_date) WHERE active;

CREATE TABLE IF NOT EXISTS conditional_orders (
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
CREATE INDEX IF NOT EXISTS conditional_orders_active_idx ON conditional_orders (asset_id) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS dividend_payments (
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
COMMIT;
