/** Uygulama API'si: görseller, şifreli anahtarlar, dış bağlantı aracısı. Oturum index.ts'te denetlenir. */
import { rateLimit } from './security';
import { decryptSecret, encryptSecret, json, now, type Env } from './util';
import type { Session } from './auth';
import { handleSync } from './sync';
import { handleAutomation } from './automation';
import { parseRange } from './range';
import { chunkDb, deleteMediaFully, writeShard } from './media';
import { handleLinkedIn } from './linkedin';
import { handleProduction } from './production';
import { handlePush } from './push';
import { handleBackups } from './backup';
import { handleHealth } from './health';

const CHUNK = 1_000_000;
const MAX_MEDIA = 100 * 1024 * 1024;
const NAME_RE = /^[a-z0-9][a-z0-9._-]{0,120}$/i;
const SECRET_RE = /^[a-z0-9_]{1,80}$/i;
const ALLOWED_TYPES = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|quicktime)|audio\/(mpeg|mp4|aac|wav)|application\/(zip|json))$/;

function typeFor(name: string, given: string | null): string {
  const g = (given ?? '').split(';')[0].trim().toLowerCase();
  if (ALLOWED_TYPES.test(g)) return g;
  const ext = name.split('.').pop()?.toLowerCase();
  const m: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', mp3: 'audio/mpeg', m4a: 'audio/mp4', zip: 'application/zip', json: 'application/json' };
  return m[ext ?? ''] ?? 'application/octet-stream';
}

