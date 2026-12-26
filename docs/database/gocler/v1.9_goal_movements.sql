-- v1.8 → v1.9: hedeflerin hareket geçmişi ve otomatik aylık birikim (Hedeflerim → hedef detayı).
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
-- Hedefler sanal bir kumbaradır: buradaki para portföy nakdinden düşülmez, kullanıcının kendi takibidir.
BEGIN;
CREATE TABLE IF NOT EXISTS goal_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id uuid NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  amount numeric(14,2) NOT NULL CHECK (amount <> 0),
  kind text NOT NULL CHECK (kind IN ('baslangic','ekleme','cekme','otomatik','duzeltme')),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE goal_movements IS 'Hedefe eklenen / çekilen her tutar (v1.9). Artı = ekleme, eksi = çekme.';
COMMENT ON COLUMN goal_movements.amount IS 'Tutar (TL); eksi değer çekme demektir';
COMMENT ON COLUMN goal_movements.kind IS 'baslangic: hedef açılırken girilen birikim · ekleme / cekme: elle · otomatik: aylık otomatik birikim · duzeltme: düzenle ekranında birikim değiştirildi';
CREATE INDEX IF NOT EXISTS goal_movements_goal_idx ON goal_movements (goal_id, created_at DESC);
ALTER TABLE goals ADD COLUMN IF NOT EXISTS auto_amount numeric(14,2) CHECK (auto_amount > 0);
ALTER TABLE goals ADD COLUMN IF NOT EXISTS auto_day smallint CHECK (auto_day BETWEEN 1 AND 28);
ALTER TABLE goals ADD COLUMN IF NOT EXISTS auto_next date;
COMMENT ON COLUMN goals.auto_amount IS 'Otomatik aylık birikim tutarı (boşsa kapalı) (v1.9)';
COMMENT ON COLUMN goals.auto_day IS 'Otomatik birikimin ayın kaçında ekleneceği (1–28)';
COMMENT ON COLUMN goals.auto_next IS 'Bir sonraki otomatik birikim günü';
COMMIT;
