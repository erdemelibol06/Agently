/** Web uygulaması dosyalarını D1'den sunar (yalnızca oturum açıkken çağrılır). */
import type { Env } from './util';

interface Meta { content_type: string; size: number; etag: string; chunks: number }
const cache = new Map<string, { meta: Meta; body: Uint8Array }>();
let cacheBytes = 0;
const CACHE_MAX = 40 * 1024 * 1024;
let releaseCache: { value: string | null; at: number } = { value: null, at: 0 };

async function activeRelease(env: Env): Promise<string | null> {
  if (Date.now() - releaseCache.at < 30_000) return releaseCache.value;
  const r = await env.DB.prepare("SELECT value FROM meta WHERE key = 'web_release'").first<{ value: string }>();
  releaseCache = { value: r?.value ?? null, at: Date.now() };
  return releaseCache.value;
}

async function load(env: Env, release: string, path: string): Promise<{ meta: Meta; body: Uint8Array } | null> {
  const key = release + path;
  const hit = cache.get(key);
  if (hit) return hit;
  const meta = await env.DB.prepare('SELECT content_type, size, etag, chunks FROM static_files WHERE release = ? AND path = ?').bind(release, path).first<Meta>();
  if (!meta) return null;
  const rows = await env.DB.prepare('SELECT data FROM static_chunks WHERE release = ? AND path = ? ORDER BY idx').bind(release, path).all<{ data: ArrayBuffer | number[] }>();
  const body = new Uint8Array(meta.size);
  let off = 0;
  for (const r of rows.results) {
    const part = r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data);
    body.set(part, off);
    off += part.length;
  }
  if (off !== meta.size) throw new Error('eksik dosya: ' + path);
  const entry = { meta, body };
  if (meta.size < 4 * 1024 * 1024 && cacheBytes + meta.size < CACHE_MAX) {
    cache.set(key, entry);
    cacheBytes += meta.size;
  }
  return entry;
}

export async function serveStatic(env: Env, req: Request, path: string): Promise<Response> {
  const release = await activeRelease(env);
  if (!release) return new Response('Web uygulaması henüz yüklenmedi.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  let p = decodeURIComponent(path);
  if (p.includes('..') || p.includes('\0')) return new Response('Bulunamadı', { status: 404 });
  if (p.endsWith('/')) p += 'index.html';
  let f = await load(env, release, p);
  if (!f && !/\.[a-z0-9]+$/i.test(p)) f = (await load(env, release, p + '.html')) ?? (await load(env, release, '/index.html'));
  if (!f) return new Response('Bulunamadı', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const etag = `"${f.meta.etag}"`;
  const immutable = p.startsWith('/_expo/static/') || p.startsWith('/assets/');
  const headers = { 'Content-Type': f.meta.content_type, ETag: etag, 'Cache-Control': immutable ? 'private, max-age=31536000, immutable' : 'private, no-cache' };
  if (req.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
  return new Response(req.method === 'HEAD' ? null : f.body, { headers });
}
