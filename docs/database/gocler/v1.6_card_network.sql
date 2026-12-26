-- v1.5 → v1.6: sanal kartın tipi (Visa / Mastercard / Troy). Yalnız görünüm içindir; ödeme yapılamaz.
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE virtual_cards ADD COLUMN IF NOT EXISTS network text NOT NULL DEFAULT 'troy'
  CHECK (network IN ('visa','mastercard','troy'));
COMMENT ON COLUMN virtual_cards.network IS 'Kart tipi (görünüm): visa, mastercard, troy';
COMMIT;
