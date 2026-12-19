/**
 * Sunucunun otomatik işleri (5 dakikada bir, telefon ve bilgisayar kapalıyken de):
 * - Instagram aktarımı: Facebook Sayfasında yayınlanan (Facebook'un kendi planlamasıyla), bu uygulamanın
 *   gönderdiği görselli gönderiler aynı görsel ve metinle Instagram'da da yayınlanır. Instagram'da aynı metin
 *   zaten varsa (uygulama paylaşmışsa) yeniden paylaşılmaz. GitHub'daki aktarımın sunucuya taşınmış hâlidir.
 * Ayar (Sayfa, Instagram hesabı ve Sayfa anahtarı) uygulama tarafından gönderilir ve şifreli saklanır.
 */
import { findOnInstagram, imagesOf, parseMirrorConfig, pickMirrorCandidates, type FbPagePost, type MirrorConfig } from '../../src/lib/social/igMirror';
import { decodeSnapshotBytes, readSnapshot } from './backup';
import { findPublished, igFeedOffFbIds, storyCandidates, storyOnlyCandidates } from './stories';
import { readMediaBytes } from './media';
import { decryptSecret, encryptSecret, json, now, type Env } from './util';

const GRAPH = 'https://graph.facebook.com/v23.0';
const SECRET = 'automation_ig';
const KEEP_MS = 14 * 24 * 3600_000;
const LOCK_KEY = 'automation_ig_lock';
const LOCK_MS = 14 * 60_000;

/** Aynı anda iki aktarım (cron + elle çalıştırma ya da uzun süren bir önceki cron) aynı gönderiyi iki kez yayınlamasın. */
async function takeLock(env: Env): Promise<boolean> {
  const t = now();
  const r = await env.DB.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE CAST(meta.value AS INTEGER) < ?')
    .bind(LOCK_KEY, String(t + LOCK_MS), t)
    .run();
  return (r.meta.changes ?? 0) > 0;
}

async function getConfig(env: Env): Promise<MirrorConfig | null> {
  const r = await env.DB.prepare('SELECT box FROM secrets WHERE name = ?').bind(SECRET).first<{ box: string }>();
  if (!r) return null;
  try {
    return parseMirrorConfig(await decryptSecret(env, r.box, 'secret:' + SECRET));
  } catch {
    return null;
  }
}

export async function setMeta(env: Env, key: string, value: unknown) {
  await env.DB.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value)).run();
}
export async function getMeta<T>(env: Env, key: string): Promise<T | null> {
  const r = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first<{ value: string }>();
  try {
    return r ? (JSON.parse(r.value) as T) : null;
  } catch {
    return null;
  }
}

/** Uygulama: aktarım ayarını kaydeder ya da kaldırır (yalnızca oturum açık kullanıcı). */
export async function handleAutomation(env: Env, req: Request, path: string): Promise<Response | null> {
  if (path === '/api/automation/instagram') {
    if (req.method === 'PUT') {
      const body = (await req.json().catch(() => null)) as { config?: unknown; enabled?: unknown } | null;
      if (body?.enabled === false) {
        await env.DB.prepare('DELETE FROM secrets WHERE name = ?').bind(SECRET).run();
        await setMeta(env, 'automation_ig_last', { at: now(), message: 'Kapalı' });
        return json({ ok: true, enabled: false });
      }
      const raw = typeof body?.config === 'string' ? body.config : '';
      if (!parseMirrorConfig(raw) || raw.length > 4000) return json({ error: 'Geçersiz ayar' }, 400);
      await env.DB.prepare('INSERT INTO secrets (name, box, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET box = excluded.box, updated_at = excluded.updated_at')
        .bind(SECRET, await encryptSecret(env, raw, 'secret:' + SECRET), now())
        .run();
      // Yeni anahtar: önbellekteki "süresi doldu" bilgisi ve son hata silinir, durum yeniden denetlenir.
      await env.DB.prepare("DELETE FROM meta WHERE key IN ('fb_token_info', 'automation_ig_last')").run();
      return json({ ok: true, enabled: true });
    }
    if (req.method === 'GET') {
      const cfg = await getConfig(env);
      return json({ enabled: !!cfg, last: await getMeta(env, 'automation_ig_last') });
    }
  }
  // Haftalık hikâyelerin sonucu (uygulama içeriği "paylaşıldı" olarak işaretler).
  if (path === '/api/automation/stories' && req.method === 'GET') {
    const rows = await env.DB.prepare("SELECT kind, ref, at, result FROM automation_done WHERE kind IN ('fbstory', 'igstory', 'igfeed') AND ref LIKE 'so|%'").all<{ kind: string; ref: string; at: number; result: string | null }>();
    const results = rows.results.map((r) => {
      const [, postId, atMs] = r.ref.split('|');
      const ok = !!r.result && r.result !== 'hata';
      return { postId: Number(postId), at: Number(atMs), kind: r.kind === 'fbstory' ? 'fb' : r.kind === 'igstory' ? 'ig' : 'igfeed', doneAt: r.at, ok, mediaId: r.kind === 'igfeed' && ok ? r.result : null };
    });
    return json({ results });
  }
  if (path === '/api/automation/instagram/run' && req.method === 'POST') {
    return json(await mirrorInstagram(env));
  }
  return null;
}

