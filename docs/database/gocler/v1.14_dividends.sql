-- v1.13 → v1.14: Hisselerin temettü geçmişi (Portföy · Temettülerim).
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
CREATE TABLE IF NOT EXISTS dividends (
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
COMMIT;
