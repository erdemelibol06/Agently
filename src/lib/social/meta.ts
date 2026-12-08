/**
 * Meta (Facebook Sayfası ve Instagram işletme hesabı) için saf yardımcılar.
 * Ağ çağrısı yapmaz; istek gövdeleri, zaman penceresi, yanıt okuma ve hata metinleri burada.
 */

export const GRAPH_VERSION = 'v23.0';
export const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;
export const GRAPH_VIDEO_URL = `https://graph-video.facebook.com/${GRAPH_VERSION}`;

/** Bağlantı için Graph API Gezgini'nde seçilecek izinler. */
export const META_PERMISSIONS = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'business_management',
  'instagram_basic',
  'instagram_content_publish',
  // Erişim (kaç kişiye ulaştı) sayıları için; yoksa yalnızca beğeni ve yorum gösterilir.
  'read_insights',
  'instagram_manage_insights',
];

/** Facebook planlı gönderi: en erken 10 dakika, en geç 30 gün sonrası. */
export const FB_MIN_LEAD_MS = 10 * 60_000;
export const FB_MAX_LEAD_MS = 30 * 24 * 3600_000;

/** Instagram sınırları. */
export const IG_MAX_CAPTION = 2200;
export const IG_MAX_HASHTAGS = 30;
/**
 * Instagram'ın gönderi başına hashtag sınırı (varsayılan). Aralık 2025'ten itibaren 30'dan 5'e indirildiği bildirildi;
 * ayarlardan değiştirilebilir (Sosyal medya hesapları > Instagram).
 */
export const IG_DEFAULT_MAX_TAGS = 5;
export const IG_TAG_LIMIT_OPTIONS = [5, 10, 30] as const;

