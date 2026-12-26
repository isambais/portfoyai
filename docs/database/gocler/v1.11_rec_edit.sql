-- v1.10 → v1.11: öneriyi düzenleyerek uygulama ve temkinli / dengeli / cesur karışımları.
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE recommendations ADD COLUMN IF NOT EXISTS edited_weights jsonb;
COMMENT ON COLUMN recommendations.edited_weights IS 'Kullanıcının düzenlediği ağırlıklar {asset_id: yüzde}; status = edited iken uygulanır (v1.11)';
ALTER TABLE recommendation_variants ADD COLUMN IF NOT EXISTS expected_return numeric(6,3);
COMMENT ON COLUMN recommendation_variants.expected_return IS 'Karışımın geçmiş 1 yıla göre yıllık beklenen getirisi (oran, v1.11)';
COMMIT;
