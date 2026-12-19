import { Platform } from 'react-native';
import { isStoryDay } from '@/lib/weeklyStories';
import { parseChannels } from '@/lib/social/channels';
import { File } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getPost, getPosts, updatePost, type Post } from '@/db/contentRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { captionOf } from '@/lib/caption';
import { getCaptionContact } from '@/features/content/captionContact';
import { mediaUri, readMediaBytes } from '@/lib/media';
import { dedupeFiles } from '@/features/media/dedupeImages';
import { fromLocalStamp } from '@/lib/schedule';
import { getSecret, setSecret } from '@/lib/secrets';
import { findOnInstagram, matchFacebookPost, serializeMirrorConfig, type FbPagePost } from '@/lib/social/igMirror';
import {
  containerState,
  explainGraphError,
  fbWindow,
  formBody,
  GRAPH_URL,
  GRAPH_VIDEO_URL,
  IG_MAX_CAROUSEL,
  largestImageUrl,
  limitCaption,
  parseAccounts,
  parsePermissions,
  type PermissionState,
  parseMetaConfig,
  shouldShareFacebookStory,
  parseShareDefaults,
  type ShareDefaults,
  FB_STORY_MAX_DELAY_HOURS,
  postSignature,
  readGraphError,
  unixSeconds,
  type MetaConfig,
  type MetaPage,
} from '@/lib/social/meta';

/**
 * Otomatik paylaşım (sunucusuz): uygulama doğrudan Meta Graph API'ye bağlanır.
 * Facebook Sayfası: gönderi Facebook'ta planlanır, saati gelince Facebook kendisi yayınlar (telefon kapalı olsa da).
 * Instagram işletme hesabı: Instagram planlamayı desteklemediği için paylaşım saatinde gelen bildirime dokununca yayınlanır.
 * Sayfa anahtarı Keychain'de, bağlantı bilgisi ayarlarda tutulur. Müşteri verisi gönderilmez; yalnızca hazır görsel ve metin.
 */

const CONFIG_KEY = 'social_meta';
const TOKEN_KEY = 'meta_page_token';

export class MetaError extends Error {}

/* ---------- Bağlantı ---------- */

/**
 * Web'de bağlantı bilgisi (Sayfa anahtarı gibi) sunucuda da saklanır; böylece başka bir tarayıcı, yeni adres ya da
 * ana ekran uygulaması da bağlı görünür. Telefonda bağlantı cihaza özeldir (anahtar Keychain'de).
 */
const WEB_CONFIG_SECRET = 'meta_config';

export async function getMetaConfig(db: SQLiteDatabase): Promise<MetaConfig | null> {
  const local = parseMetaConfig(await getSetting(db, CONFIG_KEY));
  if (local || Platform.OS !== 'web') return local;
  const remote = parseMetaConfig(await getSecret(WEB_CONFIG_SECRET).catch(() => null));
  if (remote) {
    await setSetting(db, CONFIG_KEY, JSON.stringify(remote));
    return remote;
  }
  return restoreWebConfig(db);
}

export async function saveMetaConfig(db: SQLiteDatabase, cfg: MetaConfig): Promise<void> {
  await setSetting(db, CONFIG_KEY, JSON.stringify(cfg));
  if (Platform.OS === 'web') await setSecret(WEB_CONFIG_SECRET, JSON.stringify(cfg)).catch(() => {});
  // Hikâye ve hashtag ayarları sunucudaki otomatik paylaşıma da geçsin (yalnızca değişince gönderilir).
  import('@/features/sync/automationService').then((m) => m.syncAutomation(db)).catch(() => {});
}

let restoring: Promise<MetaConfig | null> | null = null;

/** Web: Sayfa anahtarı sunucuda var ama bağlantı bilgisi yoksa (eski sürümde başka tarayıcıda bağlanmış), anahtardan yeniden kurar. */
function restoreWebConfig(db: SQLiteDatabase): Promise<MetaConfig | null> {
  restoring ??= (async () => {
    const token = await pageToken();
    if (!token) return null;
    try {
      const j = await get('me', { fields: 'id,name,instagram_business_account{id,username}' }, token);
      if (typeof j.id !== 'string') return null;
      const ig = j.instagram_business_account as { id?: string; username?: string } | undefined;
      const d = parseShareDefaults(await getSetting(db, SHARE_DEFAULTS_KEY));
      const cfg: MetaConfig = {
        pageId: j.id,
        pageName: typeof j.name === 'string' ? j.name : 'Facebook Sayfası',
        igId: ig?.id ?? null,
        igUsername: ig?.username ?? null,
        connectedAt: new Date().toISOString(),
        autoFacebook: true,
        autoInstagram: true,
        igStory: d.igStory,
        fbStory: d.fbStory,
        igMaxTags: d.igMaxTags,
      };
      await saveMetaConfig(db, cfg);
      return cfg;
    } catch {
      return null;
    }
  })().finally(() => {
    restoring = null;
  });
  return restoring;
}

const SHARE_DEFAULTS_KEY = 'share_defaults';

/** Paylaşım tercihleri: hesap bağlıysa hesabın ayarı, değilse sihirbazda seçilen (bağlanınca uygulanır). */
export async function getShareDefaults(db: SQLiteDatabase): Promise<ShareDefaults> {
  const cfg = await getMetaConfig(db);
  if (cfg) return { igStory: cfg.igStory, fbStory: cfg.fbStory, igMaxTags: cfg.igMaxTags };
  return parseShareDefaults(await getSetting(db, SHARE_DEFAULTS_KEY));
}

