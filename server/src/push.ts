/**
 * Web bildirimleri: abonelikler, tercihler, deneme bildirimi ve zamanlanmış bildirimler (cron, 5 dakikada bir).
 * - Paylaşım saati: planlı içerik saatinde
 * - Sorunlar: Instagram aktarımı/Facebook bağlantısı hatası, yedek alınamadı
 * - Planlama: sabah 09:00'da önümüzdeki 3 günde boş gün varsa
 * VAPID anahtarları ilk kullanımda üretilir ve MASTER_KEY ile şifreli saklanır.
 */
import { getMeta, setMeta } from './automation';
import { decodeSnapshotBytes, readSnapshot } from './backup';
import { duePosts, planWarning, postsFromSnapshot, reminderRef, trDate, type PlannedPost } from './reminders';
import { decryptSecret, encryptSecret, json, now, sha256Hex, type Env } from './util';
import { generateVapidKeys, isPushEndpoint, sendPush, type PushMessage, type VapidKeys } from './webpush';

const VAPID = 'push_vapid';

export interface PushPrefs {
  post: boolean;
  problems: boolean;
  plan: boolean;
}
const DEFAULT_PREFS: PushPrefs = { post: true, problems: true, plan: true };

async function vapid(env: Env): Promise<VapidKeys> {
  const r = await env.DB.prepare('SELECT box FROM secrets WHERE name = ?').bind(VAPID).first<{ box: string }>();
  if (r) return JSON.parse(await decryptSecret(env, r.box, 'secret:' + VAPID)) as VapidKeys;
  const keys = await generateVapidKeys();
  // Aynı anda iki istek üretirse ilk yazılan kalır.
  await env.DB.prepare('INSERT OR IGNORE INTO secrets (name, box, updated_at) VALUES (?, ?, ?)').bind(VAPID, await encryptSecret(env, JSON.stringify(keys), 'secret:' + VAPID), now()).run();
  const again = await env.DB.prepare('SELECT box FROM secrets WHERE name = ?').bind(VAPID).first<{ box: string }>();
  return JSON.parse(await decryptSecret(env, again!.box, 'secret:' + VAPID)) as VapidKeys;
}

export async function getPrefs(env: Env): Promise<PushPrefs> {
  return { ...DEFAULT_PREFS, ...((await getMeta<Partial<PushPrefs>>(env, 'push_prefs')) ?? {}) };
}

/** Bütün abonelere gönderir; geçersizleşen abonelikleri siler. Dönüş: başarılı gönderim sayısı. */
export async function notifyAll(env: Env, origin: string, msg: PushMessage): Promise<number> {
  const subs = await env.DB.prepare('SELECT id, endpoint, p256dh, auth FROM push_subs').all<{ id: string; endpoint: string; p256dh: string; auth: string }>();
  if (subs.results.length === 0) return 0;
  const keys = await vapid(env);
  let ok = 0;
  for (const s of subs.results) {
    let status = 0;
    try {
      status = await sendPush(s, msg, keys, origin);
    } catch {
      status = 0;
    }
    if (status >= 200 && status < 300) {
      ok++;
      await env.DB.prepare('UPDATE push_subs SET last_ok = ?, fails = 0 WHERE id = ?').bind(now(), s.id).run();
    } else if (status === 404 || status === 410 || status === 400 || status === 403) {
      await env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(s.id).run();
    } else {
      await env.DB.prepare('UPDATE push_subs SET fails = fails + 1 WHERE id = ?').bind(s.id).run();
      await env.DB.prepare('DELETE FROM push_subs WHERE id = ? AND fails >= 20').bind(s.id).run();
    }
  }
  return ok;
}

