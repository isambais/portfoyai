-- v1.17 → v1.18: Profil görseli (user_avatars)
-- Uygulama: backend/ klasöründe  python -m app.sema_guncelle   (API açılırken kendiliğinden çalışır)
BEGIN;
CREATE TABLE IF NOT EXISTS user_avatars (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png')),
  image bytea NOT NULL CHECK (octet_length(image) <= 400000),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE user_avatars IS 'Profil görseli (v1.18): kullanıcının yüklediği küçültülmüş fotoğraf (en çok ~400 KB). Hesap silinince silinir.';
COMMENT ON COLUMN user_avatars.user_id IS 'Görselin sahibi';
COMMENT ON COLUMN user_avatars.mime IS 'Görsel türü: image/jpeg ya da image/png';
COMMENT ON COLUMN user_avatars.image IS 'Görselin kendisi (ikili)';
COMMENT ON COLUMN user_avatars.updated_at IS 'Son yükleme zamanı';
COMMIT;