export async function saveShareDefaults(db: SQLiteDatabase, d: ShareDefaults): Promise<void> {
  await setSetting(db, SHARE_DEFAULTS_KEY, JSON.stringify(d));
  const cfg = await getMetaConfig(db);
  if (cfg) await saveMetaConfig(db, { ...cfg, ...d });
}

async function pageToken(): Promise<string | null> {
  return getSecret(TOKEN_KEY).catch(() => null);
}

async function request(url: string, init?: RequestInit, timeoutMs = 60_000): Promise<Record<string, unknown>> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: ctrl.signal });
  } catch {
    throw new MetaError(ctrl.signal.aborted ? 'Meta yanıt vermedi (zaman aşımı). İnternet bağlantınızı kontrol edip yeniden deneyin.' : 'Meta\'ya bağlanılamadı. İnternet bağlantınızı kontrol edin.');
  } finally {
    clearTimeout(timer);
  }
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    // Boş ya da JSON olmayan yanıt.
  }
  const err = readGraphError(json);
  if (err) throw new MetaError(explainGraphError(err));
  if (!res.ok) throw new MetaError(`Meta isteği başarısız (HTTP ${res.status}).`);
  return json;
}

const get = (path: string, params: Record<string, string>, token: string) =>
  request(`${GRAPH_URL}/${path}?${formBody({ ...params, access_token: token })}`);

/** Performans verisi için: kayıtlı sayfa anahtarıyla okuma isteği (bağlantı yoksa null). */
export async function graphRead(path: string, params: Record<string, string>): Promise<Record<string, unknown> | null> {
  const token = await pageToken();
  if (!token) return null;
  return get(path, params, token);
}

