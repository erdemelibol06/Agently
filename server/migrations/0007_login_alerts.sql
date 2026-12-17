-- Giriş yapılan cihazlar (yalnızca tarayıcı/işletim sistemi türü; IP tutulmaz). Yeni cihazdan girişte uyarı için.
CREATE TABLE known_devices (
  hash TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
