/**
 * Durum ekranı için sunucu bilgileri: zamanlayıcı, eşitleme, depolama, yedekler, Instagram aktarımı,
 * Facebook anahtarının geçerliliği, bildirim cihazları ve uygulamada oluşan son hatalar.
 * Gizli değerler (anahtarlar) asla döndürülmez.
 */
import { getMeta, setMeta } from './automation';
import { rateLimit } from './security';
import { decryptSecret, json, now, HOUR, DAY, type Env } from './util';
import type { Session } from './auth';

const GRAPH = 'https://graph.facebook.com/v23.0';

interface FbInfo { at: number; valid: boolean | null; expiresAt: number | null; dataAccessExpiresAt: number | null; error: string | null }

/** Sunucudaki Sayfa anahtarının durumu (saatte bir sorulur). */
async function fbTokenInfo(env: Env, force = false): Promise<FbInfo | null> {
  const r = await env.DB.prepare("SELECT box FROM secrets WHERE name = 'automation_ig'").first<{ box: string }>();
  if (!r) return null;
  const cached = await getMeta<FbInfo>(env, 'fb_token_info');
  if (!force && cached && now() - cached.at < HOUR) return cached;
  let info: FbInfo = { at: now(), valid: null, expiresAt: null, dataAccessExpiresAt: null, error: null };
  try {
    const cfg = JSON.parse(await decryptSecret(env, r.box, 'secret:automation_ig')) as { token?: string };
    const tok = String(cfg.token ?? '');
    const res = await fetch(`${GRAPH}/debug_token?${new URLSearchParams({ input_token: tok, access_token: tok })}`);
    const j = (await res.json().catch(() => ({}))) as { data?: { is_valid?: boolean; expires_at?: number; data_access_expires_at?: number; error?: { message?: string } }; error?: { message?: string } };
    if (j.data) {
      info = { at: now(), valid: !!j.data.is_valid, expiresAt: j.data.expires_at ? j.data.expires_at * 1000 : 0, dataAccessExpiresAt: j.data.data_access_expires_at ? j.data.data_access_expires_at * 1000 : null, error: j.data.error?.message ?? null };
    } else {
      info = { ...info, valid: false, error: (j.error?.message ?? `HTTP ${res.status}`).replaceAll(tok, '***') };
    }
  } catch (e) {
    info = { ...info, error: e instanceof Error ? e.message : 'Facebook\'a ulaşılamadı' };
  }
  await setMeta(env, 'fb_token_info', info);
  return info;
}

export async function handleHealth(env: Env, req: Request, path: string, session: Session): Promise<Response | null> {
  if (path === '/api/log' && req.method === 'POST') {
    if (!(await rateLimit(env, `log:${session.idHash.slice(0, 16)}`, 30, 10 * 60_000))) return json({ ok: false }, 429);
    const b = (await req.json().catch(() => null)) as { message?: unknown; place?: unknown } | null;
    const message = typeof b?.message === 'string' ? b.message.slice(0, 500) : '';
    if (!message) return json({ ok: false }, 400);
    const place = typeof b?.place === 'string' ? b.place.slice(0, 80) : null;
    const device = (session.name ?? session.kind).slice(0, 40);
    await env.DB.prepare('INSERT INTO client_errors (at, device, place, message) VALUES (?, ?, ?, ?)').bind(now(), device, place, message).run();
    return json({ ok: true });
  }
  if (path === '/api/health/errors' && req.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM client_errors').run();
    return json({ ok: true });
  }
  if (path !== '/api/health' || req.method !== 'GET') return null;
  const force = new URL(req.url).searchParams.get('fresh') === '1';
  const q = <T>(sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).first<T>();
  const [sync, media, deleted, backupsAgg, lastAuto, staticSize, push, errors, release] = await Promise.all([
    q<{ version: number; size: number; updated_at: number; device: string | null }>('SELECT version, size, updated_at, device FROM sync_state WHERE id = 1'),
    q<{ n: number; bytes: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM media_files WHERE deleted_at IS NULL'),
    q<{ n: number; bytes: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM media_files WHERE deleted_at IS NOT NULL'),
    q<{ n: number; bytes: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM backups'),
    q<{ at: number | null }>("SELECT MAX(at) AS at FROM backups WHERE kind = 'auto'"),
    q<{ bytes: number }>("SELECT COALESCE(SUM(size), 0) AS bytes FROM static_files WHERE release = (SELECT value FROM meta WHERE key = 'web_release')"),
    env.DB.prepare('SELECT device, created_at, last_ok, fails FROM push_subs ORDER BY created_at').all(),
    env.DB.prepare('SELECT at, device, place, message FROM client_errors WHERE at > ? ORDER BY at DESC LIMIT 30').bind(now() - 30 * DAY).all(),
    q<{ value: string }>("SELECT value FROM meta WHERE key = 'web_release'"),
  ]);
  // Veri tabanının gerçek boyutu (D1 her sorguda bildirir); yoksa tabloların toplamı.
  const dbSize = Number((errors.meta as { size_after?: number } | undefined)?.size_after ?? 0);
  const mainSize = dbSize > 0 ? dbSize : (media?.bytes ?? 0) + (deleted?.bytes ?? 0) + (backupsAgg?.bytes ?? 0) + (sync?.size ?? 0) + (staticSize?.bytes ?? 0);
  let mediaSize = 0;
  if (env.MEDIA2) {
    const r = await env.MEDIA2.prepare('SELECT 1').all().catch(() => null);
    mediaSize = Number((r?.meta as { size_after?: number } | undefined)?.size_after ?? 0);
  }
  // Sınır her veri tabanı için ayrı: en dolu olan gösterilir.
  const storage = Math.max(mainSize, mediaSize);
  return json({
    serverTime: now(),
    cronLast: (await getMeta<number>(env, 'cron_last')) ?? null,
    release: release?.value ?? null,
    sync: sync ? { version: sync.version, size: sync.size, updatedAt: sync.updated_at, device: sync.device } : null,
    media: { count: media?.n ?? 0, bytes: media?.bytes ?? 0, deletedCount: deleted?.n ?? 0 },
    backups: { count: backupsAgg?.n ?? 0, lastAuto: lastAuto?.at ?? null, last: await getMeta(env, 'backup_last') },
    instagram: { last: await getMeta(env, 'automation_ig_last') },
    facebook: await fbTokenInfo(env, force),
    push: { devices: push.results },
    storage: { bytes: storage, limitBytes: 500 * 1000 * 1000, dbs: env.MEDIA2 ? [mainSize, mediaSize] : [mainSize] }, // ücretsiz planda veri tabanı başına 500 MB
    errors: errors.results,
  });
}

/** Cron: zamanlayıcının çalıştığı an (durum ekranı için) ve eski hata kayıtlarının temizliği. */
export async function healthCron(env: Env): Promise<void> {
  await setMeta(env, 'cron_last', now());
  await env.DB.prepare('DELETE FROM client_errors WHERE at < ?').bind(now() - 30 * DAY).run();
}
