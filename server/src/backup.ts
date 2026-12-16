/**
 * Sunucu yedekleri: eşitleme anlık görüntüsünün (tüm içerik ve ayarlar) kopyası.
 * - Haftada bir otomatik (cron), istenince elle; son 8 otomatik, 5 elle ve 3 "geri yüklemeden önce" yedek saklanır.
 * - Silinen görseller 70 gün saklanır: bu süredeki her yedek görselleriyle geri yüklenebilir.
 * - Geri yükleme: önce o anki durumun yedeği alınır, sonra yedek yeni eşitleme sürümü olur (cihazlar onu alır).
 */
import { getMeta, setMeta } from './automation';
import { json, now, DAY, type Env } from './util';

const CHUNK = 1_000_000;
const KEEP: Record<string, number> = { auto: 8, manual: 5, 'before-restore': 3 };
const MEDIA_KEEP_MS = 70 * DAY;

export async function readSnapshot(env: Env): Promise<Uint8Array | null> {
  const s = await env.DB.prepare('SELECT version, size FROM sync_state WHERE id = 1').first<{ version: number; size: number }>();
  if (!s) return null;
  const rows = await env.DB.prepare('SELECT data FROM sync_chunks WHERE version = ? ORDER BY idx').bind(s.version).all<{ data: ArrayBuffer | number[] }>();
  return join(rows.results, s.size);
}

function join(rows: { data: ArrayBuffer | number[] }[], size: number): Uint8Array {
  const body = new Uint8Array(size);
  let off = 0;
  for (const r of rows) {
    const part = r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data);
    body.set(part, off);
    off += part.length;
  }
  if (off !== size) throw new Error('Veri eksik');
  return body;
}

export async function decodeSnapshotBytes(bytes: Uint8Array): Promise<unknown> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

function summarize(snap: unknown): string {
  const t = (snap as { tables?: Record<string, unknown[]> })?.tables ?? {};
  const n = (k: string) => (Array.isArray(t[k]) ? t[k].length : 0);
  return JSON.stringify({ posts: n('posts'), gallery: n('gallery'), pool: n('pool_items'), past: n('past_posts') });
}

