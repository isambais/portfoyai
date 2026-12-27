-- v1.4 → v1.5: sanal kart ayarları (tasarım, kullanıma açık/kapalı, aylık yükleme limiti) ve yeni renkler.
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE virtual_cards DROP CONSTRAINT IF EXISTS virtual_cards_color_check;
ALTER TABLE virtual_cards ADD CONSTRAINT virtual_cards_color_check
  CHECK (color IN ('black','gray','rose','almond','teal','indigo','green','orange','pink','sky','slate'));
ALTER TABLE virtual_cards ADD COLUMN IF NOT EXISTS design text NOT NULL DEFAULT 'klasik'
  CHECK (design IN ('klasik','cizgili','dalga','minimal'));
ALTER TABLE virtual_cards ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
ALTER TABLE virtual_cards ADD COLUMN IF NOT EXISTS monthly_limit numeric(14,2)
  CHECK (monthly_limit IS NULL OR (monthly_limit > 0 AND monthly_limit <= 1000000));
COMMENT ON COLUMN virtual_cards.design IS 'Kart tasarımı (klasik, çizgili, dalga, minimal)';
COMMENT ON COLUMN virtual_cards.is_active IS 'Kullanıma açık mı (kapalıysa kartla yükleme yapılamaz)';
COMMENT ON COLUMN virtual_cards.monthly_limit IS 'Bu kartla bir ayda yüklenebilecek en fazla tutar (boşsa sınırsız)';
COMMIT;
