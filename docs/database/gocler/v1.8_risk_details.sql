-- v1.7 → v1.8: risk testi kayıtlarına özet (soru metinleri, seçilen cevaplar, soruları kim hazırladı) eklendi.
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE risk_assessments ADD COLUMN IF NOT EXISTS details jsonb;
COMMENT ON COLUMN risk_assessments.details IS 'Özet: {kaynak: ai|sabit, cevaplar: [{soru, cevap}]} (v1.8, eski kayıtlarda boş)';
COMMIT;
