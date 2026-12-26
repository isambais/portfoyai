-- v1.9 → v1.10: hedef hatırlatma bildirimleri ve tamamlanan hedefler.
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('rec_change','crisis','alarm','daily_summary','weekly_email','backtest_done','system','goal'));
ALTER TABLE notification_settings ADD COLUMN IF NOT EXISTS goal_reminder boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN notification_settings.goal_reminder IS 'Hedef hatırlatmaları: hedef geride kaldıysa ya da ay sonuna doğru o ay para eklenmediyse (v1.10)';
ALTER TABLE goals ADD COLUMN IF NOT EXISTS completed_at timestamptz;
COMMENT ON COLUMN goals.completed_at IS 'Hedefe ilk ulaşıldığı an; birikim hedefin altına düşerse boşalır (v1.10)';
COMMIT;
