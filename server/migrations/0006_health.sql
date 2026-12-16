-- Uygulamada oluşan hatalar (Durum ekranında görünür; 30 gün saklanır). Kişisel veri yazılmaz.
CREATE TABLE client_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  device TEXT,
  place TEXT,
  message TEXT NOT NULL
);
CREATE INDEX client_errors_at ON client_errors (at);