const post = (path: string, params: Record<string, string | number | boolean | undefined>, token: string) =>
  request(`${GRAPH_URL}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formBody({ ...params, access_token: token }),
  });

const del = (id: string, token: string) => request(`${GRAPH_URL}/${id}?${formBody({ access_token: token })}`, { method: 'DELETE' });

/** Dosyayı çok parçalı istekle yükler (Facebook görsel ve videoyu doğrudan telefondan alır). */
function upload(url: string, file: string, fields: Record<string, string | undefined>, token: string, mime: 'image/jpeg' | 'video/mp4') {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) form.append(k, v);
  form.append('access_token', token);
  // Expo'nun fetch'i (SDK 58'de varsayılan) { uri } biçimindeki dosyayı desteklemez ve istek telefonda düşer
  // ("Meta'ya bağlanılamadı"). Dosya içeriği bytes() ile verilir; ad ve tür Facebook'un beklediği gibi yazılır.
  const name = mime === 'video/mp4' ? 'video.mp4' : 'gorsel.jpg';
  const timeout = mime === 'video/mp4' ? 300_000 : 90_000;
  if (Platform.OS === 'web') {
    // Web: dosya sunucudan okunup gerçek Blob olarak eklenir.
    return readMediaBytes(file).then(
      (bytes) => {
        form.append('source', new Blob([bytes as BlobPart], { type: mime }), name);
        return request(url, { method: 'POST', body: form }, timeout);
      },
      () => {
        throw new MetaError('Paylaşılacak görsel dosyası bulunamadı. İçeriği yeniden hazırlayın.');
      },
    );
  }
  const source = new File(mediaUri(file));
  if (!source.exists) throw new MetaError('Paylaşılacak görsel dosyası bulunamadı. İçeriği yeniden hazırlayın.');
  form.append('source', { name, type: mime, bytes: () => source.bytes() } as unknown as Blob);
  return request(url, { method: 'POST', body: form }, timeout);
}

/** Uzun süreli kullanıcı anahtarıyla yönetilen Sayfalar (ve bağlı Instagram işletme hesapları). */
export async function fetchPages(userToken: string): Promise<MetaPage[]> {
  const token = userToken.trim();
  if (!token) throw new MetaError('Anahtarı yapıştırın.');
  const json = await get('me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100' }, token);
  const pages = parseAccounts(json);
  if (pages.length === 0) throw new MetaError('Bu hesapla yönetilen bir Facebook Sayfası bulunamadı. Anahtarı alırken Sayfanızı seçtiğinizden ve pages_show_list iznini verdiğinizden emin olun.');
  return pages;
}

/**
 * Kısa süreli kullanıcı anahtarını (Facebook girişi ya da Gezgin) acentenin kendi uygulamasının gizli koduyla
 * uzun süreli anahtara çevirir. Gizli kod yalnızca bu istekte kullanılır, hiçbir yerde saklanmaz.
 */
export async function exchangeToken(appId: string, appSecret: string, shortToken: string): Promise<string> {
  const json = await request(
    `${GRAPH_URL}/oauth/access_token?${formBody({
      grant_type: 'fb_exchange_token',
      client_id: appId.trim(),
      client_secret: appSecret.trim(),
      fb_exchange_token: shortToken.trim(),
    })}`,
  );
  const token = typeof json.access_token === 'string' ? json.access_token : '';
  if (!token) throw new MetaError('Meta uzun süreli anahtar vermedi. Uygulama kimliğini ve gizli kodu kontrol edin.');
  return token;
}

/** Anahtarın hangi uygulamaya ait olduğu ve ne zaman biteceği (saniye; 0 = süresiz). */
export async function tokenInfo(token: string): Promise<{ appId: string | null; expiresAt: number; valid: boolean }> {
  const json = await get('debug_token', { input_token: token.trim() }, token.trim());
  const d = (json.data ?? {}) as { app_id?: string; expires_at?: number; is_valid?: boolean };
  return { appId: d.app_id ?? null, expiresAt: Number(d.expires_at ?? 0), valid: d.is_valid !== false };
}

/** Bu anahtardan alınan Sayfa anahtarı birkaç gün içinde biter mi? (Uzun süreli kullanıcı anahtarı ~60 gün, Sayfa anahtarı süresiz.) */
export const isShortLived = (expiresAt: number, nowSec = Math.floor(Date.now() / 1000)) => expiresAt > 0 && expiresAt - nowSec < 7 * 24 * 3600;

const APP_ID_KEY = 'meta_app_id';
/** Kolay kurulumda bulunan uygulama kimliği (gizli değildir; kurulum yarıda kalırsa kaldığı yerden devam için). */
export const getMetaAppId = async (db: SQLiteDatabase) => (await getSetting(db, APP_ID_KEY)) || null;
export const setMetaAppId = (db: SQLiteDatabase, id: string) => setSetting(db, APP_ID_KEY, id.trim());

/** Kullanıcı anahtarının gerçekten aldığı izinler. */
export async function fetchPermissions(userToken: string): Promise<PermissionState> {
  return parsePermissions(await get('me/permissions', {}, userToken.trim()));
}

export async function connectPage(db: SQLiteDatabase, page: MetaPage): Promise<MetaConfig> {
  // Anahtarın Sayfada çalıştığını doğrula.
  await get(page.id, { fields: 'id,name' }, page.token);
  await setSecret(TOKEN_KEY, page.token);
  const prev = await getMetaConfig(db);
  const defaults = parseShareDefaults(await getSetting(db, SHARE_DEFAULTS_KEY));
  const cfg: MetaConfig = {
    pageId: page.id,
    pageName: page.name,
    igId: page.ig?.id ?? null,
    igUsername: page.ig?.username || null,
    connectedAt: new Date().toISOString(),
    autoFacebook: prev?.autoFacebook ?? true,
    autoInstagram: prev?.autoInstagram ?? true,
    igStory: prev?.igStory ?? defaults.igStory,
    fbStory: prev?.fbStory ?? defaults.fbStory,
    igMaxTags: prev?.igMaxTags ?? defaults.igMaxTags,
  };
  await saveMetaConfig(db, cfg);
  return cfg;
}

export async function disconnectMeta(db: SQLiteDatabase): Promise<void> {
  await setSecret(TOKEN_KEY, null).catch(() => {});
  await setSetting(db, CONFIG_KEY, '');
  if (Platform.OS === 'web') await setSecret(WEB_CONFIG_SECRET, null).catch(() => {});
}

/** Bağlantı hâlâ çalışıyor mu? (Sayfa adı ve Instagram kullanıcı adı yenilenir.) */
export async function checkConnection(db: SQLiteDatabase): Promise<{ ok: true; cfg: MetaConfig } | { ok: false; message: string }> {
  const cfg = await getMetaConfig(db);
  const token = await pageToken();
  if (!cfg || !token) return { ok: false, message: 'Bağlı hesap yok.' };
  try {
    const json = await get(cfg.pageId, { fields: 'id,name,instagram_business_account{id,username}' }, token);
    const ig = json.instagram_business_account as { id?: string; username?: string } | undefined;
    const next: MetaConfig = { ...cfg, pageName: typeof json.name === 'string' ? json.name : cfg.pageName, igId: ig?.id ?? null, igUsername: ig?.username ?? null };
    await saveMetaConfig(db, next);
    return { ok: true, cfg: next };
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}

/**
 * GitHub'daki Instagram aktarımı için gizli değer (Sayfa, Instagram hesabı, uygulama kimliği ve Sayfa anahtarı).
 * Uygulama kimliği yalnızca bu uygulamanın gönderilerinin aktarılması içindir.
 */
export async function mirrorSecretText(db: SQLiteDatabase): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
  const cfg = await getMetaConfig(db);
  const token = await pageToken();
  if (!cfg || !token) return { ok: false, message: 'Önce Facebook Sayfanızı bağlayın.' };
  if (!cfg.igId) return { ok: false, message: "Instagram işletme hesabı bağlı değil. Hesabı Facebook Sayfanıza bağlayıp 'Bağlantıyı kontrol et'e basın." };
  let appId: string | null = null;
  try {
    const j = await get('app', { fields: 'id' }, token);
    appId = typeof j.id === 'string' ? j.id : null;
  } catch {
    appId = await getMetaAppId(db);
  }
  return { ok: true, text: serializeMirrorConfig({ pageId: cfg.pageId, igId: cfg.igId, token, appId, maxTags: cfg.igMaxTags, fbStory: !!cfg.fbStory, igStory: !!cfg.igStory }) };
}

/** Instagram'daki son gönderiler arasında bu metinle paylaşılmış olan (aktarım ya da başka cihaz paylaşmışsa). */
async function existingOnInstagram(igId: string, token: string, caption: string): Promise<{ id: string; permalink: string | null; timestamp: string | null } | null> {
  const j = await get(`${igId}/media`, { fields: 'id,caption,permalink,timestamp', limit: '25' }, token);
  const list = (Array.isArray(j.data) ? j.data : []) as { id: string; caption?: string; permalink?: string; timestamp?: string }[];
  const hit = findOnInstagram(caption, list);
  return hit ? { id: hit.id, permalink: hit.permalink ?? null, timestamp: hit.timestamp ?? null } : null;
}

const igTime = (ts: string | null) => {
  const d = ts ? new Date(ts.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : new Date().toISOString();
};

/**
 * Facebook'ta yayınlanmış ama uygulamada Instagram'ı paylaşılmamış görünen içerik için Instagram'a bakar:
 * GitHub aktarımı paylaşmışsa içerik "Instagram'da yayınlandı" olarak işaretlenir (saatiyle).
 */
export async function confirmInstagramMirror(db: SQLiteDatabase, postId: number): Promise<boolean> {
  const p = await getPost(db, postId);
  if (!p || p.kind === 'video' || p.igStatus === 'published' || p.igStatus === 'publishing') return false;
  if (p.fbStatus !== 'published' && p.fbStatus !== 'scheduled') return false;
  if (fromLocalStamp(p.scheduledAt).getTime() > Date.now()) return false;
  const cfg = await getMetaConfig(db);
  const token = await pageToken();
  if (!cfg?.igId || !token) return false;
  try {
    // İletişim satırlı (yeni) ya da satırsız (eski) metinle paylaşılmış olabilir.
    const contact = await getCaptionContact(db);
    const hit = (await existingOnInstagram(cfg.igId, token, captionOf(p, contact))) ?? (contact ? await existingOnInstagram(cfg.igId, token, captionOf(p)) : null);
    if (!hit) return false;
    await updatePost(db, p.id, { igMediaId: hit.id, igStatus: 'published', igError: null, igPermalink: hit.permalink, status: 'shared', sharedAt: p.sharedAt ?? new Date().toISOString(), igAt: igTime(hit.timestamp) });
    return true;
  } catch {
    return false;
  }
}

/** Bildirime dokununca Instagram'da yayınlanacak mı (yalnızca görsel içerikler)? */
export async function instagramOneTap(db: SQLiteDatabase, p: Pick<Post, 'kind'>): Promise<boolean> {
  const cfg = await getMetaConfig(db);
  return !!cfg?.igId && cfg.autoInstagram && p.kind !== 'video';
}

/* ---------- Ortak ---------- */

const isCarousel = (p: Post) => p.kind !== 'video' && p.slides.length > 1;
const filesOf = (p: Post) => (isCarousel(p) ? p.slides : [p.fileName]);

/** Paylaşılacak metin (iletişim satırlarıyla); yasaklı ifade varsa hata. */
async function checkedCaption(db: SQLiteDatabase, p: Post): Promise<string> {
  const caption = captionOf(p, await getCaptionContact(db));
  const banned = findBannedPhrases(caption);
  if (banned.length > 0) throw new MetaError(`Metinde kullanılmaması gereken ifade var: ${banned.join(', ')}. Metni düzeltin.`);
  return caption;
}

/* ---------- Facebook: planlı gönderi ---------- */

const fbInFlight = new Map<number, Promise<void>>();

/**
 * Facebook Sayfasında gönderiyi planlar ya da günceller. İçerik ve saat değişmediyse bir şey yapmaz
 * (uygulama her açıldığında güvenle çağrılır). Saat 10 dakikadan yakınsa hemen yayınlar; geçtiyse dokunmaz.
 */
export function syncFacebook(db: SQLiteDatabase, postId: number): Promise<void> {
  const running = fbInFlight.get(postId);
  const next = (running ?? Promise.resolve()).then(() => doSyncFacebook(db, postId)).catch(() => {});
  fbInFlight.set(postId, next);
  return next.finally(() => {
    if (fbInFlight.get(postId) === next) fbInFlight.delete(postId);
  });
}

async function doSyncFacebook(db: SQLiteDatabase, postId: number): Promise<void> {
  const p = await getPost(db, postId);
  if (!p || p.status !== 'ready' || p.fbStatus === 'published') return;
  // Yalnızca hikâye: akışa gönderi düşmez; hikâyeyi sunucu paylaşır.
  if (isStoryDay(p.dayId)) return;
  const cfg = await getMetaConfig(db);
  const token = await pageToken();
  if (!cfg?.autoFacebook || !token) return;
  // Facebook gönderisi kutucuğu kapalı: planlı gönderi varsa kaldırılır.
  if (!parseChannels(p.channels).fbFeed) {
    if (p.fbPostId && p.fbStatus === 'scheduled') {
      await del(p.fbPostId, token).catch(() => {});
      await updatePost(db, p.id, { fbPostId: null, fbStatus: null, fbSig: null, fbError: null });
    }
    return;
  }

  let caption: string;
  try {
    caption = await checkedCaption(db, p);
  } catch (e) {
    await updatePost(db, p.id, { fbStatus: 'error', fbError: (e as Error).message, fbSig: null });
    return;
  }
  const sig = postSignature({ scheduledAt: p.scheduledAt, caption, files: filesOf(p) });
  if (p.fbSig === sig && p.fbStatus === 'scheduled') return;

  const at = fromLocalStamp(p.scheduledAt);
  const w = fbWindow(at);
  if (w === 'past') return;

  // Eski planlı gönderi kaldırılır (saat ya da metin değişti).
  if (p.fbPostId && p.fbStatus === 'scheduled') {
    await del(p.fbPostId, token).catch(() => {});
    await updatePost(db, p.id, { fbPostId: null, fbStatus: null, fbSig: null });
  }
  if (w === 'later') return; // 30 günden uzak: yaklaşınca kurulur.

  const now = w === 'now';
  const timing: Record<string, string> = now ? { published: 'true' } : { published: 'false', scheduled_publish_time: String(unixSeconds(at)) };
  try {
    const id = await createFacebookPost(cfg, token, p, caption, timing, now);
    await updatePost(db, p.id, { fbPostId: id, fbStatus: now ? 'published' : 'scheduled', fbError: null, fbSig: sig, fbAt: now ? new Date().toISOString() : null });
  } catch (e) {
    await updatePost(db, p.id, { fbStatus: 'error', fbError: (e as Error).message, fbSig: null });
  }
}

/** Facebook Sayfasında gönderiyi oluşturur (hemen ya da planlı); gönderi kimliğini döndürür. */
async function createFacebookPost(cfg: MetaConfig, token: string, p: Post, caption: string, timing: Record<string, string>, now: boolean): Promise<string> {
  if (p.kind === 'video') {
    const r = await upload(`${GRAPH_VIDEO_URL}/${cfg.pageId}/videos`, p.fileName, { description: caption, ...timing }, token, 'video/mp4');
    return String(r.id);
  }
  // Aynı görsel karuselde iki kez varsa bir kez yüklenir (tek görsel kalırsa normal fotoğraf gönderisi olur).
  const slides = isCarousel(p) ? (await dedupeFiles(p.slides)).keep : [p.fileName];
  if (slides.length > 1) {
    const media: string[] = [];
    for (const s of slides) {
      const r = await upload(`${GRAPH_URL}/${cfg.pageId}/photos`, s, { published: 'false', temporary: now ? undefined : 'true' }, token, 'image/jpeg');
      media.push(String(r.id));
    }
    const params: Record<string, string> = { message: caption, ...timing };
    media.forEach((m, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: m })));
    const r = await post(`${cfg.pageId}/feed`, params, token);
    return String(r.id);
  }
  const r = await upload(`${GRAPH_URL}/${cfg.pageId}/photos`, slides[0] ?? p.fileName, { message: caption, ...timing }, token, 'image/jpeg');
  return String(r.post_id ?? r.id);
}

export type FbResult = { ok: true; url: string | null; already?: boolean; storyError?: string } | { ok: false; message: string };

/** Facebook gönderisinin bağlantısı (kimlik "sayfa_gönderi" biçimindedir). */
const fbPostUrl = (id: string | null) => (id ? `https://www.facebook.com/${id}` : null);

/**
 * Paylaş düğmesi: Facebook Sayfasında HEMEN yayınlar. Planlanmış bir gönderi varsa önce o kaldırılır
 * (aynı içerik iki kez çıkmasın). Zaten yayınlandıysa yeniden yayınlamaz.
 */
export async function publishFacebookNow(db: SQLiteDatabase, postId: number): Promise<FbResult> {
  // Arka planda süren planlama bitsin; aynı anda iki istek olmasın.
  await fbInFlight.get(postId)?.catch(() => {});
  const p = await getPost(db, postId);
  if (!p) return { ok: false, message: 'İçerik bulunamadı.' };
  // Yalnızca hikâye (haftalık): akışa gönderi düşmez.
  if (isStoryDay(p.dayId)) return { ok: false, message: 'Bu içerik yalnızca hikâye olarak paylaşılır; akışa gönderilmez.' };
  if (!parseChannels(p.channels).fbFeed) return { ok: false, message: 'Bu içerik için Facebook gönderisi kapalı (paylaşım kutucukları).' };
  if (p.fbStatus === 'published') return { ok: true, url: fbPostUrl(p.fbPostId), already: true };
  // Planlı gönderinin saati geçtiyse Facebook onu zaten yayınlamıştır: silip yeniden göndermek yerine doğrulanır.
  if (p.fbStatus === 'scheduled' && p.fbPostId && fromLocalStamp(p.scheduledAt).getTime() <= Date.now()) {
    const c = await confirmScheduledFacebook(db, postId);
    if (c === 'published') return { ok: true, url: fbPostUrl((await getPost(db, postId))?.fbPostId ?? p.fbPostId), already: true };
    // Doğrulanamadıysa (bağlantı yok) yayında olabilecek gönderi silinmez; çift paylaşım olmasın.
    if (c === 'unknown') return { ok: false, message: "Facebook'taki planlı gönderinin durumu doğrulanamadı. İnternet bağlantınızı kontrol edip tekrar deneyin." };
    // Saati yeni geçtiyse Facebook birkaç dakika geç yayınlayabilir; silip yeniden göndermek çift paylaşım yapar.
    if (Date.now() - fromLocalStamp(p.scheduledAt).getTime() < 15 * 60_000) return { ok: false, message: 'Facebook planlı gönderiyi birazdan yayınlayacak. Birkaç dakika sonra bu ekranı yeniden açın.' };
  }
  const cfg = await getMetaConfig(db);
  const token = await pageToken();
  if (!cfg?.pageId || !token) return { ok: false, message: 'Facebook Sayfası bağlı değil. Ayarlar > Sosyal medya hesapları bölümünden bağlayın.' };
  let caption: string;
  try {
    caption = await checkedCaption(db, p);
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
  const run = (async (): Promise<FbResult> => {
    try {
      if (p.fbPostId && p.fbStatus === 'scheduled') {
        await del(p.fbPostId, token).catch(() => {});
        await updatePost(db, p.id, { fbPostId: null, fbStatus: null, fbSig: null });
      }
      const id = await createFacebookPost(cfg, token, p, caption, { published: 'true' }, true);
      const sig = postSignature({ scheduledAt: p.scheduledAt, caption, files: filesOf(p) });
      await updatePost(db, p.id, { fbPostId: id, fbStatus: 'published', fbError: null, fbSig: sig, fbAt: new Date().toISOString() });
      const story = await shareFacebookStory(db, p.id);
      return { ok: true, url: fbPostUrl(id), storyError: story.ok ? undefined : story.message };
    } catch (e) {
      const message = (e as Error).message || 'Facebook paylaşımı başarısız.';
      await updatePost(db, p.id, { fbStatus: 'error', fbError: message, fbSig: null }).catch(() => {});
      return { ok: false, message };
    }
  })();
  fbInFlight.set(postId, run.then(() => {}));
  try {
    return await run;
  } finally {
    fbInFlight.delete(postId);
  }
}

const fbTime = (ts: unknown): string | null => {
  if (typeof ts !== 'string') return null;
  const d = new Date(ts.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/**
 * Facebook'ta yayınlandı mı? Saati geçmiş planlı gönderi (uygulama kapalıyken Facebook'un yayınladığı) ya da kaydı
 * kaybolmuş gönderi için Sayfanın son yayınlarına bakılır: kimlik (gönderi ya da fotoğraf kimliği) veya aynı metin,
 * planlanan saatten en fazla 1 gün önce/2 gün sonra yayınlanmışsa eşleşir. Bulunursa durum "published", yayın zamanı
 * ve gerçek gönderi kimliği kaydedilir. Hata olursa hiçbir kayıt silinmez ('unknown').
 */
/** Bir kez (Aralık 2026 kararı): her paylaşım hikâyede de paylaşılsın — Instagram ve Facebook hikâyesi açılır. Sonra kullanıcı kapatabilir. */
export async function enableStoriesOnce(db: SQLiteDatabase): Promise<void> {
  if (await getSetting(db, 'stories_default_v1')) return;
  const cfg = await getMetaConfig(db);
  if (cfg) await saveMetaConfig(db, { ...cfg, igStory: true, fbStory: true });
  await setSetting(db, 'stories_default_v1', '1');
}

const fbStoryKey = (id: number) => `fb_story:${id}`;
const fbStoryInFlight = new Set<number>();

/**
 * Facebook Sayfası hikâyesi: hikâye (9:16) görseli yayınlanmamış fotoğraf olarak yüklenir, sonra /{page}/photo_stories.
 * Facebook hikâyeyi planlamaya izin vermez; gönderi yayınlandıktan sonra (en geç 6 saat) bir kez paylaşılır.
 */
export async function shareFacebookStory(db: SQLiteDatabase, postId: number): Promise<{ ok: true; skipped?: boolean } | { ok: false; message: string }> {
  if (fbStoryInFlight.has(postId)) return { ok: true, skipped: true };
  fbStoryInFlight.add(postId);
  try {
    const p = await getPost(db, postId);
    const cfg = await getMetaConfig(db);
    const done = !!(await getSetting(db, fbStoryKey(postId)).catch(() => null));
    if (!p || !parseChannels(p.channels).fbStory || !shouldShareFacebookStory(cfg, { ...p, scheduledMs: fromLocalStamp(p.scheduledAt).getTime() }, done)) return { ok: true, skipped: true };
    // Sunucu otomasyonu açıksa Facebook'ta yayınlanan (planlı ya da hemen) gönderilerin hikâyesini sunucu paylaşır;
    // uygulama da paylaşırsa hikâye iki kez çıkar.
    if (await serverSharesStories(db)) return { ok: true, skipped: true };
    const token = await pageToken();
    if (!cfg?.pageId || !token) return { ok: true, skipped: true };
    const r = await upload(`${GRAPH_URL}/${cfg.pageId}/photos`, p.storyFile!, { published: 'false' }, token, 'image/jpeg');
    const story = await post(`${cfg.pageId}/photo_stories`, { photo_id: String(r.id) }, token);
    await setSetting(db, fbStoryKey(postId), String(story.post_id ?? story.id ?? new Date().toISOString()));
    return { ok: true };
  } catch (e) {
    return { ok: false, message: `Facebook hikâyesi paylaşılamadı: ${(e as Error).message}` };
  } finally {
    fbStoryInFlight.delete(postId);
  }
}

/**
 * Facebook gönderisi olmayan içeriğin hikâyeleri (Paylaş'a basılınca, hemen): Facebook ve/veya Instagram hikâyesi.
 * Sunucu bağlıysa bu içerikleri saatinde sunucu paylaşır; burası kullanıcı beklemeden paylaşmak istediğinde çalışır.
 */
export async function shareStoriesDirect(db: SQLiteDatabase, postId: number, want: { fb: boolean; ig: boolean }): Promise<{ fb?: string | true; ig?: string | true }> {
  const p = await getPost(db, postId);
  const cfg = await getMetaConfig(db);
  const token = await pageToken();
  const out: { fb?: string | true; ig?: string | true } = {};
  if (!p?.storyFile || p.kind === 'video' || !cfg?.pageId || !token) return out;
  if (want.fb && !(await getSetting(db, fbStoryKey(postId)).catch(() => null))) {
    try {
      const r = await upload(`${GRAPH_URL}/${cfg.pageId}/photos`, p.storyFile, { published: 'false' }, token, 'image/jpeg');
      const story = await post(`${cfg.pageId}/photo_stories`, { photo_id: String(r.id) }, token);
      await setSetting(db, fbStoryKey(postId), String(story.post_id ?? story.id ?? new Date().toISOString()));
      out.fb = true;
    } catch (e) {
      out.fb = `Facebook hikâyesi paylaşılamadı: ${(e as Error).message}`;
    }
  }
  if (want.ig && cfg.igId) {
    let photo: string | null = null;
    try {
      const h = await hostImage(cfg, token, p.storyFile);
      photo = h.photoId;
      const sc = String((await post(`${cfg.igId}/media`, { image_url: h.url, media_type: 'STORIES' }, token)).id);
      await waitContainer(sc, token);
      await post(`${cfg.igId}/media_publish`, { creation_id: sc }, token);
      out.ig = true;
    } catch (e) {
      out.ig = `Instagram hikâyesi paylaşılamadı: ${(e as Error).message}`;
    } finally {
      if (photo) await del(photo, token).catch(() => {});
    }
  }
  const now = new Date().toISOString();
  if (out.fb === true || out.ig === true) await updatePost(db, postId, { status: 'shared', sharedAt: p.sharedAt ?? now });
  return out;
}

/**
 * Uygulama açılınca / öne gelince: son 6 saatte Facebook'ta yayınlanan (ya da planlı saati geçen) gönderilerin
 * hikâyesi henüz paylaşılmadıysa paylaşılır.
 */
/** Sunucu otomasyonu açıksa Facebook'un planlayıp yayınladığı gönderilerin hikâyelerini sunucu paylaşır (iki kez çıkmasın). */
async function serverSharesStories(db: SQLiteDatabase): Promise<boolean> {
  return !!(await getSetting(db, 'automation_ig_sent').catch(() => null));
}

export async function catchUpFacebookStories(db: SQLiteDatabase): Promise<void> {
  const cfg = await getMetaConfig(db);
  if (!cfg?.fbStory) return;
  if (await serverSharesStories(db)) return;
  const now = Date.now();
  const limit = FB_STORY_MAX_DELAY_HOURS * 3600_000;
  for (const p of await getPosts(db)) {
    if (!p.storyFile || p.kind === 'video') continue;
    const at = fromLocalStamp(p.scheduledAt).getTime();
    if (p.fbStatus === 'scheduled' && at <= now && now - at <= limit) await confirmScheduledFacebook(db, p.id);
    // Eski gönderilerde (yayını ve planlı saati 6 saatten eski) her açılışta boşuna okuma yapılmaz.
    else if (p.fbStatus === 'published' && Math.max(p.fbAt ? Date.parse(p.fbAt) || 0 : 0, at <= now ? at : 0) >= now - limit) await shareFacebookStory(db, p.id);
  }
}

export async function confirmScheduledFacebook(db: SQLiteDatabase, postId: number): Promise<'published' | 'pending' | 'unknown'> {
  const p = await getPost(db, postId);
  if (!p) return 'unknown';
  if (p.fbStatus === 'published') return 'published';
  if (p.fbStatus === 'publishing') return 'pending';
  const at = fromLocalStamp(p.scheduledAt);
  if (at.getTime() > Date.now()) return 'pending';
  // Hiç Facebook'a gönderilmemiş, eski içeriklerde Sayfa taranmaz (yalnızca planlanmış ya da durumu kaybolmuş olanlar).
  if (p.fbStatus !== 'scheduled' && !(p.fbStatus === null && Date.now() - at.getTime() < 14 * 24 * 3600_000)) return 'unknown';
  const cfg = await getMetaConfig(db);
  const token = await pageToken();
  if (!cfg?.pageId || !token) return 'unknown';
  try {
    const j = await get(`${cfg.pageId}/published_posts`, { fields: 'id,message,created_time,attachments{target{id}}', limit: '30' }, token);
    const list = (Array.isArray(j.data) ? j.data : []) as FbPagePost[];
    const contact = await getCaptionContact(db);
    const hit = matchFacebookPost(list, { fbPostId: p.fbPostId, caption: captionOf(p, contact), at }) ?? (contact ? matchFacebookPost(list, { fbPostId: null, caption: captionOf(p), at }) : null);
    if (!hit) return 'pending';
    await updatePost(db, p.id, { fbPostId: hit.id, fbStatus: 'published', fbError: null, fbAt: fbTime(hit.created_time) ?? at.toISOString() });
    // Facebook planlı gönderiyi yayınladı: hikâyesi (API ile planlanamadığı için) şimdi paylaşılır.
    if (!(await serverSharesStories(db))) void shareFacebookStory(db, p.id).catch(() => {});
    return 'published';
  } catch {
    return 'unknown';
  }
}

/** Planlı Facebook gönderisini kaldırır (içerik silinirken). Yayınlanmış gönderiye dokunmaz. */
export async function cancelFacebook(p: Pick<Post, 'fbPostId' | 'fbStatus'>): Promise<void> {
  if (!p.fbPostId || p.fbStatus !== 'scheduled') return;
  const token = await pageToken();
  if (token) await del(p.fbPostId, token).catch(() => {});
}

/* ---------- Instagram: tek dokunuşla yayın ---------- */

export type IgStep = 'upload' | 'container' | 'publish' | 'story';

export const IG_STEP_LABELS: Record<IgStep, string> = {
  upload: 'Görsel hazırlanıyor',
  container: "Instagram'a gönderiliyor",
  publish: 'Yayınlanıyor',
  story: 'Hikâye paylaşılıyor',
};

const igInFlight = new Set<number>();

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Görseli Sayfaya yayınlanmamış fotoğraf olarak yükler; Instagram'ın indirebileceği herkese açık adresi döndürür. */
async function hostImage(cfg: MetaConfig, token: string, file: string): Promise<{ photoId: string; url: string }> {
  const r = await upload(`${GRAPH_URL}/${cfg.pageId}/photos`, file, { published: 'false' }, token, 'image/jpeg');
  const photoId = String(r.id);
  const info = await get(photoId, { fields: 'images' }, token);
  const url = largestImageUrl(info);
  if (!url) throw new MetaError('Görsel için geçici adres alınamadı.');
  return { photoId, url };
}

async function waitContainer(id: string, token: string): Promise<void> {
  for (let i = 0; i < 30; i++) {
    const s = containerState(await get(id, { fields: 'status_code' }, token));
    if (s === 'ready') return;
    if (s === 'error') throw new MetaError('Instagram görseli işleyemedi. Görselin JPEG ve 4:5 oranında olduğundan emin olun.');
    await wait(2000);
  }
  throw new MetaError('Instagram görseli zamanında hazırlamadı. Biraz sonra yeniden deneyin.');
}

export type IgResult = { ok: true; permalink: string | null; storyError?: string } | { ok: false; message: string };

/**
 * Instagram'da yayınlar (görsel ya da karusel; ayar açıksa hikâye de). Aynı içerik iki kez yayınlanmaz.
 * Başarılı olursa içerik "Paylaşıldı" olur.
 */
export async function publishInstagram(db: SQLiteDatabase, postId: number, onStep?: (s: IgStep) => void): Promise<IgResult> {
  if (igInFlight.has(postId)) return { ok: false, message: 'Bu içerik şu anda yayınlanıyor.' };
  igInFlight.add(postId);
  const photos: string[] = [];
  let token: string | null = null;
  try {
    const p = await getPost(db, postId);
    if (!p) return { ok: false, message: 'İçerik bulunamadı.' };
    if (p.igStatus === 'published') return { ok: true, permalink: p.igPermalink };
    if (isStoryDay(p.dayId)) return { ok: false, message: 'Bu içerik yalnızca hikâye olarak paylaşılır; akışa gönderilmez.' };
    const ch = parseChannels(p.channels);
    if (!ch.igFeed) return { ok: false, message: 'Bu içerik için Instagram gönderisi kapalı (paylaşım kutucukları).' };
    const cfg = await getMetaConfig(db);
    token = await pageToken();
    if (!cfg?.igId || !token) return { ok: false, message: 'Instagram işletme hesabı bağlı değil. Ayarlar > Sosyal medya hesapları > Facebook bölümünden bağlayın.' };
    if (p.kind === 'video') return { ok: false, message: "Videolar şimdilik Instagram'da elle paylaşılır: Paylaş'a basın." };

    // Instagram hashtag sınırı: fazlası (sondakiler) yalnızca Instagram metninden çıkarılır.
    const caption = limitCaption(await checkedCaption(db, p), cfg.igMaxTags);
    // GitHub aktarımı (uygulama kapalıyken) zaten paylaştıysa yeniden paylaşılmaz.
    const existing = await existingOnInstagram(cfg.igId, token, caption).catch(() => null);
    if (existing) {
      await updatePost(db, p.id, { igMediaId: existing.id, igStatus: 'published', igError: null, igPermalink: existing.permalink, status: 'shared', sharedAt: p.sharedAt ?? new Date().toISOString(), igAt: igTime(existing.timestamp) });
      return { ok: true, permalink: existing.permalink };
    }
    await updatePost(db, p.id, { igStatus: 'publishing', igError: null });

    onStep?.('upload');
    const files = (await dedupeFiles(filesOf(p))).keep.slice(0, IG_MAX_CAROUSEL);
    const urls: string[] = [];
    for (const f of files) {
      const h = await hostImage(cfg, token, f);
      photos.push(h.photoId);
      urls.push(h.url);
    }

    onStep?.('container');
    let creation: string;
    if (urls.length > 1) {
      const children: string[] = [];
      for (const u of urls) children.push(String((await post(`${cfg.igId}/media`, { image_url: u, is_carousel_item: 'true' }, token)).id));
      for (const c of children) await waitContainer(c, token);
      creation = String((await post(`${cfg.igId}/media`, { media_type: 'CAROUSEL', children: children.join(','), caption }, token)).id);
    } else {
      creation = String((await post(`${cfg.igId}/media`, { image_url: urls[0], caption }, token)).id);
    }
    await waitContainer(creation, token);

    onStep?.('publish');
    const media = String((await post(`${cfg.igId}/media_publish`, { creation_id: creation }, token)).id);
    let permalink: string | null = null;
    try {
      const info = await get(media, { fields: 'permalink' }, token);
      permalink = typeof info.permalink === 'string' ? info.permalink : null;
    } catch {
      // Bağlantı alınamasa da gönderi yayınlandı.
    }
    await updatePost(db, p.id, { igMediaId: media, igStatus: 'published', igError: null, igPermalink: permalink, status: 'shared', sharedAt: new Date().toISOString(), igAt: new Date().toISOString() });

    let storyError: string | undefined;
    if (cfg.igStory && ch.igStory && p.storyFile) {
      onStep?.('story');
      try {
        const h = await hostImage(cfg, token, p.storyFile);
        photos.push(h.photoId);
        const sc = String((await post(`${cfg.igId}/media`, { image_url: h.url, media_type: 'STORIES' }, token)).id);
        await waitContainer(sc, token);
        await post(`${cfg.igId}/media_publish`, { creation_id: sc }, token);
      } catch (e) {
        storyError = (e as Error).message;
      }
    }
    // Facebook gönderisi yayındaysa onun hikâyesi de (henüz paylaşılmadıysa).
    void shareFacebookStory(db, p.id).catch(() => {});
    return { ok: true, permalink, storyError };
  } catch (e) {
    const message = (e as Error).message || 'Instagram paylaşımı başarısız.';
    await updatePost(db, postId, { igStatus: 'error', igError: message }).catch(() => {});
    return { ok: false, message };
  } finally {
    igInFlight.delete(postId);
    // Geçici (yayınlanmamış) Sayfa fotoğrafları silinir; Instagram görseli kendi sunucusuna almıştır.
    if (token) for (const id of photos) await del(id, token).catch(() => {});
  }
}