/** Metindeki farklı hashtag sayısı (büyük/küçük harf farkı yok sayılır). */
export function countHashtags(text: string): number {
  return new Set((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((t) => t.toLocaleLowerCase('tr-TR'))).size;
}
export const IG_MAX_CAROUSEL = 10;

export interface MetaPage {
  id: string;
  name: string;
  token: string;
  ig: { id: string; username: string } | null;
}

/** Kaydedilen bağlantı (anahtar hariç; Sayfa anahtarı Keychain'de). */
export interface MetaConfig {
  pageId: string;
  pageName: string;
  igId: string | null;
  igUsername: string | null;
  connectedAt: string;
  /** Facebook'ta paylaşım saatinde kendiliğinden yayınla. */
  autoFacebook: boolean;
  /** Bildirime dokununca Instagram'da yayınla. */
  autoInstagram: boolean;
  /** Instagram'da hikâye olarak da paylaş (hikâye çıktısı varsa). */
  igStory: boolean;
  /** Facebook Sayfası hikâyesinde de paylaş (hikâye çıktısı varsa). */
  fbStory: boolean;
  /** Instagram'da gönderi başına en fazla hashtag (fazlası Instagram metninden çıkarılır). */
  igMaxTags: number;
}

export function parseMetaConfig(json: string | null): MetaConfig | null {
  try {
    const j = json ? JSON.parse(json) : null;
    if (!j || typeof j.pageId !== 'string' || !j.pageId) return null;
    return {
      pageId: j.pageId,
      pageName: typeof j.pageName === 'string' ? j.pageName : '',
      igId: typeof j.igId === 'string' && j.igId ? j.igId : null,
      igUsername: typeof j.igUsername === 'string' && j.igUsername ? j.igUsername : null,
      connectedAt: typeof j.connectedAt === 'string' ? j.connectedAt : '',
      autoFacebook: j.autoFacebook !== false,
      autoInstagram: j.autoInstagram !== false,
      igStory: j.igStory === true,
      fbStory: j.fbStory !== false,
      igMaxTags: typeof j.igMaxTags === 'number' && j.igMaxTags >= 1 && j.igMaxTags <= IG_MAX_HASHTAGS ? Math.round(j.igMaxTags) : IG_DEFAULT_MAX_TAGS,
    };
  } catch {
    return null;
  }
}

/** /me/accounts yanıtındaki Sayfalar (Instagram işletme hesabı bağlıysa onunla). */
export function parseAccounts(json: unknown): MetaPage[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: MetaPage[] = [];
  for (const p of data) {
    if (!p || typeof p.id !== 'string' || typeof p.access_token !== 'string') continue;
    const ig = p.instagram_business_account;
    out.push({
      id: p.id,
      name: typeof p.name === 'string' ? p.name : p.id,
      token: p.access_token,
      ig: ig && typeof ig.id === 'string' ? { id: ig.id, username: typeof ig.username === 'string' ? ig.username : '' } : null,
    });
  }
  return out;
}

export type FbWindow = 'past' | 'now' | 'schedule' | 'later';

/**
 * Facebook'a ne zaman gönderilir: zamanı geçtiyse hiç ('past'), 10 dakikadan yakınsa hemen ('now'),
 * 30 gün içindeyse planlı ('schedule'), daha uzaksa sonra ('later': uygulama açıldıkça yeniden denenir).
 */
export function fbWindow(at: Date, now: Date = new Date()): FbWindow {
  const lead = at.getTime() - now.getTime();
  if (lead <= 0) return 'past';
  if (lead < FB_MIN_LEAD_MS) return 'now';
  if (lead <= FB_MAX_LEAD_MS) return 'schedule';
  return 'later';
}

export const unixSeconds = (d: Date) => Math.floor(d.getTime() / 1000);

/** İçerik değişti mi? Planlı Facebook gönderisi yalnızca imza değişince yeniden kurulur. */
export function postSignature(p: { scheduledAt: string; caption: string; files: string[] }): string {
  const s = `${p.scheduledAt}|${p.files.join(',')}|${p.caption}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${p.scheduledAt}:${h.toString(36)}`;
}

/** Instagram açıklaması: `maxTags` etiketten fazlası (sondakiler) atılır, 2200 karakter sınırı uygulanır. */
export function limitCaption(caption: string, maxTags: number = IG_MAX_HASHTAGS): string {
  let count = 0;
  const out = caption.replace(/#[\p{L}\p{N}_]+/gu, (tag) => (++count > maxTags ? '' : tag));
  const cleaned = out.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+\n/g, '\n').trim();
  return cleaned.length > IG_MAX_CAPTION ? cleaned.slice(0, IG_MAX_CAPTION).trimEnd() : cleaned;
}

/** Bir fotoğrafın en büyük boyutlu adresi (GET /{photo}?fields=images). */
export function largestImageUrl(json: unknown): string | null {
  const images = (json as { images?: unknown })?.images;
  if (!Array.isArray(images)) return null;
  let best: { source: string; width: number } | null = null;
  for (const im of images) {
    if (!im || typeof im.source !== 'string') continue;
    const w = typeof im.width === 'number' ? im.width : 0;
    if (!best || w > best.width) best = { source: im.source, width: w };
  }
  return best?.source ?? null;
}

/** Instagram kapsayıcı durumu: hazır, hata ya da bekliyor. */
export function containerState(json: unknown): 'ready' | 'error' | 'wait' {
  const code = (json as { status_code?: unknown })?.status_code;
  if (code === 'FINISHED' || code === 'PUBLISHED') return 'ready';
  if (code === 'ERROR' || code === 'EXPIRED') return 'error';
  return 'wait';
}

export interface GraphError {
  code: number | null;
  subcode: number | null;
  message: string;
}

export function readGraphError(json: unknown): GraphError | null {
  const e = (json as { error?: { code?: unknown; error_subcode?: unknown; message?: unknown; error_user_msg?: unknown } })?.error;
  if (!e) return null;
  return {
    code: typeof e.code === 'number' ? e.code : null,
    subcode: typeof e.error_subcode === 'number' ? e.error_subcode : null,
    message: typeof e.error_user_msg === 'string' && e.error_user_msg ? e.error_user_msg : typeof e.message === 'string' ? e.message : 'Bilinmeyen hata',
  };
}

/** İzinlerin Türkçe adları (eksik izin ekranında gösterilir). */
export const PERMISSION_LABELS: Record<string, string> = {
  pages_show_list: 'Sayfalarınızı listeleme',
  pages_read_engagement: 'Sayfa içeriğini okuma',
  pages_manage_posts: 'Sayfada gönderi paylaşma',
  business_management: 'İşletme portföyündeki Sayfalar',
  instagram_basic: 'Instagram hesabını görme',
  instagram_content_publish: "Instagram'da paylaşma",
  read_insights: 'Sayfa istatistikleri',
  instagram_manage_insights: 'Instagram istatistikleri',
};

/** Bunlar olmadan Facebook'ta paylaşım yapılamaz. */
export const REQUIRED_PERMISSIONS = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'] as const;
/** Instagram'da paylaşım için. */
export const INSTAGRAM_PERMISSIONS = ['instagram_basic', 'instagram_content_publish'] as const;

export const permissionText = (p: string) => (PERMISSION_LABELS[p] ? `${PERMISSION_LABELS[p]} (${p})` : p);

export interface PermissionState {
  granted: string[];
  declined: string[];
}

/** /me/permissions yanıtı. */
export function parsePermissions(json: unknown): PermissionState {
  const data = (json as { data?: { permission?: unknown; status?: unknown }[] })?.data;
  const out: PermissionState = { granted: [], declined: [] };
  for (const d of Array.isArray(data) ? data : []) {
    if (typeof d?.permission !== 'string') continue;
    if (d.status === 'granted') out.granted.push(d.permission);
    else if (d.status === 'declined') out.declined.push(d.permission);
  }
  return out;
}

export interface MissingPermissions {
  required: string[];
  instagram: string[];
  /** Eksiklerden kullanıcının izin penceresinde kapattıkları. */
  declined: string[];
}

export function missingPermissions(s: PermissionState): MissingPermissions {
  const has = (p: string) => s.granted.includes(p);
  const required = REQUIRED_PERMISSIONS.filter((p) => !has(p));
  const instagram = INSTAGRAM_PERMISSIONS.filter((p) => !has(p));
  return { required, instagram, declined: [...required, ...instagram].filter((p) => s.declined.includes(p)) };
}

/** Graph hatasını kullanıcıya anlaşılır Türkçe metne çevirir. */
export function explainGraphError(e: GraphError): string {
  const c = e.code;
  if (c === 190) return 'Meta bağlantısının süresi dolmuş ya da iptal edilmiş. Ayarlar > Sosyal medya hesapları > Facebook bölümünden yeniden bağlanın.';
  if (c === 4 || c === 17 || c === 32 || c === 613) return 'Meta istek sınırına ulaşıldı. Biraz sonra yeniden deneyin.';
  if (c === 9 || e.subcode === 2207042) return 'Instagram günlük paylaşım sınırına ulaşıldı. Yarın yeniden deneyin.';
  if (c === 9007 || e.subcode === 2207027) return 'Instagram görseli henüz hazırlamadı. Biraz sonra yeniden deneyin.';
  if (c === 36003 || e.subcode === 2207009) return 'Görsel oranı Instagram için uygun değil.';
  // "Bu işlem için 'pages_read_engagement' izni gerekir" gibi hatalar: izin adını Türkçe göster.
  const named = META_PERMISSIONS.filter((p) => e.message.includes(p));
  if ((c === 100 || c === 10 || c === 200) && named.length && /permission/i.test(e.message)) {
    return `Bu bağlantıda şu izin yok: ${named.map(permissionText).join(', ')}. Kolay kurulumda "İzinleri yeniden ver"e basın ya da anahtarı alırken bu izni de seçin.`;
  }
  if (c === 10 || c === 200 || (c !== null && c >= 200 && c < 300)) return `İzin eksik: anahtarı alırken tüm izinleri seçtiğinizden emin olun. Ayrıntı: ${e.message}`;
  if (c === 100 && /scheduled_publish_time/i.test(e.message)) return 'Planlanan saat Facebook sınırlarının dışında (en erken 10 dakika, en geç 30 gün sonrası).';
  return e.message;
}

/** application/x-www-form-urlencoded gövde. */
export function formBody(params: Record<string, string | number | boolean | undefined | null>): string {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
}

/** Instagram gönderi bağlantısı ya da kullanıcı adından profil adresi. */
export function instagramProfileUrl(username: string | null): string | null {
  return username ? `https://www.instagram.com/${username.replace(/^@/, '')}/` : null;
}

/** Facebook hikâyesi gönderiden en fazla bu kadar sonra paylaşılır (geç kalmış hikâye paylaşılmaz). */
export const FB_STORY_MAX_DELAY_HOURS = 6;

/** Gönderi yayınlandıktan sonra Facebook hikâyesi paylaşılmalı mı. */
export function shouldShareFacebookStory(
  cfg: Pick<MetaConfig, 'fbStory'> | null,
  p: { storyFile: string | null; kind?: string; fbStatus: string | null; fbAt: string | null; scheduledMs?: number },
  done: boolean,
  now = Date.now(),
): boolean {
  if (!cfg?.fbStory || done || !p.storyFile || p.kind === 'video' || p.fbStatus !== 'published') return false;
  // Yayın zamanı bilinmeyen (eski) gönderilerde hikâye paylaşılmaz. Planlı gönderide Facebook'un verdiği zaman
  // oluşturma anı olabileceği için planlanan saatle karşılaştırılır; geç olanı esas alınır.
  const fb = p.fbAt ? Date.parse(p.fbAt) : NaN;
  // İleri tarihli gönderi hemen paylaşıldıysa planlı saat henüz gelmemiştir; o durumda yalnızca yayın zamanı geçerli.
  const sched = p.scheduledMs !== undefined && Number.isFinite(p.scheduledMs) && p.scheduledMs <= now ? p.scheduledMs : -Infinity;
  const at = Math.max(Number.isFinite(fb) ? fb : -Infinity, sched);
  if (!Number.isFinite(at)) return false;
  return now - at <= FB_STORY_MAX_DELAY_HOURS * 3600_000;
}

/** Paylaşım tercihleri: hesap bağlanmadan önce (kurulum sihirbazında) seçilir, bağlanınca hesaba uygulanır. */
export interface ShareDefaults {
  igStory: boolean;
  fbStory: boolean;
  igMaxTags: number;
}

export const DEFAULT_SHARE_DEFAULTS: ShareDefaults = { igStory: true, fbStory: true, igMaxTags: IG_DEFAULT_MAX_TAGS };

export function parseShareDefaults(json: string | null | undefined): ShareDefaults {
  try {
    const j = json ? JSON.parse(json) : {};
    const n = Number(j?.igMaxTags);
    return {
      igStory: j?.igStory !== false,
      fbStory: j?.fbStory !== false,
      igMaxTags: (IG_TAG_LIMIT_OPTIONS as readonly number[]).includes(n) ? n : IG_DEFAULT_MAX_TAGS,
    };
  } catch {
    return { ...DEFAULT_SHARE_DEFAULTS };
  }
}
