/**
 * "Sektörde öne çıkanlar": Instagram Graph API hashtag araması (ig_hashtag_search + top_media) sonuçlarının işlenmesi (saf, testli).
 * Sınır: işletme hesabı başına 7 günde (kayan) en fazla 30 farklı hashtag; aynı etiketi tekrar sorgulamak sayılmaz.
 * Kullanıcı adı alınamaz (API vermez); görüntülenme sayısı yoktur. Başkasının metni saklanmaz, yalnızca ilk cümlesi (kanca) gösterilir.
 */

import { FEED_PREVIEW_CHARS } from '../ai/humanize';

export const HASHTAG_WEEK_LIMIT = 30;
const WEEK_MS = 7 * 24 * 3600_000;
/** Sonuçlar bu süre boyunca yeniden sorgulanmadan gösterilir. */
export const HASHTAG_CACHE_HOURS = 6;
export const DEFAULT_SECTOR_TAGS = ['kasko', 'sigorta', 'trafiksigortası'];

/** "#Trafik Sigortası" → "trafiksigortası" (Instagram etiketleri büyük/küçük harf duyarsız). */
export function normalizeTag(tag: string): string {
  return tag
    .replace(/^#/, '')
    .replace(/İ/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^0-9a-zçğıöşüâîû_]/g, '');
}

/** Etiket → ilk sorgulandığı an (ISO). 7 günden eskiler atılır. */
export type TagUsage = Record<string, string>;

export function parseTagUsage(raw: string | null | undefined, now = Date.now()): TagUsage {
  try {
    const j = raw ? JSON.parse(raw) : {};
    const out: TagUsage = {};
    for (const [k, v] of Object.entries(j ?? {})) if (typeof v === 'string' && now - Date.parse(v) < WEEK_MS) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/** Bu etiket sorgulanabilir mi: son 7 günde sorgulandıysa sayılmaz; değilse 30 sınırına bakılır. */
export function canQueryTag(usage: TagUsage, tag: string): boolean {
  return tag in usage || Object.keys(usage).length < HASHTAG_WEEK_LIMIT;
}

export function recordTag(usage: TagUsage, tag: string, now = Date.now()): TagUsage {
  return tag in usage ? usage : { ...usage, [tag]: new Date(now).toISOString() };
}

export const remainingTags = (usage: TagUsage) => Math.max(0, HASHTAG_WEEK_LIMIT - Object.keys(usage).length);

/** İlk sorgu 7 gün dolunca hakkı geri gelir; en erken ne zaman. */
export function nextFreeAt(usage: TagUsage): Date | null {
  const times = Object.values(usage).map((v) => Date.parse(v));
  return times.length ? new Date(Math.min(...times) + WEEK_MS) : null;
}

export interface SectorPost {
  id: string;
  tag: string;
  /** Akışta görünen ilk cümle (etiketler çıkarılmış). */
  hook: string;
  formula: string;
  likes: number | null;
  comments: number | null;
  mediaType: string;
  permalink: string | null;
  timestamp: string | null;
}

/** Açıklamanın ilk cümlesi/satırı, hashtag ve fazla boşluk olmadan (en fazla 125 karakter). */
export function hookOf(caption: string): string {
  const line = (caption.split('\n').map((l) => l.replace(/#[^\s#]+/g, '').trim()).find((l) => l.length > 0) ?? '').replace(/\s+/g, ' ');
  const sentence = (line.match(/^.+?[.!?](?=\s|$)/u) ?? [line])[0].trim();
  if (sentence.length <= FEED_PREVIEW_CHARS) return sentence;
  const cut = sentence.slice(0, FEED_PREVIEW_CHARS);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 60)).trim()}…`;
}

const lower = (s: string) => s.replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');

/** Kancanın hangi kalıba benzediği (HOOK_FORMULAS kimlikleri); anlaşılmazsa boş. */
export function detectFormula(hook: string): string {
  const h = lower(hook);
  if (!h) return '';
  if (/bilmeniz gereken|\d+\s+(şey|madde|ipucu)/u.test(h)) return 'bilmeniz';
  if (/\d+\s+adım/u.test(h)) return 'adim';
  if (/siz de|sen de/u.test(h)) return 'siz-de';
  if (/yanlış|sanıyor|sanılan|doğru bilinen/u.test(h)) return 'yanlis';
  if (/hata/u.test(h)) return 'hata';
  if (/fark/u.test(h)) return 'fark';
  if (/nedir|ne demek/u.test(h)) return 'nedir';
  if (/başınıza|düşünün|hayal edin|bir sabah|bir gün/u.test(h)) return 'senaryo';
  if (/kontrol|bakın|göz atın/u.test(h)) return 'kontrol';
  if (/yapmadan|sakın|dikkat|uyarı/u.test(h)) return 'uyari';
  if (h.includes('?')) return 'soru';
  return '';
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** top_media yanıtı → gönderiler (açıklaması olmayanlar atlanır). */
export function parseTopMedia(json: unknown, tag: string): SectorPost[] {
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: SectorPost[] = [];
  for (const m of data as Record<string, unknown>[]) {
    const hook = hookOf(typeof m.caption === 'string' ? m.caption : '');
    if (!hook || typeof m.id !== 'string') continue;
    out.push({
      id: m.id,
      tag,
      hook,
      formula: detectFormula(hook),
      likes: num(m.like_count),
      comments: num(m.comments_count),
      mediaType: typeof m.media_type === 'string' ? m.media_type : '',
      permalink: typeof m.permalink === 'string' ? m.permalink : null,
      timestamp: typeof m.timestamp === 'string' ? m.timestamp : null,
    });
  }
  return out;
}

/** Etkileşime göre sıralı, tekrarsız (aynı gönderi birden çok etikette çıkabilir). */
export function rankSectorPosts(list: SectorPost[], max = 15): SectorPost[] {
  const seen = new Set<string>();
  const score = (p: SectorPost) => (p.likes ?? 0) + 2 * (p.comments ?? 0);
  return list
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .sort((a, b) => score(b) - score(a))
    .slice(0, max);
}

export const MEDIA_TYPE_LABELS: Record<string, string> = { IMAGE: 'Fotoğraf', VIDEO: 'Video', CAROUSEL_ALBUM: 'Karusel', REELS: 'Reels' };

/** "Bu kalıpla bizimkini yaz": içerik notu (başkasının metni kopyalanmaz, yalnızca biçimi örnek alınır). */
export function patternNote(p: Pick<SectorPost, 'hook' | 'tag'>, formulaHow: string): string {
  return [
    `Instagram'da #${p.tag} etiketinde öne çıkan bir paylaşımın ilk cümle biçimini örnek al.`,
    formulaHow ? `Kalıp: ${formulaHow}` : '',
    `Örnek (yalnızca biçim için; kelimeleri, iddiaları ve rakamları KOPYALAMA): "${p.hook}"`,
    'Kendi özgün metnini yaz; başka hesabın adı, markası ya da içeriği geçmesin.',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Meta hatası izin eksikliğinden mi (Instagram Public Content Access / instagram_basic). */
export const isPermissionError = (message: string) => /izin|permission|public content|\(#10\)|\(#200\)|OAuth|kod 10|kod 200/i.test(message);
