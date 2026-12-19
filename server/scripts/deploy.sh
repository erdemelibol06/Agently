#!/usr/bin/env bash
# Web uygulamasını dışa aktarır, D1'e yükler, sürümü etkinleştirir, eski sürümleri siler ve Worker'ı yayınlar.
set -euo pipefail
cd "$(dirname "$0")/.."
(cd .. && npx expo export -p web --output-dir server/web)
SQL=$(mktemp --suffix .sql)
REL=$(node scripts/web-sql.mjs "$SQL")
npx wrangler d1 migrations apply agently --remote
npx wrangler d1 migrations apply agently-media --remote
node scripts/assets3d.mjs
npx wrangler d1 execute agently --remote --file "$SQL" -y
npx wrangler d1 execute agently --remote -y --command "INSERT INTO meta (key, value) VALUES ('web_release', '$REL') ON CONFLICT(key) DO UPDATE SET value = excluded.value; DELETE FROM static_chunks WHERE release != '$REL'; DELETE FROM static_files WHERE release != '$REL';"
rm -f "$SQL"
npx wrangler deploy
echo "Yayınlandı: web sürümü $REL"
