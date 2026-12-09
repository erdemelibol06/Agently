-- Agently sunucu veri tabanı: güvenlik tabloları. Müşteri kişisel verisi tutulmaz.

-- Passkey'ler (Face ID / Windows Hello / güvenlik anahtarı). Gizli anahtar cihazda kalır; burada yalnızca açık anahtar var.
CREATE TABLE credentials (
  id TEXT PRIMARY KEY,            -- base64url kimlik
  public_key TEXT NOT NULL,       -- base64url COSE açık anahtar
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);

-- Oturumlar: çerezde rastgele 32 bayt; burada yalnızca SHA-256 özeti tutulur (veri tabanı sızsa bile oturum çalınamaz).
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  kind TEXT NOT NULL,             -- web | device | recovery
  name TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT,
  ua TEXT
);

-- Tek kullanımlık WebAuthn meydan okumaları (5 dk).
CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Kurtarma kodları (yalnızca SHA-256 özeti; her biri bir kez kullanılır).
CREATE TABLE recovery_codes (
  hash TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  used_at INTEGER
);

-- Hız sınırı sayaçları.
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- Güvenlik kaydı (giriş, çıkış, passkey ekleme/silme, kurtarma kodu kullanımı...).
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  event TEXT NOT NULL,
  ip TEXT,
  ua TEXT,
  detail TEXT
);
CREATE INDEX audit_at ON audit_log(at);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
