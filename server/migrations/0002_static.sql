-- Web uygulamasının dosyaları (D1'de sürüm sürüm). Etkin sürüm meta.web_release'te.
CREATE TABLE static_files (
  release TEXT NOT NULL,
  path TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  etag TEXT NOT NULL,
  chunks INTEGER NOT NULL,
  PRIMARY KEY (release, path)
);
CREATE TABLE static_chunks (
  release TEXT NOT NULL,
  path TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (release, path, idx)
);
