-- Göç 001 · şema v1.0 → v1.1 · Hafta 4
-- assets.asset_type'a İP3 evrenindeki silver, commodity, crypto eklenir.
-- Yeni kurulumlar zaten güncel schema.sql'i kullanır; bu dosya MEVCUT veritabanları içindir.
-- Çalıştırma:  docker exec -i portfoyai-db psql -U portfoyai -d portfoyai < docs/database/gocler/001_varlik_turleri.sql
BEGIN;
ALTER TABLE assets DROP CONSTRAINT IF EXISTS assets_asset_type_check;
ALTER TABLE assets ADD CONSTRAINT assets_asset_type_check
  CHECK (asset_type IN ('stock','gold','silver','fx','commodity','crypto','fund','deposit','index'));
COMMIT;
