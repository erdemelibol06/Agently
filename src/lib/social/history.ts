/**
 * Geçmiş paylaşımlar: acentenin Facebook Sayfası ve Instagram işletme hesabındaki kendi gönderileri.
 * Saf mantık (Graph API yanıtlarını çözer, metni ve hashtagleri ayırır); indirme ve kayıt features/social/historyService içinde.
 * Yalnızca gönderinin kendisi (görsel, metin, hashtag, tarih, bağlantı) alınır; yorumlar ve beğenenler ALINMAZ
 * (müşteri kişisel verisi uygulamada tutulmaz).
 */

import type { TextRequest } from "../ai/adapters";
import { lengthInstruction, toneInstruction, type TextTone } from "../ai/tone";
import { captionKey } from "./igMirror";

export type HistoryPlatform = "facebook" | "instagram";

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

const str = (v: unknown): string | null =>
  typeof v === "string" && v ? v : null;
const arr = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" ? (v as Record<string, unknown>) : {};

function afterOf(json: Record<string, unknown>): string | null {
  const paging = obj(json.paging);
  if (!str(paging.next)) return null;
  return str(obj(paging.cursors).after);
}

const uniq = (list: (string | null)[]) => [
  ...new Set(list.filter((x): x is string => !!x)),
];

/** `/{page-id}/posts` yanıtı. */
export function parseFacebookPosts(json: Record<string, unknown>): PastPage {
  const items: RemotePast[] = [];
  for (const p of arr(json.data)) {
    const id = str(p.id);
    if (!id) continue;
    const att = arr(obj(p.attachments).data)[0] ?? {};
    const subs = arr(obj(att.subattachments).data);
    const imgOf = (a: Record<string, unknown>) =>
      str(obj(obj(a.media).image).src);
    // Tek görselde ek görseli ile full_picture AYNI fotoğrafın farklı boyutlu adresleridir; yalnızca biri alınır
    // (ikisini birden almak her görseli çift gösteriyordu).
    const single = imgOf(att) ?? str(p.full_picture);
    const images = uniq(subs.length > 0 ? subs.map(imgOf) : [single]).slice(
      0,
      MAX_PAST_IMAGES,
    );
    const caption = str(p.message) ?? "";
    if (!caption && images.length === 0) continue; // Paylaşılan bağlantı, profil fotoğrafı değişikliği vb.
    const type = String(att.media_type ?? att.type ?? "");
    items.push({
      id: `facebook:${id}`,
      platform: "facebook",
      createdAt: str(p.created_time) ?? "",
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
    const type = String(m.media_type ?? "");
    const imgOf = (x: Record<string, unknown>) =>
      String(x.media_type ?? "") === "VIDEO"
        ? str(x.thumbnail_url)
        : str(x.media_url);
    const children = arr(obj(m.children).data);
    const images = uniq(
      type === "CAROUSEL_ALBUM" && children.length > 0
        ? children.map(imgOf)
        : [imgOf(m)],
    ).slice(0, MAX_PAST_IMAGES);
    items.push({
      id: `instagram:${id}`,
      platform: "instagram",
      createdAt: str(m.timestamp) ?? "",
      caption: str(m.caption) ?? "",
      permalink: str(m.permalink),
      images,
      isVideo: type === "VIDEO",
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
export function splitCaption(caption: string): {
  body: string;
  hashtags: string[];
} {
  const lines = caption.replace(/\r\n/g, "\n").split("\n");
  while (
    lines.length > 0 &&
    (lines[lines.length - 1].trim() === "" ||
      TAG_ONLY_LINE.test(lines[lines.length - 1].trim()))
  )
    lines.pop();
  const body = lines.join("\n").trim();
  const seen = new Set<string>();
  const hashtags: string[] = [];
  for (const t of caption.match(TAG) ?? []) {
    const key = t.toLocaleLowerCase("tr-TR");
    if (seen.has(key)) continue;
    seen.add(key);
    hashtags.push(t);
  }
  return { body, hashtags };
}

/** Graph API alan listeleri. */
export const FB_POST_FIELDS =
  "id,message,created_time,permalink_url,full_picture,attachments{media_type,type,media,subattachments.limit(20){media}}";
export const IG_MEDIA_FIELDS =
  "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}";

/** "2026-11-01T10:00:00+0000" → "1 Kasım 2026" */
export function pastDate(iso: string, short = false): string {
  const d = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("tr-TR", {
        day: "numeric",
        month: short ? "short" : "long",
        year: "numeric",
      });
}

/** Gönderi zamanından yerel gün: "2026-11-20T22:30:00+0000" → (Türkiye'de) "2026-11-21". */
export function pastLocalDay(iso: string): string {
  const d = new Date(iso.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** İki "AA-GG" arasındaki gün farkı (yıl dönümü; artık yıl farkı önemsiz). */
function dayOfYearDiff(a: string, b: string): number {
  const toN = (s: string) => {
    const [m, d] = s.split("-").map(Number);
    return Date.UTC(2001, m - 1, d) / 86_400_000;
  };
  const diff = Math.abs(toN(a) - toN(b));
  return Math.min(diff, 365 - diff);
}

/**
 * Geçmişte bugün: önceki yıllarda aynı gün paylaşılanlar (`exact`); yoksa ±`window` gün içindekiler (`near`).
 * Yeniden eskiye sıralı.
 */
export function onThisDay<T extends { createdAt: string }>(
  posts: T[],
  today: string,
  window = 7,
): { exact: T[]; near: T[] } {
  const md = today.slice(5, 10);
  const year = today.slice(0, 4);
  const older = posts.filter(
    (p) => pastLocalDay(p.createdAt).slice(0, 4) < year,
  );
  const exact = older.filter(
    (p) => pastLocalDay(p.createdAt).slice(5, 10) === md,
  );
  const near =
    exact.length > 0
      ? []
      : older.filter(
          (p) =>
            dayOfYearDiff(pastLocalDay(p.createdAt).slice(5, 10), md) <= window,
        );
  const byDate = (a: T, b: T) => (a.createdAt < b.createdAt ? 1 : -1);
  return { exact: exact.sort(byDate), near: near.sort(byDate) };
}

/** Gönderi zamanı (ms); çözülemezse NaN. */
export function pastTime(iso: string): number {
  return Date.parse(iso.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
}

export interface PastGroup<T> {
  key: string;
  /** Kartta gösterilen gönderi (görseli olan; ikisinde de varsa Instagram). */
  primary: T;
  /** Aynı paylaşımın her platformdaki kaydı (platform başına en fazla bir). */
  posts: T[];
  platforms: HistoryPlatform[];
  createdAt: string;
}

/**
 * Aynı paylaşımın Facebook ve Instagram kayıtlarını tek kartta birleştirir: metni aynı (hashtag, boşluk ve harf farkı
 * yok sayılır) ve en fazla `maxGapHours` arayla paylaşılmışsa. Metinsiz ya da çok kısa metinli gönderiler birleştirilmez.
 * Yeniden eskiye sıralı döner.
 */
export function groupPastPosts<
  T extends {
    id: string;
    platform: HistoryPlatform;
    createdAt: string;
    body: string;
    files: string[];
  },
>(list: T[], maxGapHours = 48): PastGroup<T>[] {
  const time = (p: T) => pastTime(p.createdAt) || 0;
  const sorted = [...list].sort((a, b) => time(b) - time(a));
  const groups: { key: string; text: string; posts: T[] }[] = [];
  for (const p of sorted) {
    const text = captionKey(p.body);
    const g =
      text.length >= 12
        ? groups.find(
            (x) =>
              x.text === text &&
              !x.posts.some((o) => o.platform === p.platform) &&
              x.posts.every(
                (o) => Math.abs(time(o) - time(p)) <= maxGapHours * 3600_000,
              ),
          )
        : undefined;
    if (g) g.posts.push(p);
    else groups.push({ key: p.id, text, posts: [p] });
  }
  return groups.map((g) => {
    const withImg = g.posts.filter((p) => p.files.length > 0);
    const pool = withImg.length > 0 ? withImg : g.posts;
    const primary = pool.find((p) => p.platform === "instagram") ?? pool[0];
    const platforms = (["facebook", "instagram"] as const).filter((pl) =>
      g.posts.some((p) => p.platform === pl),
    );
    return {
      key: g.key,
      primary,
      posts: g.posts,
      platforms,
      createdAt: g.posts[0].createdAt,
    };
  });
}

/** "1 yıl önce", "3 yıl önce" */
export function yearsAgo(iso: string, today: string): string {
  const n = Number(today.slice(0, 4)) - Number(pastLocalDay(iso).slice(0, 4));
  return n <= 0 ? "Bu yıl" : `${n} yıl önce`;
}

/** Eski paylaşım metnini yeniden yazdırma isteği (yeniden paylaşırken). */
export function buildRepostTextRequest(
  oldText: string,
  agencyName: string,
  tone?: TextTone,
  note?: string,
): TextRequest {
  return {
    system: [
      "Sen bir Türk sigorta acentesinin sosyal medya metin yazarısın. Instagram ve Facebook için Türkçe paylaşım metni yazarsın.",
      toneInstruction(tone),
      lengthInstruction(tone),
      "Görev: Acentenin daha önce paylaştığı metni, aynı konu ve mesajı koruyarak yeniden, taze bir dille yaz. Aynı cümleleri tekrar etme.",
      "Kurallar:",
      '- "en ucuz", "en uygun fiyat", "kesin ödeme", "garanti", "%100", "bedava", "risksiz" ve benzeri vaatler kesinlikle yok.',
      "- Eski metinde geçen tarih, yıl, fiyat ya da kampanya bilgisini bugüne taşıma; emin olmadığın rakam yazma. Müşteri adı ya da kişisel bilgi yok.",
      "- Emoji en fazla 2 tane. Hashtag yazma.",
      "- Yalnızca paylaşım metnini yaz; başlık, tırnak ya da açıklama ekleme.",
    ]
      .filter(Boolean)
      .join("\n"),
    user: [
      agencyName ? `Acente: ${agencyName}` : "",
      note ? `Not: ${note}` : "",
      `Eski metin:\n${oldText}`,
    ]
      .filter(Boolean)
      .join("\n"),
    maxTokens: 600,
  };
}

/**
 * Instagram yalnızca 4:5 (dikey) ile 1,91:1 (yatay) arasındaki oranları kabul eder. Görsel bu aralığın dışındaysa
 * ortadan kırpma alanı döner; içindeyse null.
 */
export function instagramCrop(
  w: number,
  h: number,
): { originX: number; originY: number; width: number; height: number } | null {
  if (!(w > 0 && h > 0)) return null;
  const r = w / h;
  if (r < 0.8) {
    const nh = Math.round(w / 0.8);
    return {
      originX: 0,
      originY: Math.round((h - nh) / 2),
      width: w,
      height: nh,
    };
  }
  if (r > 1.91) {
    const nw = Math.round(h * 1.91);
    return {
      originX: Math.round((w - nw) / 2),
      originY: 0,
      width: nw,
      height: h,
    };
  }
  return null;
}