async function mediaRoute(env: Env, req: Request, name: string): Promise<Response> {
  if (!NAME_RE.test(name) || name.includes('..')) return json({ error: 'Geçersiz ad' }, 400);
  if (req.method === 'GET' || req.method === 'HEAD') {
    const meta = await env.DB.prepare('SELECT content_type, size, chunks, chunk_size, shard FROM media_files WHERE name = ? AND deleted_at IS NULL').bind(name).first<{ content_type: string; size: number; chunks: number; chunk_size: number | null; shard: number }>();
    if (!meta) return json({ error: 'Bulunamadı' }, 404);
    const etag = `"${name}-${meta.size}"`;
    const headers: Record<string, string> = {
      'Content-Type': meta.content_type,
      'Content-Length': String(meta.size),
      ETag: etag,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Disposition': 'inline',
    };
    headers['Accept-Ranges'] = 'bytes';
    if (req.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
    if (req.method === 'HEAD') return new Response(null, { headers });
    // Bayt aralığı (iPhone Safari videoyu yalnızca böyle oynatır).
    const range = parseRange(req.headers.get('Range'), meta.size);
    if (range === 'bad') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${meta.size}` } });
    const from = range ? range.start : 0;
    const to = range ? range.end : meta.size - 1;
    if (range) {
      headers['Content-Range'] = `bytes ${from}-${to}/${meta.size}`;
      headers['Content-Length'] = String(to - from + 1);
    }
    // Yalnızca gereken parçalar sırayla akıtılır (büyük videolar belleğe tümüyle alınmaz).
    const size = meta.chunk_size || CHUNK;
    const first = Math.floor(from / size);
    const last = Math.min(meta.chunks - 1, Math.floor(to / size));
    const stream = new ReadableStream<Uint8Array>({
      async start(ctrl) {
        for (let i = first; i <= last; i++) {
          const r = await chunkDb(env, meta.shard).prepare('SELECT data FROM media_chunks WHERE name = ? AND idx = ?').bind(name, i).first<{ data: ArrayBuffer | number[] }>();
          if (!r) break;
          const buf = r.data instanceof ArrayBuffer ? new Uint8Array(r.data) : Uint8Array.from(r.data);
          const base = i * size;
          ctrl.enqueue(buf.subarray(Math.max(0, from - base), Math.min(buf.length, to - base + 1)));
        }
        ctrl.close();
      },
    });
    return new Response(stream, { status: range ? 206 : 200, headers });
  }
  if (req.method === 'PUT') {
    const len = Number(req.headers.get('Content-Length') ?? 0);
    if (len > MAX_MEDIA) return json({ error: 'Dosya çok büyük (en fazla 100 MB)' }, 413);
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.length === 0 || buf.length > MAX_MEDIA) return json({ error: 'Dosya boş ya da çok büyük' }, 413);
    const n = Math.ceil(buf.length / CHUNK);
    await deleteMediaFully(env, name);
    const shard = writeShard(env);
    const db = chunkDb(env, shard);
    for (let i = 0; i < n; i += 4) {
      const stmts = [];
      for (let j = i; j < Math.min(n, i + 4); j++) stmts.push(db.prepare('INSERT INTO media_chunks (name, idx, data) VALUES (?, ?, ?)').bind(name, j, buf.subarray(j * CHUNK, (j + 1) * CHUNK)));
      await db.batch(stmts);
    }
    await env.DB.prepare('INSERT INTO media_files (name, content_type, size, chunks, created_at, shard) VALUES (?, ?, ?, ?, ?, ?)').bind(name, typeFor(name, req.headers.get('Content-Type')), buf.length, n, now(), shard).run();
    return json({ ok: true, size: buf.length });
  }
  if (req.method === 'DELETE') {
    // Hemen silinmez: sunucu yedekleri geri yüklenebilsin diye 70 gün saklanır (backup.ts temizler).
    await env.DB.prepare('UPDATE media_files SET deleted_at = ? WHERE name = ? AND deleted_at IS NULL').bind(now(), name).run();
    return json({ ok: true });
  }
  return json({ error: 'Yöntem desteklenmiyor' }, 405);
}

async function secretRoute(env: Env, req: Request, name: string): Promise<Response> {
  if (!SECRET_RE.test(name) || name.startsWith('automation_') || name.startsWith('push_')) return json({ error: 'Geçersiz ad' }, 400);
  if (req.method === 'GET') {
    const r = await env.DB.prepare('SELECT box FROM secrets WHERE name = ?').bind(name).first<{ box: string }>();
    return json({ value: r ? await decryptSecret(env, r.box, 'secret:' + name) : null });
  }
  if (req.method === 'PUT') {
    const body = (await req.json().catch(() => null)) as { value?: unknown } | null;
    const v = typeof body?.value === 'string' ? body.value : '';
    if (v.length > 20_000) return json({ error: 'Çok uzun' }, 413);
    if (!v) {
      await env.DB.prepare('DELETE FROM secrets WHERE name = ?').bind(name).run();
    } else {
      await env.DB.prepare('INSERT INTO secrets (name, box, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET box = excluded.box, updated_at = excluded.updated_at')
        .bind(name, await encryptSecret(env, v, 'secret:' + name), now())
        .run();
    }
    return json({ ok: true });
  }
  return json({ error: 'Yöntem desteklenmiyor' }, 405);
}

/** İstek başlıklarından aracıya özel ya da tehlikeli olanlar dış servise gönderilmez. */
const DROP_REQ = /^(cookie|host|origin|referer|x-agently|x-target-url|content-length|connection|accept-encoding|cf-.*|x-forwarded-.*|x-real-ip|true-client-ip|sec-.*)$/i;
const DROP_RES = /^(set-cookie|set-cookie2|content-encoding|content-length|transfer-encoding|connection|strict-transport-security|content-security-policy|access-control-.*|alt-svc|nel|report-to)$/i;

/**
 * Dış bağlantı aracısı: tarayıcı, yapay zekâ ve sosyal medya servislerine doğrudan bağlanamadığı için
 * (CORS ve sıkı içerik politikası) istekleri sunucu iletir. Yalnızca oturum açmış kullanıcı, yalnızca https,
 * IP adresi ve kendi alan adımız yasak, hız sınırlı. Çerezler iletilmez.
 */
async function proxyRoute(env: Env, req: Request, session: Session): Promise<Response> {
  const target = req.headers.get('X-Target-Url') ?? '';
  let u: URL;
  try {
    u = new URL(target);
  } catch {
    return json({ error: 'Geçersiz adres' }, 400);
  }
  // Sondaki nokta ("alan.adi.") aynı adrestir: denetimler atlatılmasın.
  const host = u.hostname.toLowerCase().replace(/\.+$/, '');
  const self = new URL(req.url).hostname;
  if (
    u.protocol !== 'https:' ||
    u.username || u.password ||
    (u.port && u.port !== '443') ||
    /^[\d.]+$/.test(host) || host.includes(':') || host.startsWith('[') ||
    host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') ||
    host === self || host.endsWith('.workers.dev') || [env.PUBLIC_ORIGIN, env.LEGACY_ORIGIN].some((o) => o && new URL(o).hostname === host)
  ) {
    return json({ error: 'Bu adrese bağlanılamaz' }, 400);
  }
  if (!(await rateLimit(env, `proxy:${session.idHash.slice(0, 16)}`, 600, 10 * 60_000))) return json({ error: 'Çok fazla istek' }, 429);
  const headers = new Headers();
  req.headers.forEach((v, k) => { if (!DROP_REQ.test(k)) headers.set(k, v); });
  const init: RequestInit = { method: req.method, headers, redirect: 'follow' };
  if (req.method !== 'GET' && req.method !== 'HEAD') init.body = req.body;
  let res: Response;
  try {
    res = await fetch(u.toString(), init);
  } catch {
    return json({ error: 'Servise ulaşılamadı' }, 502);
  }
  const out = new Headers();
  res.headers.forEach((v, k) => { if (!DROP_RES.test(k)) out.set(k, v); });
  out.set('Cache-Control', 'no-store');
  out.set('X-Content-Type-Options', 'nosniff');
  // Dış içerik bizim alan adımızda sayfa olarak çalışmasın.
  out.set('Content-Disposition', 'attachment');
  out.set('X-Proxy-Final-Url', res.url);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}

/** Bozuk yüzde kodlamasında (ör. "%E0") 500 yerine geçersiz ad (400) dönsün. */
function decodeName(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return '';
  }
}

export async function handleApi(env: Env, req: Request, path: string, session: Session): Promise<Response | null> {
  if (path === '/api/ping') return json({ ok: true, kind: session.kind });
  if (path === '/api/proxy') return proxyRoute(env, req, session);
  if (path.startsWith('/api/sync')) return handleSync(env, req, path, session);
  if (path.startsWith('/api/automation/linkedin')) return handleLinkedIn(env, req, path);
  if (path.startsWith('/api/automation/production')) return handleProduction(env, req, path);
  if (path.startsWith('/api/automation/')) return handleAutomation(env, req, path);
  if (path.startsWith('/api/push/')) return handlePush(env, req, path);
  if (path.startsWith('/api/backups')) return handleBackups(env, req, path);
  if (path === '/api/log' || path.startsWith('/api/health')) return handleHealth(env, req, path, session);
  if (path === '/api/media' && req.method === 'GET') {
    const r = await env.DB.prepare('SELECT name, size FROM media_files WHERE deleted_at IS NULL').all<{ name: string; size: number }>();
    return json({ files: r.results });
  }
  if (path === '/api/gallery-inbox' && req.method === 'GET') {
    const r = await env.DB.prepare('SELECT name, thumb, kind, topic, provider_name, prompt, ref FROM gallery_inbox i WHERE EXISTS (SELECT 1 FROM media_files m WHERE m.name = i.name AND m.deleted_at IS NULL) ORDER BY created_at').all();
    return json({ items: r.results });
  }
  if (path.startsWith('/api/media/')) return mediaRoute(env, req, decodeName(path.slice(11)));
  if (path.startsWith('/api/secrets/')) return secretRoute(env, req, decodeName(path.slice(13)));
  return null;
}