export async function handlePush(env: Env, req: Request, path: string): Promise<Response | null> {
  const origin = new URL(req.url).origin;
  if (path === '/api/push/key' && req.method === 'GET') return json({ publicKey: (await vapid(env)).publicKey });
  if (path === '/api/push/subscribe' && req.method === 'POST') {
    const b = (await req.json().catch(() => null)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; device?: unknown } | null;
    const endpoint = typeof b?.endpoint === 'string' ? b.endpoint : '';
    const p256dh = typeof b?.keys?.p256dh === 'string' ? b.keys.p256dh : '';
    const auth = typeof b?.keys?.auth === 'string' ? b.keys.auth : '';
    if (!isPushEndpoint(endpoint) || endpoint.length > 1000 || !/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{20,30}$/.test(auth)) return json({ error: 'Geçersiz abonelik' }, 400);
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first<{ n: number }>();
    if ((count?.n ?? 0) >= 20) return json({ error: 'Çok fazla cihaz kayıtlı' }, 429);
    const device = typeof b?.device === 'string' ? b.device.replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40) : null;
    await env.DB.prepare('INSERT INTO push_subs (id, endpoint, p256dh, auth, device, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device, fails = 0')
      .bind(await sha256Hex(endpoint), endpoint, p256dh, auth, device, now())
      .run();
    return json({ ok: true });
  }
  if (path === '/api/push/unsubscribe' && req.method === 'POST') {
    const b = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
    if (typeof b?.endpoint === 'string') await env.DB.prepare('DELETE FROM push_subs WHERE id = ?').bind(await sha256Hex(b.endpoint)).run();
    return json({ ok: true });
  }
  if (path === '/api/push/status' && req.method === 'POST') {
    // Bu cihaz kayıtlı mı? (uç adresi gövdede; GET'te adres günlüklere düşmesin)
    const b = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
    const row = typeof b?.endpoint === 'string' ? await env.DB.prepare('SELECT last_ok FROM push_subs WHERE id = ?').bind(await sha256Hex(b.endpoint)).first<{ last_ok: number | null }>() : null;
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first<{ n: number }>();
    return json({ registered: !!row, devices: n?.n ?? 0, prefs: await getPrefs(env) });
  }
  if (path === '/api/push/prefs' && req.method === 'PUT') {
    const b = (await req.json().catch(() => null)) as Partial<Record<keyof PushPrefs, unknown>> | null;
    const cur = await getPrefs(env);
    const next: PushPrefs = { post: typeof b?.post === 'boolean' ? b.post : cur.post, problems: typeof b?.problems === 'boolean' ? b.problems : cur.problems, plan: typeof b?.plan === 'boolean' ? b.plan : cur.plan };
    await setMeta(env, 'push_prefs', next);
    return json({ ok: true, prefs: next });
  }
  if (path === '/api/push/test' && req.method === 'POST') {
    const sent = await notifyAll(env, origin, { title: 'Agently', body: 'Deneme bildirimi: bildirimler bu cihaza geliyor.', url: '/', tag: 'deneme' });
    return json({ ok: sent > 0, sent });
  }
  return null;
}

/** Eşitleme sürümü değişince planlı içerik listesini yeniden çıkarır (her 5 dakikada açmamak için). */
interface Planned {
  posts: PlannedPost[];
  /** Sözlük serisi bitti, yeni turdan önce kontrol bekliyor: kontrolün kimliği (tarih), yoksa null. */
  glossaryReview: string | null;
}

/** Eşitleme verisindeki sözlük kontrolü (uygulama terimler bitince yazar). */
export function glossaryReviewOf(snap: unknown): string | null {
  const rows = (snap as { tables?: { app_settings?: { key: string; value: unknown }[] } })?.tables?.app_settings;
  const r = Array.isArray(rows) ? rows.find((x) => x.key === 'glossary_review') : undefined;
  if (!r || typeof r.value !== 'string') return null;
  try {
    const v = JSON.parse(r.value) as { at?: string; missed?: unknown[] };
    return typeof v.at === 'string' ? `${v.at}|${Array.isArray(v.missed) ? v.missed.length : 0}` : null;
  } catch {
    return null;
  }
}

async function planned(env: Env): Promise<Planned> {
  const st = await env.DB.prepare('SELECT version FROM sync_state WHERE id = 1').first<{ version: number }>();
  if (!st) return { posts: [], glossaryReview: null };
  const cached = await getMeta<{ version: number; posts: PlannedPost[]; glossaryReview?: string | null }>(env, 'push_schedule');
  if (cached?.version === st.version) return { posts: cached.posts, glossaryReview: cached.glossaryReview ?? null };
  const bytes = await readSnapshot(env);
  const snap = bytes ? await decodeSnapshotBytes(bytes) : null;
  const posts = snap ? postsFromSnapshot(snap) : [];
  const glossaryReview = snap ? glossaryReviewOf(snap) : null;
  // Yalnızca geleceğe yakın olanlar saklanır (meta değeri küçük kalsın).
  const from = trDate(now() - 86_400_000).date;
  const keep = posts.filter((p) => p.at.slice(0, 10) >= from && (p.status === 'ready' || p.status === 'shared')).slice(0, 400);
  await setMeta(env, 'push_schedule', { version: st.version, posts: keep, glossaryReview });
  return { posts: keep, glossaryReview };
}

