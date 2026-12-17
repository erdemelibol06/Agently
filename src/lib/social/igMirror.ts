/**
 * Instagram aktarımı (uygulama kapalıyken): Facebook Sayfasında yayınlanan, bu uygulamanın planladığı
 * görselli gönderiler aynı görsel ve metinle Instagram'da da yayınlanır. GitHub'daki ücretsiz zamanlanmış görev
 * (scripts/instagram-aktar.mjs) ve uygulama aynı kodu kullanır; bu dosya hiçbir şey içe aktarmaz.
 * Müşteri bilgisi yoktur: yalnızca Sayfada zaten yayınlanmış gönderinin görseli ve metni kullanılır.
 */

export const MIRROR_SECRET_NAME = 'INSTAGRAM_AKTARIM';
/** Bundan eski Facebook gönderileri aktarılmaz (GitHub gecikse de yakalanır, eski gönderiler taşınmaz). */
export const MIRROR_WINDOW_HOURS = 24;
/** Facebook'ta yayınlandıktan bu kadar sonra aktarılır: uygulama açıksa Instagram'ı kendisi paylaşmış olur. */
export const MIRROR_MIN_AGE_MIN = 8;

export interface MirrorConfig {
  pageId: string;
  igId: string;
  token: string;
  /** Gönderileri yayınlayan Meta uygulaması; yalnızca onun gönderileri aktarılır. Boşsa tüm görselli gönderiler. */
  appId: string | null;
  /** Instagram'da en fazla hashtag (fazlası atılır). Eski anahtarlarda yoksa MIRROR_DEFAULT_MAX_TAGS. */
  maxTags?: number;
  /** Sunucu, Facebook'un planlayıp yayınladığı gönderilerin hikâyesini de paylaşsın (uygulamadaki hikâye ayarları). */
  fbStory?: boolean;
  igStory?: boolean;
}

export const MIRROR_DEFAULT_MAX_TAGS = 5;

/** GitHub gizli değerine yapıştırılan metin. */
export function serializeMirrorConfig(c: MirrorConfig): string {
  return JSON.stringify({ v: 1, pageId: c.pageId, igId: c.igId, appId: c.appId, maxTags: c.maxTags ?? MIRROR_DEFAULT_MAX_TAGS, fbStory: !!c.fbStory, igStory: !!c.igStory, token: c.token });
}

export function parseMirrorConfig(raw: string | null | undefined): MirrorConfig | null {
  try {
    const j = JSON.parse(String(raw ?? '').trim());
    const s = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);
    const pageId = s(j?.pageId);
    const igId = s(j?.igId);
    const token = s(j?.token);
    if (!pageId || !igId || !token) return null;
    const maxTags = typeof j?.maxTags === 'number' && j.maxTags >= 1 && j.maxTags <= 30 ? Math.round(j.maxTags) : MIRROR_DEFAULT_MAX_TAGS;
    return { pageId, igId, token, appId: s(j?.appId), maxTags, fbStory: j?.fbStory === true, igStory: j?.igStory === true };
  } catch {
    return null;
  }
}

interface FbMedia {
  image?: { src?: string };
}
interface FbAttachment {
  type?: string;
  media_type?: string;
  target?: { id?: string };
  media?: FbMedia;
  subattachments?: { data?: FbAttachment[] };
}
export interface FbPagePost {
  id: string;
  message?: string;
  created_time?: string;
  application?: { id?: string };
  attachments?: { data?: FbAttachment[] };
}

export interface MirrorImage {
  /** Fotoğraf kimliği (en büyük boyut için /{id}?fields=images). */
  photoId: string | null;
  /** Yedek: ekteki görsel adresi. */
  src: string | null;
}

const isVideo = (a: FbAttachment) => /video/i.test(a.type ?? '') || /video/i.test(a.media_type ?? '');