export async function createBackup(env: Env, kind: 'auto' | 'manual' | 'before-restore'): Promise<{ id: number } | null> {
  const s = await env.DB.prepare('SELECT version, size, chunks, device FROM sync_state WHERE id = 1').first<{ version: number; size: number; chunks: number; device: string | null }>();
  if (!s) return null;
  const bytes = await readSnapshot(env);
  if (!bytes) return null;
  let summary = '{}';
  try {
    summary = summarize(await decodeSnapshotBytes(bytes));
  } catch {
    // Özet yalnızca bilgi amaçlı.
  }
  const n = Math.ceil(bytes.length / CHUNK);
  const ins = await env.DB.prepare('INSERT INTO backups (at, kind, version, size, chunks, device, summary) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(now(), kind, s.version, bytes.length, n, s.device, summary).run();
  const id = Number(ins.meta.last_row_id);
  for (let i = 0; i < n; i += 4) {
    const stmts = [];
    for (let j = i; j < Math.min(n, i + 4); j++) stmts.push(env.DB.prepare('INSERT INTO backup_chunks (backup_id, idx, data) VALUES (?, ?, ?)').bind(id, j, bytes.subarray(j * CHUNK, (j + 1) * CHUNK)));
    await env.DB.batch(stmts);
  }
  await prune(env, kind);
  return { id };
}

async function prune(env: Env, kind: string) {
  const old = await env.DB.prepare('SELECT id FROM backups WHERE kind = ? ORDER BY at DESC LIMIT -1 OFFSET ?').bind(kind, KEEP[kind] ?? 5).all<{ id: number }>();
  for (const r of old.results) await deleteBackup(env, r.id);
}

async function deleteBackup(env: Env, id: number) {
  await env.DB.batch([env.DB.prepare('DELETE FROM backup_chunks WHERE backup_id = ?').bind(id), env.DB.prepare('DELETE FROM backups WHERE id = ?').bind(id)]);
}

async function restoreBackup(env: Env, id: number): Promise<{ version: number }> {
  const b = await env.DB.prepare('SELECT size FROM backups WHERE id = ?').bind(id).first<{ size: number }>();
  if (!b) throw new Error('Yedek bulunamadı');
  const rows = await env.DB.prepare('SELECT data FROM backup_chunks WHERE backup_id = ? ORDER BY idx').bind(id).all<{ data: ArrayBuffer | number[] }>();
  const bytes = join(rows.results, b.size);
  await createBackup(env, 'before-restore');
  const s = await env.DB.prepare('SELECT version FROM sync_state WHERE id = 1').first<{ version: number }>();
  const current = s?.version ?? 0;
  const next = current + 1;
  const n = Math.ceil(bytes.length / CHUNK);
  for (let i = 0; i < n; i += 4) {
    const stmts = [];
    for (let j = i; j < Math.min(n, i + 4); j++) stmts.push(env.DB.prepare('INSERT OR REPLACE INTO sync_chunks (version, idx, data) VALUES (?, ?, ?)').bind(next, j, bytes.subarray(j * CHUNK, (j + 1) * CHUNK)));
    await env.DB.batch(stmts);
  }
  const upd = await env.DB.prepare(
    "INSERT INTO sync_state (id, version, size, chunks, device, updated_at) VALUES (1, ?, ?, ?, 'Sunucu yedeği', ?) ON CONFLICT(id) DO UPDATE SET version = excluded.version, size = excluded.size, chunks = excluded.chunks, device = excluded.device, updated_at = excluded.updated_at WHERE sync_state.version = ?",
  )
    .bind(next, bytes.length, n, now(), current)
    .run();
  if (!upd.meta.changes) {
    await env.DB.prepare('DELETE FROM sync_chunks WHERE version = ?').bind(next).run();
    throw new Error('Tam o sırada başka bir cihaz veri gönderdi. Yeniden deneyin.');
  }
  await env.DB.prepare('DELETE FROM sync_chunks WHERE version < ?').bind(next).run();
  // Yedekteki görseller silinmiş olabilir: geri getirilir (70 gün saklanıyorlar).
  await env.DB.prepare('UPDATE media_files SET deleted_at = NULL WHERE deleted_at IS NOT NULL').run();
  return { version: next };
}

export async function handleBackups(env: Env, req: Request, path: string): Promise<Response | null> {
  if (path === '/api/backups' && req.method === 'GET') {
    const r = await env.DB.prepare('SELECT id, at, kind, version, size, device, summary FROM backups ORDER BY at DESC').all<{ id: number; at: number; kind: string; version: number; size: number; device: string | null; summary: string | null }>();
    return json({
      backups: r.results.map((b) => ({ ...b, summary: b.summary ? JSON.parse(b.summary) : null })),
      last: await getMeta(env, 'backup_last'),
    });
  }
  if (path === '/api/backups' && req.method === 'POST') {
    const r = await createBackup(env, 'manual');
    if (!r) return json({ error: 'Sunucuda henüz eşitlenmiş veri yok.' }, 404);
    return json({ ok: true, id: r.id });
  }
  const m = /^\/api\/backups\/(\d+)(\/restore)?$/.exec(path);
  if (!m) return null;
  const id = Number(m[1]);
  if (m[2] && req.method === 'POST') {
    try {
      return json({ ok: true, ...(await restoreBackup(env, id)) });
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'Geri yüklenemedi' }, 409);
    }
  }
  if (!m[2] && req.method === 'DELETE') {
    await deleteBackup(env, id);
    return json({ ok: true });
  }
  return json({ error: 'Yöntem desteklenmiyor' }, 405);
}

/** Cron: haftada bir yedek (son otomatik yedekten 7 gün geçtiyse), eski silinmiş görsellerin temizliği. */
export async function backupCron(env: Env): Promise<void> {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM media_chunks WHERE name IN (SELECT name FROM media_files WHERE deleted_at IS NOT NULL AND deleted_at < ?)').bind(t - MEDIA_KEEP_MS),
    env.DB.prepare('DELETE FROM media_files WHERE deleted_at IS NOT NULL AND deleted_at < ?').bind(t - MEDIA_KEEP_MS),
  ]);
  const last = await env.DB.prepare("SELECT MAX(at) AS at FROM backups WHERE kind = 'auto'").first<{ at: number | null }>();
  if (last?.at && t - last.at < 7 * DAY) return;
  // Başarısız denemeden sonra 6 saat beklenir (her 5 dakikada denenmesin).
  const prev = await getMeta<{ at: number; ok: boolean }>(env, 'backup_last');
  if (prev && !prev.ok && t - prev.at < 6 * 3600_000) return;
  try {
    const r = await createBackup(env, 'auto');
    await setMeta(env, 'backup_last', r ? { at: t, ok: true, message: 'Haftalık yedek alındı' } : { at: t, ok: true, message: 'Yedeklenecek veri yok' });
  } catch (e) {
    await setMeta(env, 'backup_last', { at: t, ok: false, message: `Haftalık yedek alınamadı: ${e instanceof Error ? e.message : 'bilinmeyen hata'}` });
  }
}
