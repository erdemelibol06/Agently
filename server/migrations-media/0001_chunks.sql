-- İkinci (yalnızca görsel/video parçaları) veri tabanı. Dosya bilgileri ana veri tabanında (media_files.shard = 1).
CREATE TABLE media_chunks (
  name TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (name, idx)
);
