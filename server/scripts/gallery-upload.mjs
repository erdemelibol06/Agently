// Bilgisayardaki videoları sunucuya yükleyip Galeri'ye gönderir (uygulama Galeri'yi açınca ekler).
// Kullanım: node scripts/gallery-upload.mjs liste.json [--local]
// liste.json: [{ "file": "/yol/3d-kasko.mp4", "thumb": "/yol/3d-kasko.jpg", "topic": "Kasko · 3D video", "prompt": "3d:kasko", "ref": "3d-dosya:kasko" }]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHUNK = 40_000;
const list = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const where = process.argv.includes('--local') ? '--local' : '--remote';
// Parçalar görsel deposuna (agently-media), dosya bilgileri ana veri tabanına (shard = 1).
const wr = (args, db = 'agently-media') => execFileSync('npx', ['wrangler', 'd1', 'execute', db, where, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const meta = [];
const q = (s) => (s == null ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`);
const now = Date.now();
const dir = mkdtempSync(join(tmpdir(), 'gal-'));
let part = [];
let size = 0;
let k = 0;
const flush = () => {
  if (!part.length) return;
  const file = join(dir, `p${k++}.sql`);
  writeFileSync(file, part.join('\n') + '\n');
  for (let attempt = 0; ; attempt++) {
    try {
      wr(['-y', '--file', file]);
      break;
    } catch (e) {
      if (attempt >= 5) throw e;
      console.log('tekrar deneniyor…');
      execFileSync('sleep', ['200']);
    }
  }
  console.log(`parça ${k} gönderildi`);
  part = [];
  size = 0;
};
const push = (line) => {
  part.push(line);
  size += line.length;
  if (size > 20_000_000) flush();
};
const addFile = (name, path, type) => {
  const buf = readFileSync(path);
  const n = Math.max(1, Math.ceil(buf.length / CHUNK));
  push(`DELETE FROM media_chunks WHERE name = ${q(name)};`);
  meta.push(`DELETE FROM media_files WHERE name = ${q(name)};`);
  for (let i = 0; i < n; i++) push(`INSERT INTO media_chunks (name, idx, data) VALUES (${q(name)}, ${i}, X'${buf.subarray(i * CHUNK, (i + 1) * CHUNK).toString('hex')}');`);
  // Dosya kaydı en son: parçalar eksikse görünmez.
  meta.push(`INSERT INTO media_files (name, content_type, size, chunks, created_at, chunk_size, shard) VALUES (${q(name)}, ${q(type)}, ${buf.length}, ${n}, ${now}, ${CHUNK}, 1);`);
};
for (const [i, it] of list.entries()) {
  const id = `${now.toString(36)}-${i}`;
  const name = `vid-${id}.mp4`;
  const thumb = it.thumb ? `vidthumb-${id}.jpg` : null;
  addFile(name, it.file, 'video/mp4');
  if (thumb) addFile(thumb, it.thumb, 'image/jpeg');
  meta.push(`INSERT OR REPLACE INTO gallery_inbox (name, thumb, kind, topic, provider_name, prompt, ref, created_at) VALUES (${q(name)}, ${q(thumb)}, 'video', ${q(it.topic)}, '3D video', ${q(it.prompt)}, ${q(it.ref)}, ${now + i});`);
}
flush();
// Dosya bilgileri en son: parçalar tamamlanmadan görünmez.
const metaFile = join(dir, 'meta.sql');
writeFileSync(metaFile, meta.join('\n') + '\n');
wr(['-y', '--file', metaFile], 'agently');
console.log(`${list.length} dosya Galeri'ye gönderildi`);
