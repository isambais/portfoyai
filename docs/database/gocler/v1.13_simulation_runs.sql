-- v1.12 → v1.13: Simülatör "Son denemelerin" listesi artık backend'de (stres testi ve geçmişte dene çalıştırmaları).
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
CREATE TABLE IF NOT EXISTS simulation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tool text NOT NULL CHECK (tool IN ('stres','backtest','ikiz','nerede','masraf')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  summary text CHECK (summary IS NULL OR length(summary) <= 80),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE simulation_runs IS 'Simülatör araçlarında yapılan son denemeler (v1.13). Aynı araç + başlık tekrar çalışınca yeni satır açılmaz, zaman güncellenir.';
COMMENT ON COLUMN simulation_runs.id IS 'Birincil anahtar';
COMMENT ON COLUMN simulation_runs.user_id IS 'Denemeyi yapan kullanıcı';
COMMENT ON COLUMN simulation_runs.tool IS 'Araç: stres, backtest, ikiz, nerede, masraf';
COMMENT ON COLUMN simulation_runs.title IS 'Listede görünen ad (ör. "2018 kur krizi")';
COMMENT ON COLUMN simulation_runs.params IS 'Aracı aynı ayarlarla yeniden açmak için ayarlar';
COMMENT ON COLUMN simulation_runs.summary IS 'Kısa sonuç (ör. "−%12,4")';
COMMENT ON COLUMN simulation_runs.created_at IS 'Son çalıştırma zamanı';
CREATE INDEX IF NOT EXISTS simulation_runs_user_idx ON simulation_runs (user_id, created_at DESC);
COMMIT;
