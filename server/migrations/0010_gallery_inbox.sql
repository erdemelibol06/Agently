-- Sunucuya dışarıdan yüklenen dosyalar küçük parçalarla da saklanabilir (boş: 1 MB).
ALTER TABLE media_files ADD COLUMN chunk_size INTEGER;
-- Uygulama Galeri'yi açınca bu listedeki dosyaları galeriye ekler (bir kez; ref ile).
CREATE TABLE gallery_inbox (
  name TEXT PRIMARY KEY,
  thumb TEXT,
  kind TEXT NOT NULL DEFAULT 'video',
  topic TEXT,
  provider_name TEXT,
  prompt TEXT,
  ref TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
