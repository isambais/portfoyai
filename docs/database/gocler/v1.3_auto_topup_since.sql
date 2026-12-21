-- v1.2 → v1.3: otomatik para ekleme planının başlangıç günü (FR-032). Uygulama: backend/ klasöründe  python -m app.sema_guncelle
BEGIN;
ALTER TABLE portfolios ADD COLUMN IF NOT EXISTS auto_topup_since date;
COMMENT ON COLUMN portfolios.auto_topup_since IS 'Planın kurulduğu gün; ilk ekleme bu günden SONRAKİ ilk ödeme günüdür (v1.3)';
COMMIT;