/** Gönderinin görselleri (en fazla 10; video içeren gönderi aktarılmaz → null). */
export function imagesOf(p: FbPagePost): MirrorImage[] | null {
  const top = p.attachments?.data?.[0];
  if (!top) return [];
  const list = top.subattachments?.data?.length ? top.subattachments.data : [top];
  if (list.some(isVideo) || isVideo(top)) return null;
  return list
    .map((a) => ({ photoId: a.target?.id ?? null, src: a.media?.image?.src ?? null }))
    .filter((x) => x.photoId || x.src)
    .slice(0, 10);
}

/** Metin karşılaştırması için sade hâl (boşluk, büyük/küçük harf, hashtag farkı yok sayılır). */
export function captionKey(text: string | null | undefined): string {
  return String(text ?? '')
    .replace(/#[\p{L}\p{N}_]+/gu, ' ')
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Bu metinle Instagram'da son 2 günde paylaşılmış gönderi var mı (uygulama ya da aktarım paylaşmış)?
 * Daha eski aynı metinli gönderiler (geçmişten yeniden paylaşım) sayılmaz.
 */
export function findOnInstagram<T extends { caption?: string | null; timestamp?: string | null }>(caption: string, media: T[], now: Date = new Date()): T | null {
  const key = captionKey(caption);
  if (key.length < 12) return null;
  const fresh = (m: T) => {
    if (!m.timestamp) return true;
    const at = Date.parse(m.timestamp.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
    return !Number.isFinite(at) || now.getTime() - at <= 48 * 3600_000;
  };
  return media.find((m) => fresh(m) && captionKey(m.caption) === key) ?? null;
}

/**
 * Aktarılacak Facebook gönderileri: penceredeki, en az MIRROR_MIN_AGE_MIN dakikalık, görselli (video değil),
 * metni olan, bu uygulamanın yayınladığı ve daha önce aktarılmamış gönderiler (eskiden yeniye).
 */
export function pickMirrorCandidates(posts: FbPagePost[], opts: { appId: string | null; done: Set<string>; now?: Date }): FbPagePost[] {
  const now = (opts.now ?? new Date()).getTime();
  return posts
    .filter((p) => {
      if (!p.id || opts.done.has(p.id) || !p.message?.trim()) return false;
      const at = Date.parse((p.created_time ?? '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
      if (!Number.isFinite(at)) return false;
      const age = now - at;
      if (age < MIRROR_MIN_AGE_MIN * 60_000 || age > MIRROR_WINDOW_HOURS * 3600_000) return false;
      if (opts.appId && p.application?.id !== opts.appId) return false;
      const imgs = imagesOf(p);
      return !!imgs && imgs.length > 0;
    })
    .sort((a, b) => ((a.created_time ?? '') < (b.created_time ?? '') ? -1 : 1));
}

/**
 * Uygulamadaki içeriğin Sayfada yayınlanmış hâli: kimlik (gönderi ya da fotoğraf kimliği) eşleşirse ya da aynı metin
 * planlanan saatten en fazla 1 gün önce / 2 gün sonra yayınlandıysa. (Geçmişten yeniden paylaşımda eski gönderi eşleşmez.)
 */
export function matchFacebookPost(list: FbPagePost[], want: { fbPostId: string | null; caption: string; at: Date }): FbPagePost | null {
  const key = captionKey(want.caption);
  const lo = want.at.getTime() - 24 * 3600_000;
  const hi = want.at.getTime() + 2 * 24 * 3600_000;
  const short = (id: string) => id.split('_').pop() ?? id;
  return (
    list.find((x) => {
      if (want.fbPostId) {
        const ids = [x.id, ...(x.attachments?.data ?? []).map((a) => a.target?.id ?? '')].filter(Boolean).map(short);
        if (ids.includes(short(want.fbPostId))) return true;
      }
      const t = Date.parse((x.created_time ?? '').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
      return key.length >= 12 && captionKey(x.message) === key && t >= lo && t <= hi;
    }) ?? null
  );
}
