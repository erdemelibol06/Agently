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
