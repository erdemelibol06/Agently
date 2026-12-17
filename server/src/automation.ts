/**
 * Sunucunun otomatik işleri (5 dakikada bir, telefon ve bilgisayar kapalıyken de):
 * - Instagram aktarımı: Facebook Sayfasında yayınlanan (Facebook'un kendi planlamasıyla), bu uygulamanın
 *   gönderdiği görselli gönderiler aynı görsel ve metinle Instagram'da da yayınlanır. Instagram'da aynı metin
 *   zaten varsa (uygulama paylaşmışsa) yeniden paylaşılmaz. GitHub'daki aktarımın sunucuya taşınmış hâlidir.
 * Ayar (Sayfa, Instagram hesabı ve Sayfa anahtarı) uygulama tarafından gönderilir ve şifreli saklanır.
 */
import { findOnInstagram, imagesOf, parseMirrorConfig, pickMirrorCandidates, type FbPagePost, type MirrorConfig } from '../../src/lib/social/igMirror';
import { decryptSecret, encryptSecret, json, now, type Env } from './util';

const GRAPH = 'https://graph.facebook.com/v23.0';
const SECRET = 'automation_ig';
const KEEP_MS = 14 * 24 * 3600_000;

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
  let failed = 0;
  let message = '';
  try {
    await env.DB.prepare("DELETE FROM automation_done WHERE kind = 'ig' AND at < ?").bind(now() - KEEP_MS).run();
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
    const posts = (j.data ?? []) as FbPagePost[];
    const candidates = pickMirrorCandidates(posts, { appId, done });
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
    if (!message) message = published ? `${published} gönderi Instagram'da yayınlandı` : 'Aktarılacak yeni gönderi yok';
  } catch (e) {
    failed++;
    message = `Facebook okunamadı: ${e instanceof Error ? e.message : String(e)}`;
  }
  const prev = await getMeta<{ lastPublishedAt?: number }>(env, 'automation_ig_last');
  await setMeta(env, 'automation_ig_last', { at: now(), ok: failed === 0, message, lastPublishedAt: published ? now() : prev?.lastPublishedAt ?? null });
  return { ok: failed === 0, message, published };
}
