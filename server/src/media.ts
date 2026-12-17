import type { Env } from './util';

/** Sunucudaki görseli bayt olarak okur (silinmişse ya da eksikse null). */
export async function readMediaBytes(env: Env, name: string): Promise<Uint8Array | null> {
  const meta = await env.DB.prepare('SELECT size, chunks FROM media_files WHERE name = ? AND deleted_at IS NULL').bind(name).first<{ size: number; chunks: number }>();
  if (!meta) return null;
  const out = new Uint8Array(meta.size);
  let off = 0;
  for (let i = 0; i < meta.chunks; i++) {
    const r = await env.DB.prepare('SELECT data FROM media_chunks WHERE name = ? AND idx = ?').bind(name, i).first<{ data: ArrayBuffer | number[] }>();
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
  const stmts = [];
  for (let i = 0; i < n; i++) stmts.push(env.DB.prepare('INSERT INTO media_chunks (name, idx, data) VALUES (?, ?, ?)').bind(name, i, bytes.subarray(i * CHUNK, (i + 1) * CHUNK)));
  stmts.push(env.DB.prepare('INSERT INTO media_files (name, content_type, size, chunks, created_at) VALUES (?, ?, ?, ?, ?)').bind(name, type, bytes.length, n, Date.now()));
  await env.DB.batch(stmts);
  return name;
}
