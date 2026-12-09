-- Uygulama verisi: görseller/videolar (parçalı), şifreli anahtarlar, eşitleme anlık görüntüsü.
CREATE TABLE media_files (
  name TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE media_chunks (
  name TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (name, idx)
);
-- Anahtarlar MASTER_KEY ile AES-256-GCM şifreli; ad şifrelemeye bağlı (başka ada taşınamaz).
CREATE TABLE secrets (
  name TEXT PRIMARY KEY,
  box TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
