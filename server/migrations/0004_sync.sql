-- Eşitleme: uygulama veri tabanının son anlık görüntüsü (gzip'li JSON, 1 MB'lık parçalar). Tek satır: id = 1.
CREATE TABLE sync_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL,
  size INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  device TEXT,
  updated_at INTEGER NOT NULL
);
CREATE TABLE sync_chunks (
  version INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (version, idx)
);
-- Sunucunun otomatik işleri (Instagram aktarımı vb.): yapılanlar ve son durum.
CREATE TABLE automation_done (
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  at INTEGER NOT NULL,
  result TEXT,
  PRIMARY KEY (kind, ref)
);