class GraphError extends Error {}

/** Cron: Instagram aktarımı. Sonuç meta.automation_ig_last'e yazılır. */
export async function mirrorInstagram(env: Env): Promise<{ ok: boolean; message: string; published: number }> {
  const cfg = await getConfig(env);
  if (!cfg) return { ok: true, message: 'Ayar yok', published: 0 };
  if (!(await takeLock(env))) return { ok: true, message: 'Aktarım şu an zaten çalışıyor', published: 0 };
  try {
    return await mirrorLocked(env, cfg);
  } finally {
    await env.DB.prepare('DELETE FROM meta WHERE key = ?').bind(LOCK_KEY).run().catch(() => {});
  }
}

async function mirrorLocked(env: Env, cfg: MirrorConfig): Promise<{ ok: boolean; message: string; published: number }> {
  const token = cfg.token;
  const graph = async (method: 'GET' | 'POST', path: string, params: Record<string, string> = {}) => {
    const body = new URLSearchParams({ ...params, access_token: token });
    const url = method === 'GET' ? `${GRAPH}/${path}?${body}` : `${GRAPH}/${path}`;
    const r = await fetch(url, method === 'GET' ? {} : { method, body });
    const j = (await r.json().catch(() => ({}))) as Record<string, any>;
    if (!r.ok || j.error) throw new GraphError(String(j.error?.message ?? `HTTP ${r.status}`).replaceAll(token, '***'));
    return j;
  };
  const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
  const waitContainer = async (id: string) => {
    for (let i = 0; i < 30; i++) {
      const s = await graph('GET', id, { fields: 'status_code' });
      if (s.status_code === 'FINISHED') return;
      if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new GraphError('Instagram görseli işleyemedi.');
      await sleep(3000);
    }
    throw new GraphError('Instagram görseli zamanında hazırlamadı.');
  };
  const imageUrl = async (img: { photoId?: string | null; src?: string | null }) => {
    if (img.photoId) {
      try {
        const j = await graph('GET', img.photoId, { fields: 'images' });
        const best = ((j.images ?? []) as { width?: number; source?: string }[]).reduce<{ width?: number; source?: string } | null>((a, b) => ((b.width ?? 0) > (a?.width ?? 0) ? b : a), null);
        if (best?.source) return best.source;
      } catch {
        // Ekteki görsel adresine dönülür.
      }
    }
    return img.src ?? null;
  };
  const limitCaption = (text: string) => {
    let n = 0;
    const out = text.replace(/#[\p{L}\p{N}_]+/gu, (t) => (++n > (cfg.maxTags ?? 5) ? '' : t)).replace(/[ \t]{2,}/g, ' ').trim();
    return out.length > 2200 ? out.slice(0, 2200).trimEnd() : out;
  };

  let published = 0;
  let storiesShared = 0;
  let failed = 0;
  let message = '';
  let posts: FbPagePost[] = [];
  try {
    await env.DB.prepare("DELETE FROM automation_done WHERE kind IN ('ig', 'fbstory', 'igstory', 'igfeed') AND at < ?").bind(now() - KEEP_MS).run();
    const doneRows = await env.DB.prepare("SELECT ref FROM automation_done WHERE kind = 'ig'").all<{ ref: string }>();
    const done = new Set(doneRows.results.map((r) => r.ref));
    let appId = cfg.appId;
    if (!appId) {
      try {
        appId = String((await graph('GET', 'app', { fields: 'id' })).id ?? '') || null;
      } catch {
        appId = null;
      }
    }
    const j = await graph('GET', `${cfg.pageId}/published_posts`, {
      fields: 'id,message,created_time,application{id},attachments{type,media_type,target{id},media,subattachments.limit(10){type,media_type,target{id},media}}',
      limit: '15',
    });
    posts = (j.data ?? []) as FbPagePost[];
    // Instagram gönderisi kutucuğu kapalı içerikler aktarılmaz.
    const snapBytes = await readSnapshot(env).catch(() => null);
    const snap = snapBytes ? await decodeSnapshotBytes(snapBytes).catch(() => null) : null;
    const skipIds = snap ? igFeedOffFbIds(snap) : [];
    const candidates = pickMirrorCandidates(posts, { appId, done }).filter((p) => !skipIds.some((id) => findPublished([p], id)));
    if (candidates.length > 0) {
      const recent = ((await graph('GET', `${cfg.igId}/media`, { fields: 'id,caption,timestamp', limit: '30' })).data ?? []) as { id: string; caption?: string; timestamp?: string }[];
      for (const p of candidates) {
        try {
          if (findOnInstagram(p.message ?? '', recent)) {
            await env.DB.prepare("INSERT OR REPLACE INTO automation_done (kind, ref, at, result) VALUES ('ig', ?, ?, 'zaten vardı')").bind(p.id, now()).run();
            continue;
          }
          const urls: string[] = [];
          for (const img of imagesOf(p) ?? []) {
            const u = await imageUrl(img);
            if (u) urls.push(u);
          }
          if (urls.length === 0) continue;
          const caption = limitCaption(p.message ?? '');
          let creation: string;
          if (urls.length > 1) {
            const children: string[] = [];
            for (const u of urls) children.push(String((await graph('POST', `${cfg.igId}/media`, { image_url: u, is_carousel_item: 'true' })).id));
            for (const c of children) await waitContainer(c);
            creation = String((await graph('POST', `${cfg.igId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption })).id);
          } else {
            creation = String((await graph('POST', `${cfg.igId}/media`, { image_url: urls[0], caption })).id);
          }
          await waitContainer(creation);
          const media = String((await graph('POST', `${cfg.igId}/media_publish`, { creation_id: creation })).id);
          await env.DB.prepare("INSERT OR REPLACE INTO automation_done (kind, ref, at, result) VALUES ('ig', ?, ?, ?)").bind(p.id, now(), media).run();
          recent.unshift({ id: media, caption });
          published++;
        } catch (e) {
          failed++;
          message = `Bir gönderi aktarılamadı: ${e instanceof Error ? e.message : String(e)}`;
        }
      }
    }
    // Hikâyeler: Facebook'un planlayıp yayınladığı gönderilerin hikâye görseli ve yalnızca hikâye olan haftalık içerikler.
    {
      const r = await shareStories(env, cfg, posts, graph, imageUrl, waitContainer, snap, limitCaption).catch((e) => ({ shared: 0, error: e instanceof Error ? e.message : String(e) }));
      if (r.error) {
        failed++;
        message = `Hikâye paylaşılamadı: ${r.error}`;
      }
      storiesShared = r.shared;
    }
    if (!message) message = (published ? `${published} gönderi Instagram'da yayınlandı` : 'Aktarılacak yeni gönderi yok') + (storiesShared ? ` · ${storiesShared} hikâye paylaşıldı` : '');
  } catch (e) {
    failed++;
    message = `Facebook okunamadı: ${e instanceof Error ? e.message : String(e)}`;
  }
  const prev = await getMeta<{ lastPublishedAt?: number }>(env, 'automation_ig_last');
  await setMeta(env, 'automation_ig_last', { at: now(), ok: failed === 0, message, lastPublishedAt: published ? now() : prev?.lastPublishedAt ?? null });
  return { ok: failed === 0, message, published };
}

type Graph = (method: 'GET' | 'POST', path: string, params?: Record<string, string>) => Promise<Record<string, any>>;

/**
 * Saati son 6 saatte gelmiş, Facebook'ta yayınlanmış (planlı) içeriklerin hikâyeleri. Facebook hikâyesi her zaman;
 * Instagram hikâyesi yalnızca Instagram gönderisini sunucu aktardıysa (uygulama paylaştıysa hikâyesini de o paylaşmıştır).
 * Her hikâye bir kez denenir (yarım kalmış bir paylaşım ikinci kez çıkmasın).
 */
async function shareStories(
  env: Env,
  cfg: MirrorConfig,
  posts: FbPagePost[],
  graph: Graph,
  imageUrl: (img: { photoId?: string | null }) => Promise<string | null>,
  waitContainer: (id: string) => Promise<void>,
  snap: unknown,
  limitCaption: (text: string) => string,
): Promise<{ shared: number; error?: string }> {
  if (!snap) return { shared: 0 };
  const cands = storyCandidates(snap, now());
  if (cands.length === 0 && storyOnlyCandidates(snap, now()).length === 0) return { shared: 0 };
  const rows = await env.DB.prepare("SELECT kind, ref, result FROM automation_done WHERE kind IN ('ig', 'fbstory', 'igstory', 'igfeed')").all<{ kind: string; ref: string; result: string | null }>();
  const has = (kind: string, ref: string) => rows.results.some((r) => r.kind === kind && r.ref === ref);
  const mirrored = (fbId: string) => rows.results.some((r) => r.kind === 'ig' && r.ref === fbId && r.result && r.result !== 'zaten vardı');
  const record = (kind: string, ref: string, result: string) =>
    env.DB.prepare('INSERT OR REPLACE INTO automation_done (kind, ref, at, result) VALUES (?, ?, ?, ?)').bind(kind, ref, now(), result.slice(0, 300)).run();
  let shared = 0;
  let error: string | undefined;
  for (const c of cands) {
    const pub = findPublished(posts, c.fbPostId);
    if (!pub) continue;
    const ref = `${c.postId}|${c.fbPostId}`;
    const wantFb = !!cfg.fbStory && c.fbStory && !has('fbstory', ref);
    // Instagram gönderisi kapalıysa hikâyeyi uygulama paylaşmamıştır: aktarım olmadan da sunucu paylaşır.
    const wantIg = !!cfg.igStory && c.igStory && !!cfg.igId && !has('igstory', ref) && (mirrored(pub.id) || !c.igFeed);
    if (!wantFb && !wantIg) continue;
    const r = await postStory(env, cfg, graph, imageUrl, waitContainer, c.storyFile, ref, wantFb, wantIg, record);
    shared += r.shared;
    if (r.error) error = r.error;
  }
  // Facebook gönderisi olmayan içerikler (haftalık hikâyeler ve Facebook gönderisi kapatılanlar): saatinde doğrudan.
  for (const c of storyOnlyCandidates(snap, now())) {
    const ref = `so|${c.postId}|${c.atMs}`;
    if (c.igFeed && cfg.igId && !has('igfeed', ref)) {
      const r = await postFeed(env, cfg, graph, imageUrl, waitContainer, c.files, limitCaption(c.caption), ref, record);
      shared += r.shared;
      if (r.error) error = r.error;
    }
    const wantFb = c.fbStory && !has('fbstory', ref);
    const wantIg = c.igStory && !!cfg.igId && !has('igstory', ref);
    if (!wantFb && !wantIg) continue;
    const r = await postStory(env, cfg, graph, imageUrl, waitContainer, c.storyFile, ref, wantFb, wantIg, record);
    shared += r.shared;
    if (r.error) error = r.error;
  }
  return { shared, error };
}

/** Görseli yayınlanmamış Sayfa fotoğrafı olarak yükler (Instagram'ın alabileceği bir adres için). */
async function hostPhoto(env: Env, cfg: MirrorConfig, file: string): Promise<{ id: string } | { error: string } | null> {
  const img = await readMediaBytes(env, file);
  if (!img) return null;
  const form = new FormData();
  form.set('source', new Blob([img], { type: file.endsWith('.png') ? 'image/png' : 'image/jpeg' }), file);
  form.set('published', 'false');
  form.set('access_token', cfg.token);
  const up = await fetch(`${GRAPH}/${cfg.pageId}/photos`, { method: 'POST', body: form });
  const uj = (await up.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!up.ok || !uj.id) return { error: String(uj.error?.message ?? `HTTP ${up.status}`).replaceAll(cfg.token, '***') };
  return { id: String(uj.id) };
}

/** Facebook gönderisi olmayan içeriğin Instagram gönderisi (tek görsel ya da karusel). Bir kez denenir. */
async function postFeed(
  env: Env,
  cfg: MirrorConfig,
  graph: Graph,
  imageUrl: (img: { photoId?: string | null }) => Promise<string | null>,
  waitContainer: (id: string) => Promise<void>,
  files: string[],
  caption: string,
  ref: string,
  record: (kind: string, ref: string, result: string) => Promise<unknown>,
): Promise<{ shared: number; error?: string }> {
  const photos: string[] = [];
  try {
    const urls: string[] = [];
    for (const f of files) {
      const h = await hostPhoto(env, cfg, f);
      if (!h) continue;
      if ('error' in h) throw new GraphError(h.error);
      photos.push(h.id);
      const u = await imageUrl({ photoId: h.id });
      if (u) urls.push(u);
    }
    if (urls.length === 0) return { shared: 0 };
    let creation: string;
    if (urls.length > 1) {
      const children: string[] = [];
      for (const u of urls) children.push(String((await graph('POST', `${cfg.igId}/media`, { image_url: u, is_carousel_item: 'true' })).id));
      for (const c of children) await waitContainer(c);
      creation = String((await graph('POST', `${cfg.igId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption })).id);
    } else {
      creation = String((await graph('POST', `${cfg.igId}/media`, { image_url: urls[0], caption })).id);
    }
    await waitContainer(creation);
    const media = String((await graph('POST', `${cfg.igId}/media_publish`, { creation_id: creation })).id);
    await record('igfeed', ref, media);
    return { shared: 1 };
  } catch (e) {
    await record('igfeed', ref, 'hata');
    return { shared: 0, error: `Instagram gönderisi: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    // Geçici Sayfa fotoğrafları silinir (Instagram görseli kendine almıştır).
    for (const id of photos) await graph('POST', id, { method: 'delete' }).catch(() => {});
  }
}

/** Hikâye görseli yayınlanmamış fotoğraf olarak bir kez yüklenir; Facebook hikâyesi ve Instagram'ın görsel adresi bundan. Her hesap bir kez denenir. */
async function postStory(
  env: Env,
  cfg: MirrorConfig,
  graph: Graph,
  imageUrl: (img: { photoId?: string | null }) => Promise<string | null>,
  waitContainer: (id: string) => Promise<void>,
  storyFile: string,
  ref: string,
  wantFb: boolean,
  wantIg: boolean,
  record: (kind: string, ref: string, result: string) => Promise<unknown>,
): Promise<{ shared: number; error?: string }> {
  const img = await readMediaBytes(env, storyFile);
  if (!img) return { shared: 0 };
  const form = new FormData();
  form.set('source', new Blob([img], { type: storyFile.endsWith('.png') ? 'image/png' : 'image/jpeg' }), storyFile);
  form.set('published', 'false');
  form.set('access_token', cfg.token);
  const up = await fetch(`${GRAPH}/${cfg.pageId}/photos`, { method: 'POST', body: form });
  const uj = (await up.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!up.ok || !uj.id) return { shared: 0, error: String(uj.error?.message ?? `HTTP ${up.status}`).replaceAll(cfg.token, '***') };
  let shared = 0;
  let error: string | undefined;
  if (wantFb) {
    try {
      const st = await graph('POST', `${cfg.pageId}/photo_stories`, { photo_id: String(uj.id) });
      await record('fbstory', ref, String(st.post_id ?? st.id ?? 'ok'));
      shared++;
    } catch (e) {
      error = `Facebook: ${e instanceof Error ? e.message : String(e)}`;
      await record('fbstory', ref, 'hata');
    }
  }
  if (wantIg) {
    try {
      const url = await imageUrl({ photoId: String(uj.id) });
      if (!url) throw new GraphError('Görsel adresi alınamadı.');
      const sc = String((await graph('POST', `${cfg.igId}/media`, { image_url: url, media_type: 'STORIES' })).id);
      await waitContainer(sc);
      const id = String((await graph('POST', `${cfg.igId}/media_publish`, { creation_id: sc })).id);
      await record('igstory', ref, id);
      shared++;
    } catch (e) {
      error = `Instagram: ${e instanceof Error ? e.message : String(e)}`;
      await record('igstory', ref, 'hata');
    }
  }
  return { shared, error };
}
