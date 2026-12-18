/** Eşitleme: tek bir anlık görüntü, sürüm numarasıyla. Eski sürüme göre gönderilen değişiklik reddedilir (409). */
import { json, now, type Env } from './util';
import type { Session } from './auth';

const CHUNK = 1_000_000;
const MAX = 80 * 1024 * 1024;

interface State { version: number; size: number; chunks: number; device: string | null; updated_at: number }

async function state(env: Env): Promise<State | null> {
  return env.DB.prepare('SELECT version, size, chunks, device, updated_at FROM sync_state WHERE id = 1').first<State>();
}

/**
 * Yeni anlık görüntüyü "base" sürümünün üstüne yazar; sürüm o arada değiştiyse null (çakışma).
 * Parçalar önce geçici (negatif) sürüme yazılır, sürüm ilerletme ve parçaların asıl sürüme taşınması
 * tek işlemde yapılır: aynı anda iki cihaz gönderse bile birinin parçaları diğerininkine karışmaz ve
 * kaybeden taraf kazananın verisini silemez.
 */
export async function commitSnapshot(env: Env, buf: Uint8Array, base: number, device: string): Promise<number | null> {
  const next = base + 1;
  const t = now();
  const tmp = -(t * 1000 + Math.floor(Math.random() * 1000));
  const n = Math.ceil(buf.length / CHUNK);
  const stillBase = 'COALESCE((SELECT version FROM sync_state WHERE id = 1), 0) = ?';
  let committed = false;
  try {
    for (let i = 0; i < n; i += 4) {
      const stmts = [];
      for (let j = i; j < Math.min(n, i + 4); j++) stmts.push(env.DB.prepare('INSERT INTO sync_chunks (version, idx, data) VALUES (?, ?, ?)').bind(tmp, j, buf.subarray(j * CHUNK, (j + 1) * CHUNK)));
      await env.DB.batch(stmts);
    }
    const res = await env.DB.batch([
      // Yarım kalmış eski bir denemenin artıkları (yalnızca sürüm hâlâ "base" ise).
      env.DB.prepare(`DELETE FROM sync_chunks WHERE version = ? AND ${stillBase}`).bind(next, base),
      env.DB.prepare(`UPDATE sync_chunks SET version = ? WHERE version = ? AND ${stillBase}`).bind(next, tmp, base),
      env.DB.prepare(
        'INSERT INTO sync_state (id, version, size, chunks, device, updated_at) VALUES (1, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET version = excluded.version, size = excluded.size, chunks = excluded.chunks, device = excluded.device, updated_at = excluded.updated_at WHERE sync_state.version = ?',
      ).bind(next, buf.length, n, device, t, base),
    ]);
    committed = !!res[2]?.meta.changes;
  } finally {
    if (!committed) await env.DB.prepare('DELETE FROM sync_chunks WHERE version = ?').bind(tmp).run().catch(() => {});
  }
  if (!committed) return null;
  // Eski sürümler ve bir saatten eski, yarım kalmış geçici parçalar.
  await env.DB.prepare('DELETE FROM sync_chunks WHERE (version >= 0 AND version < ?) OR (version < 0 AND version > ?)').bind(next, -((t - 3_600_000) * 1000)).run();
  return next;
}

export async function handleSync(env: Env, req: Request, path: string, session: Session): Promise<Response | null> {
  if (path === '/api/sync/meta' && req.method === 'GET') {
    const s = await state(env);
    return json({ version: s?.version ?? 0, size: s?.size ?? 0, device: s?.device ?? null, updatedAt: s?.updated_at ?? null });
  }
  if (path !== '/api/sync') return null;
  if (req.method === 'GET') {
    const s = await state(env);
    if (!s) return json({ error: 'Henüz eşitlenmiş veri yok' }, 404);
    const rows = await env.DB.prepare('SELECT data FROM sync_chunks WHERE version = ? ORDER BY idx').bind(s.version).all<{ data: ArrayBuffer | number[] }>();
    const body = new Uint8Array(s.size);
    let off = 0;
    for (const r of rows.results) {
      const part = r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data);
      body.set(part, off);
      off += part.length;
    }
    if (off !== s.size) return json({ error: 'Eşitleme verisi eksik' }, 500);
    return new Response(body, { headers: { 'Content-Type': 'application/octet-stream', 'X-Sync-Version': String(s.version), 'Cache-Control': 'no-store' } });
  }
  if (req.method === 'PUT') {
    const base = Number(req.headers.get('X-Base-Version'));
    if (!Number.isInteger(base) || base < 0) return json({ error: 'Geçersiz sürüm' }, 400);
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX) return json({ error: 'Veri boş ya da çok büyük' }, 413);
    const s = await state(env);
    const current = s?.version ?? 0;
    if (base !== current) return json({ error: 'conflict', version: current, device: s?.device ?? null }, 409);
    const device = (req.headers.get('X-Device') ?? session.name ?? session.kind).replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40);
    const next = await commitSnapshot(env, buf, current, device);
    if (next === null) {
      const s2 = await state(env);
      return json({ error: 'conflict', version: s2?.version ?? 0, device: s2?.device ?? null }, 409);
    }
    return json({ ok: true, version: next });
  }
  return json({ error: 'Yöntem desteklenmiyor' }, 405);
}
