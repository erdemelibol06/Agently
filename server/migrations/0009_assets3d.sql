-- 3D video sahnelerinin model ve doku dosyaları (WEO gercek-* sahneleri). Web sürümlerinden bağımsız:
-- her yayında yeniden yüklenmez, yalnızca değişen dosya yüklenir (scripts/assets3d.mjs).
CREATE TABLE assets3d (
  path TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  etag TEXT NOT NULL,
  chunks INTEGER NOT NULL
);
CREATE TABLE assets3d_chunks (
  path TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (path, idx)
);
