-- Sunucuda üretilen Havuz görselleri: uygulama açılınca Havuz'a (ve Galeri'ye) alınır, sonra silinir.
CREATE TABLE server_pool (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_key TEXT NOT NULL,
  day_id TEXT NOT NULL,
  occ_start TEXT NOT NULL,
  status TEXT NOT NULL,            -- accepted | rejected | done
  file_name TEXT,
  style INTEGER,
  source TEXT,                     -- ai | stock
  provider_id TEXT,
  provider_name TEXT,
  model_id TEXT,
  author TEXT,
  source_url TEXT,
  prompt TEXT,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX server_pool_day ON server_pool (day_id, occ_start);
