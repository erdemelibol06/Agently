-- Web bildirimi abonelikleri (her cihaz/tarayıcı bir satır).
CREATE TABLE push_subs (
  id TEXT PRIMARY KEY,          -- uç adresinin SHA-256'sı
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device TEXT,
  created_at INTEGER NOT NULL,
  last_ok INTEGER,
  fails INTEGER NOT NULL DEFAULT 0
);
-- Sunucu yedekleri: eşitleme anlık görüntüsünün kopyası (haftalık otomatik ya da elle).
CREATE TABLE backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,           -- 'auto' | 'manual' | 'before-restore'
  version INTEGER NOT NULL,
  size INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  device TEXT,
  summary TEXT
);
CREATE TABLE backup_chunks (
  backup_id INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (backup_id, idx)
);
-- Silinen görseller hemen yok edilmez: yedekler geri yüklenebilsin diye 70 gün saklanır.
ALTER TABLE media_files ADD COLUMN deleted_at INTEGER;
