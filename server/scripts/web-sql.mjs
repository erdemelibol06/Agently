// Web dışa aktarımını (server/web) D1'e yüklenecek SQL'e çevirir: her dosya 40 KB'lık parçalar halinde.
// Kullanım: node scripts/web-sql.mjs <çıktı.sql>  → yazdırdığı sürüm kimliğini web-activate'e verin.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const ROOT = new URL('../web/', import.meta.url).pathname;
const CHUNK = 40_000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8',
};
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(ROOT);
const release = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const q = (s) => `'${s.replace(/'/g, "''")}'`;
const out = [];
for (const f of files) {
  const buf = readFileSync(f);
  const path = '/' + relative(ROOT, f).split('\\').join('/');
  const type = TYPES[extname(f).toLowerCase()] ?? 'application/octet-stream';
  const etag = createHash('sha256').update(buf).digest('hex').slice(0, 32);
  const n = Math.max(1, Math.ceil(buf.length / CHUNK));
  out.push(`INSERT INTO static_files (release, path, content_type, size, etag, chunks) VALUES (${q(release)}, ${q(path)}, ${q(type)}, ${buf.length}, ${q(etag)}, ${n});`);
  for (let i = 0; i < n; i++) {
    out.push(`INSERT INTO static_chunks (release, path, idx, data) VALUES (${q(release)}, ${q(path)}, ${i}, X'${buf.subarray(i * CHUNK, (i + 1) * CHUNK).toString('hex')}');`);
  }
}
writeFileSync(process.argv[2], out.join('\n') + '\n');
console.log(release);
console.error(`${files.length} dosya, ${out.length} satır`);
