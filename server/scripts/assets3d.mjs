// 3D sahne dosyalarını (../assets3d/<sahne>/m/*) D1'e yükler; yalnızca yeni ya da değişen dosyalar.
// Kullanım: node scripts/assets3d.mjs   (deploy.sh çağırır; wrangler ortam değişkenleri gerekir)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, relative } from 'node:path';

const ROOT = new URL('../../assets3d/', import.meta.url).pathname;
if (!existsSync(ROOT)) process.exit(0);
const CHUNK = 40_000;
const TYPES = { '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.hdr': 'application/octet-stream', '.ktx2': 'image/ktx2', '.json': 'application/json' };
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const q = (s) => `'${s.replace(/'/g, "''")}'`;
const where = process.argv.includes('--local') ? '--local' : '--remote';
const wr = (args) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'agently', where, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const raw = wr(['--json', '--command', 'SELECT path, etag FROM assets3d']);
const have = new Map(JSON.parse(raw.slice(raw.indexOf('[')))[0].results.map((r) => [r.path, r.etag]));
const files = walk(ROOT).filter((f) => /\/m\/[^/]+$/.test(f) && TYPES[extname(f).toLowerCase()]);
const out = [];
const seen = new Set();
for (const f of files) {
  const buf = readFileSync(f);
  const path = '/deneyim/' + relative(ROOT, f).split('\\').join('/');
  seen.add(path);
  const etag = createHash('sha256').update(buf).digest('hex').slice(0, 32);
  if (have.get(path) === etag) continue;
  const n = Math.max(1, Math.ceil(buf.length / CHUNK));
  out.push(`DELETE FROM assets3d_chunks WHERE path = ${q(path)};`, `DELETE FROM assets3d WHERE path = ${q(path)};`);
  out.push(`INSERT INTO assets3d (path, content_type, size, etag, chunks) VALUES (${q(path)}, ${q(TYPES[extname(f).toLowerCase()])}, ${buf.length}, ${q(etag)}, ${n});`);
  for (let i = 0; i < n; i++) out.push(`INSERT INTO assets3d_chunks (path, idx, data) VALUES (${q(path)}, ${i}, X'${buf.subarray(i * CHUNK, (i + 1) * CHUNK).toString('hex')}');`);
}
for (const p of have.keys()) if (!seen.has(p)) out.push(`DELETE FROM assets3d_chunks WHERE path = ${q(p)};`, `DELETE FROM assets3d WHERE path = ${q(p)};`);
if (!out.length) {
  console.log('3D dosyaları güncel');
  process.exit(0);
}
// Büyük SQL tek seferde reddedilebilir; ~20 MB'lık parçalar hâlinde gönderilir.
const dir = mkdtempSync(join(tmpdir(), 'a3d-'));
let part = [];
let size = 0;
let k = 0;
const flush = () => {
  if (!part.length) return;
  const file = join(dir, `p${k++}.sql`);
  writeFileSync(file, part.join('\n') + '\n');
  wr(['-y', '--file', file]);
  part = [];
  size = 0;
};
for (const line of out) {
  part.push(line);
  size += line.length;
  if (size > 20_000_000) flush();
}
flush();
console.log(`3D dosyaları yüklendi (${out.length} satır)`);
