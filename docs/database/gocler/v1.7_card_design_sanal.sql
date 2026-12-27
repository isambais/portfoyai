-- v1.6 → v1.7: kart tasarımlarına "sanal" eklendi (büyük dikey SANAL yazılı görünüm).
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE virtual_cards DROP CONSTRAINT IF EXISTS virtual_cards_design_check;
ALTER TABLE virtual_cards ADD CONSTRAINT virtual_cards_design_check
  CHECK (design IN ('klasik','cizgili','dalga','minimal','sanal'));
COMMENT ON CONSTRAINT virtual_cards_design_check ON virtual_cards IS 'v1.7: sanal tasarımı eklendi';
COMMIT;
