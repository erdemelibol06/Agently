/**
 * Geçmiş paylaşımlar: acentenin Facebook Sayfası ve Instagram işletme hesabındaki kendi gönderileri.
 * Saf mantık (Graph API yanıtlarını çözer, metni ve hashtagleri ayırır); indirme ve kayıt features/social/historyService içinde.
 * Yalnızca gönderinin kendisi (görsel, metin, hashtag, tarih, bağlantı) alınır; yorumlar ve beğenenler ALINMAZ
 * (müşteri kişisel verisi uygulamada tutulmaz).
 */

export type HistoryPlatform = 'facebook' | 'instagram';

export interface RemotePast {
  /** "facebook:<id>" ya da "instagram:<id>" */
  id: string;
  platform: HistoryPlatform;
  createdAt: string;
  caption: string;
  permalink: string | null;
  /** Görsel adresleri (karuselde sırayla; videoda kapak görseli). */
  images: string[];
  isVideo: boolean;
}

export interface PastPage {
  items: RemotePast[];
  /** Daha eski gönderiler için imleç (yoksa null: sona gelindi). */
  after: string | null;
}

/** Karuselde en fazla bu kadar görsel indirilir (Instagram sınırı 20; çoğu gönderi daha az). */
export const MAX_PAST_IMAGES = 10;

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function afterOf(json: Record<string, unknown>): string | null {
  const paging = obj(json.paging);
  if (!str(paging.next)) return null;
  return str(obj(paging.cursors).after);
}

const uniq = (list: (string | null)[]) => [...new Set(list.filter((x): x is string => !!x))];

/** `/{page-id}/posts` yanıtı. */
export function parseFacebookPosts(json: Record<string, unknown>): PastPage {
  const items: RemotePast[] = [];
  for (const p of arr(json.data)) {
    const id = str(p.id);
    if (!id) continue;
    const att = arr(obj(p.attachments).data)[0] ?? {};
    const subs = arr(obj(att.subattachments).data);
    const imgOf = (a: Record<string, unknown>) => str(obj(obj(a.media).image).src);
    const images = uniq(subs.length > 0 ? subs.map(imgOf) : [imgOf(att), str(p.full_picture)]).slice(0, MAX_PAST_IMAGES);
    const caption = str(p.message) ?? '';
    if (!caption && images.length === 0) continue; // Paylaşılan bağlantı, profil fotoğrafı değişikliği vb.
    const type = String(att.media_type ?? att.type ?? '');
    items.push({
      id: `facebook:${id}`,
      platform: 'facebook',
      createdAt: str(p.created_time) ?? '',
      caption,
      permalink: str(p.permalink_url),
      images,
      isVideo: /video/i.test(type),
    });
  }
  return { items, after: afterOf(json) };
}

/** `/{ig-user-id}/media` yanıtı. */
export function parseInstagramMedia(json: Record<string, unknown>): PastPage {
  const items: RemotePast[] = [];
  for (const m of arr(json.data)) {
    const id = str(m.id);
    if (!id) continue;
    const type = String(m.media_type ?? '');
    const imgOf = (x: Record<string, unknown>) => (String(x.media_type ?? '') === 'VIDEO' ? str(x.thumbnail_url) : str(x.media_url));
    const children = arr(obj(m.children).data);
    const images = uniq(type === 'CAROUSEL_ALBUM' && children.length > 0 ? children.map(imgOf) : [imgOf(m)]).slice(0, MAX_PAST_IMAGES);
    items.push({
      id: `instagram:${id}`,
      platform: 'instagram',
      createdAt: str(m.timestamp) ?? '',
      caption: str(m.caption) ?? '',
      permalink: str(m.permalink),
      images,
      isVideo: type === 'VIDEO',
    });
  }
  return { items, after: afterOf(json) };
}

const TAG = /#[\p{L}\p{N}_]+/gu;
const TAG_ONLY_LINE = /^[\s.·•|-]*(#[\p{L}\p{N}_]+[\s.,·•|-]*)+$/u;

/**
 * Gönderi metnini ana metin ve hashtag listesine ayırır. Sondaki yalnızca hashtaglerden oluşan satırlar
 * metinden çıkarılır; cümle içindeki hashtagler metinde kalır ama listeye de eklenir.
 */
export function splitCaption(caption: string): { body: string; hashtags: string[] } {
  const lines = caption.replace(/\r\n/g, '\n').split('\n');
  while (lines.length > 0 && (lines[lines.length - 1].trim() === '' || TAG_ONLY_LINE.test(lines[lines.length - 1].trim()))) lines.pop();
  const body = lines.join('\n').trim();
  const seen = new Set<string>();
  const hashtags: string[] = [];
  for (const t of caption.match(TAG) ?? []) {
    const key = t.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    seen.add(key);
    hashtags.push(t);
  }
  return { body, hashtags };
}

/** Graph API alan listeleri. */
export const FB_POST_FIELDS = 'id,message,created_time,permalink_url,full_picture,attachments{media_type,type,media,subattachments.limit(20){media}}';
export const IG_MEDIA_FIELDS = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}';

/** "2026-11-01T10:00:00+0000" → "1 Kasım 2026" */
export function pastDate(iso: string, short = false): string {
  const d = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: short ? 'short' : 'long', year: 'numeric' });
}