/** Cron: zamanı gelen bildirimler. `origin`: VAPID "sub" alanı için sunucunun adresi. */
export async function pushCron(env: Env, origin: string): Promise<void> {
  const subs = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs').first<{ n: number }>();
  if (!subs?.n) return;
  const prefs = await getPrefs(env);
  const t = now();
  const mark = (kind: string, ref: string) => env.DB.prepare('INSERT OR REPLACE INTO automation_done (kind, ref, at) VALUES (?, ?, ?)').bind(kind, ref, t).run();
  const seen = async (kind: string, ref: string) => !!(await env.DB.prepare('SELECT 1 AS x FROM automation_done WHERE kind = ? AND ref = ?').bind(kind, ref).first());
  await env.DB.prepare("DELETE FROM automation_done WHERE kind LIKE 'push_%' AND at < ?").bind(t - 30 * 86_400_000).run();

  const plan = prefs.post || prefs.plan ? await planned(env) : { posts: [], glossaryReview: null };
  const posts = plan.posts;

  if (prefs.post) {
    const sentRows = await env.DB.prepare("SELECT ref FROM automation_done WHERE kind = 'push_post'").all<{ ref: string }>();
    const due = duePosts(posts, t, new Set(sentRows.results.map((r) => r.ref)));
    for (const p of due) {
      await mark('push_post', reminderRef(p));
      await notifyAll(env, origin, { title: 'Paylaşım saati', body: `${p.name}. Dokunup içeriği açın; otomatik yayınlanmayan hesaplarda paylaşın.`, url: `/hazir/${p.id}`, tag: `post-${p.id}` });
    }
  }

  if (prefs.plan) {
    const tr = trDate(t);
    if (tr.hour === 9 && !(await seen('push_plan', tr.date))) {
      await mark('push_plan', tr.date);
      const w = planWarning(posts, t);
      if (w) await notifyAll(env, origin, { ...w, url: '/takvim', tag: 'plan' });
    }
    // Sözlük serisi bitti ve atlanan terimler var: bir kez haber verilir (09:00-21:00 arası).
    if (plan.glossaryReview && tr.hour >= 9 && tr.hour < 21 && !(await seen('push_glossary', plan.glossaryReview))) {
      await mark('push_glossary', plan.glossaryReview);
      await notifyAll(env, origin, {
        title: 'Sigorta Sözlüğü serisi bitti',
        body: 'Yeni tur başlamadan önce paylaşılmamış ya da çıkarılmış terimlere bakın; isterseniz yeni turun başına ekleyin.',
        url: '/sozluk',
        tag: 'glossary',
      });
    }
  }

  if (prefs.problems) {
    const ig = await getMeta<{ at: number; ok?: boolean; message: string }>(env, 'automation_ig_last');
    if (ig && ig.ok === false) {
      // Aynı hata günde bir kez bildirilir.
      const ref = `${trDate(t).date}|${ig.message.slice(0, 120)}`;
      if (!(await seen('push_problem', ref))) {
        await mark('push_problem', ref);
        const expired = /expired|süresi|validating access token|session has been invalidated/i.test(ig.message);
        await notifyAll(env, origin, {
          title: expired ? 'Facebook bağlantısının süresi doldu' : 'Instagram aktarımı çalışmadı',
          body: expired ? "Paylaşımlar Facebook ve Instagram'a gitmiyor. Dokunup bağlantıyı yenileyin (3 dakika)." : ig.message.slice(0, 180),
          url: '/sosyal/facebook',
          tag: 'problem-ig',
        });
      }
    }
    const bk = await getMeta<{ at: number; ok: boolean; message: string }>(env, 'backup_last');
    if (bk && !bk.ok) {
      const ref = `backup|${trDate(t).date}`;
      if (!(await seen('push_problem', ref))) {
        await mark('push_problem', ref);
        await notifyAll(env, origin, { title: 'Sunucu yedeği alınamadı', body: bk.message.slice(0, 180), url: '/yedekleme', tag: 'problem-backup' });
      }
    }
  }
}
