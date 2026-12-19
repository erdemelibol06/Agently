import type { Env } from './util';

/** Parçaların durduğu veri tabanı: 0 = ana, 1 = agently-media. */
export function chunkDb(env: Env, shard: number | null | undefined): D1Database {
  return shard === 1 && env.MEDIA2 ? env.MEDIA2 : env.DB;
}

/** Yeni dosyalar ikinci veri tabanına yazılır (bağlıysa). */
export function writeShard(env: Env): number {
  return env.MEDIA2 ? 1 : 0;
}

/** Dosyanın parçalarını (hangi veri tabanındaysa) siler; bilgi satırına dokunmaz. */
export async function deleteChunks(env: Env, name: string): Promise<void> {
  const row = await env.DB.prepare('SELECT shard FROM media_files WHERE name = ?').bind(name).first<{ shard: number }>();
  await chunkDb(env, row?.shard).prepare('DELETE FROM media_chunks WHERE name = ?').bind(name).run();
  // Yarım kalmış eski yazımlar için diğer veri tabanında da temizlik.
  if (env.MEDIA2) await chunkDb(env, row?.shard === 1 ? 0 : 1).prepare('DELETE FROM media_chunks WHERE name = ?').bind(name).run();
}

/** Dosyayı tümüyle siler (parçalar + bilgi). */
export async function deleteMediaFully(env: Env, name: string): Promise<void> {
  await deleteChunks(env, name);
  await env.DB.prepare('DELETE FROM media_files WHERE name = ?').bind(name).run();
}

/** Sunucudaki görseli bayt olarak okur (silinmişse ya da eksikse null). */
export async function readMediaBytes(env: Env, name: string): Promise<Uint8Array | null> {
  const meta = await env.DB.prepare('SELECT size, chunks, shard FROM media_files WHERE name = ? AND deleted_at IS NULL').bind(name).first<{ size: number; chunks: number; shard: number }>();
  if (!meta) return null;
  const db = chunkDb(env, meta.shard);
  const out = new Uint8Array(meta.size);
  let off = 0;
  for (let i = 0; i < meta.chunks; i++) {
    const r = await db.prepare('SELECT data FROM media_chunks WHERE name = ? AND idx = ?').bind(name, i).first<{ data: ArrayBuffer | number[] }>();
    if (!r) return null;
    const part = r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data);
    out.set(part, off);
    off += part.length;
  }
  return off === meta.size ? out : null;
}

const CHUNK = 1_000_000;

/** Sunucuda yeni görsel kaydeder; adı döner. */
export async function saveMedia(env: Env, prefix: string, ext: string, bytes: Uint8Array): Promise<string> {
  const rand = crypto.getRandomValues(new Uint8Array(6)).reduce((s, b) => s + b.toString(36).padStart(2, '0'), '');
  const name = `${prefix}-${Date.now().toString(36)}-${rand}.${ext}`.toLowerCase();
  const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  const n = Math.max(1, Math.ceil(bytes.length / CHUNK));
  const shard = writeShard(env);
  const db = chunkDb(env, shard);
  const stmts = [];
  for (let i = 0; i < n; i++) stmts.push(db.prepare('INSERT INTO media_chunks (name, idx, data) VALUES (?, ?, ?)').bind(name, i, bytes.subarray(i * CHUNK, (i + 1) * CHUNK)));
  await db.batch(stmts);
  await env.DB.prepare('INSERT INTO media_files (name, content_type, size, chunks, created_at, shard) VALUES (?, ?, ?, ?, ?, ?)').bind(name, type, bytes.length, n, Date.now(), shard).run();
  return name;
}

/**
 * Cron: eski dosyaları ana veri tabanından ikinci veri tabanına azar azar taşır (ana veri tabanında yer açılır).
 * Her çalışmada en fazla ~maxBytes; önce parçalar yazılır, sonra shard güncellenir, en son eskiler silinir.
 */
export async function moveMediaCron(env: Env, maxBytes = 12_000_000): Promise<number> {
  if (!env.MEDIA2) return 0;
  const rows = await env.DB.prepare('SELECT name, chunks, size FROM media_files WHERE shard = 0 ORDER BY size DESC LIMIT 40').all<{ name: string; chunks: number; size: number }>();
  let moved = 0;
  for (const f of rows.results ?? []) {
    if (moved > 0 && moved + f.size > maxBytes) continue;
    await env.MEDIA2.prepare('DELETE FROM media_chunks WHERE name = ?').bind(f.name).run();
    let ok = true;
    for (let i = 0; i < f.chunks; i += 4) {
      const stmts = [];
      for (let j = i; j < Math.min(f.chunks, i + 4); j++) {
        const r = await env.DB.prepare('SELECT data FROM media_chunks WHERE name = ? AND idx = ?').bind(f.name, j).first<{ data: ArrayBuffer | number[] }>();
        if (!r) { ok = false; break; }
        stmts.push(env.MEDIA2.prepare('INSERT INTO media_chunks (name, idx, data) VALUES (?, ?, ?)').bind(f.name, j, r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data)));
      }
      if (!ok) break;
      await env.MEDIA2.batch(stmts);
    }
    if (!ok) {
      await env.MEDIA2.prepare('DELETE FROM media_chunks WHERE name = ?').bind(f.name).run();
      continue;
    }
    const upd = await env.DB.prepare('UPDATE media_files SET shard = 1 WHERE name = ? AND shard = 0 AND chunks = ?').bind(f.name, f.chunks).run();
    if (!upd.meta.changes) {
      // Bu arada dosya değişti ya da silindi: kopya geri alınır.
      await env.MEDIA2.prepare('DELETE FROM media_chunks WHERE name = ?').bind(f.name).run();
      continue;
    }
    await env.DB.prepare('DELETE FROM media_chunks WHERE name = ?').bind(f.name).run();
    moved += f.size;
    if (moved >= maxBytes) break;
  }
  return moved;
}
