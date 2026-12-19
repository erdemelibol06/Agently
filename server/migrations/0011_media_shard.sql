-- Görsel parçalarının hangi veri tabanında durduğu: 0 = ana (DB), 1 = agently-media (MEDIA2).
ALTER TABLE media_files ADD COLUMN shard INTEGER NOT NULL DEFAULT 0;
