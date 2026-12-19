/**
 * Hikâyeler (sunucu): Facebook'un planlama ile kendisi yayınladığı gönderilerin 9:16 hikâye görseli, uygulama kapalıyken
 * de Facebook ve Instagram hikâyesinde paylaşılır. Facebook hikâyeyi planlamaya izin vermediği için bu iş, gönderi
 * yayınlandıktan sonra (en geç 6 saat içinde) yapılır. Yalnızca eşitleme verisinde "Facebook'ta planlı" görünen
 * içerikler ele alınır; uygulamanın kendisinin hemen paylaştıkları (hikâyesini de kendisi paylaşır) ele alınmaz.
 */
import { trTime } from './reminders';
import { isStoryDay, parseStoryPrefs, STORY_PREFS_KEY } from '../../src/lib/weeklyStories';
import type { FbPagePost } from '../../src/lib/social/igMirror';
import { parseChannels, type Channels } from '../../src/lib/social/channels';
import { captionOf, type CaptionContact } from '../../src/lib/caption';
import { findBannedPhrases } from '../../src/lib/ai/prompts';

type Row = Record<string, unknown>;
const postsOf = (snap: unknown): Row[] | null => {
  const rows = (snap as { tables?: { posts?: Row[] } })?.tables?.posts;
  return Array.isArray(rows) ? rows : null;
};
/** İçeriğin paylaşım kanalları (Facebook/Instagram gönderi + hikâye). */
export const channelsOf = (r: Row): Channels => parseChannels(typeof r.channels === 'string' ? r.channels : null);

export const STORY_WINDOW_MS = 6 * 3600_000;

export interface StoryCandidate {
  postId: number;
  fbPostId: string;
  storyFile: string;
  atMs: number;
  /** Bu içerik için Facebook / Instagram hikâyesi istendi mi; Instagram gönderisi açık mı. */
  fbStory: boolean;
  igStory: boolean;
  igFeed: boolean;
}

/** Eşitleme verisinden: saati son 6 saatte gelmiş, Facebook'ta planlı, hikâye görseli olan görselli içerikler. */
export function storyCandidates(snap: unknown, nowMs: number): StoryCandidate[] {
  const rows = (snap as { tables?: { posts?: Record<string, unknown>[] } })?.tables?.posts;
  if (!Array.isArray(rows)) return [];
  const out: StoryCandidate[] = [];
  for (const r of rows) {
    const postId = Number(r.id);
    const fbPostId = typeof r.fb_post_id === 'string' ? r.fb_post_id : '';
    const storyFile = typeof r.story_file === 'string' ? r.story_file : '';
    const atMs = trTime(String(r.scheduled_at ?? ''));
    if (!Number.isInteger(postId) || !fbPostId || !storyFile || r.kind === 'video') continue;
    if (r.fb_status !== 'scheduled' && r.fb_status !== 'published') continue;
    if (!/^[a-z0-9._-]+\.(jpe?g|png|webp)$/i.test(storyFile)) continue;
    if (!Number.isFinite(atMs) || atMs > nowMs || nowMs - atMs > STORY_WINDOW_MS) continue;
    const ch = channelsOf(r);
    if (!ch.fbStory && !ch.igStory) continue;
    out.push({ postId, fbPostId, storyFile, atMs, fbStory: ch.fbStory, igStory: ch.igStory, igFeed: ch.igFeed });
  }
  return out;
}

/** Facebook'ta yayınlanmış gönderiler arasında bu içerik (gönderi ya da fotoğraf kimliğiyle). */
export function findPublished(posts: FbPagePost[], fbPostId: string): FbPagePost | null {
  for (const p of posts) {
    if (p.id === fbPostId || p.id.endsWith('_' + fbPostId) || fbPostId.endsWith('_' + p.id)) return p;
    for (const a of p.attachments?.data ?? []) {
      if (a.target?.id === fbPostId) return p;
      for (const s of a.subattachments?.data ?? []) if (s.target?.id === fbPostId) return p;
    }
  }
  return null;
}

/**
 * Facebook gönderisi olmayan içerik: haftalık hikâyeler ("Mutlu haftalar" / "Hayırlı cumalar") ve kullanıcının Facebook
 * gönderisini kapattığı içerikler. Bunları sunucu, planlanan saatte doğrudan paylaşır (Facebook takvimi yok).
 */
export interface StoryOnlyCandidate {
  postId: number;
  storyFile: string;
  atMs: number;
  /** Paylaşılacaklar. Haftalık hikâyelerde hikâye ayarından, diğerlerinde içeriğin kutucuklarından. */
  fbStory: boolean;
  igStory: boolean;
  igFeed: boolean;
  /** Instagram gönderisi için görseller (kapak dâhil, sırayla) ve metin. */
  files: string[];
  caption: string;
}

/** Eşitleme verisindeki haftalık hikâye ayarı (Facebook / Instagram). */
export function storyOnlyTargets(snap: unknown): { fb: boolean; ig: boolean } {
  const rows = (snap as { tables?: { app_settings?: Row[] } })?.tables?.app_settings;
  const row = Array.isArray(rows) ? rows.find((r) => r.key === STORY_PREFS_KEY) : undefined;
  const p = parseStoryPrefs(typeof row?.value === 'string' ? row.value : null);
  return { fb: p.fb, ig: p.ig };
}

/** Metinlerin altındaki iletişim satırı (uygulamadaki gibi: ayar kapalı değilse profildeki telefon ve site). */
export function captionContactOf(snap: unknown): CaptionContact | null {
  const t = (snap as { tables?: { app_settings?: Row[]; profile?: Row[] } })?.tables;
  const off = Array.isArray(t?.app_settings) && t!.app_settings!.some((r) => r.key === 'caption_contact' && r.value === '0');
  const prof = Array.isArray(t?.profile) ? t!.profile!.find((r) => Number(r.id) === 1) : undefined;
  if (off || !prof) return null;
  const phone = String(prof.phone ?? '');
  const website = String(prof.website ?? '');
  return phone.trim() || website.trim() ? { phone, website } : null;
}

const FILE_RE = /^[a-z0-9._-]+\.(jpe?g|png|webp)$/i;

/** Saati son 6 saatte gelmiş, onaylı (paylaşılmamış), Facebook gönderisi olmayan görselli içerikler. */
export function storyOnlyCandidates(snap: unknown, nowMs: number): StoryOnlyCandidate[] {
  const rows = postsOf(snap);
  if (!rows) return [];
  const weekly = storyOnlyTargets(snap);
  const contact = captionContactOf(snap);
  const out: StoryOnlyCandidate[] = [];
  for (const r of rows) {
    const postId = Number(r.id);
    const storyFile = typeof r.story_file === 'string' ? r.story_file : '';
    const atMs = trTime(String(r.scheduled_at ?? ''));
    if (!Number.isInteger(postId) || r.status !== 'ready' || r.kind === 'video') continue;
    const weeklyDay = isStoryDay(String(r.day_id ?? ''));
    const ch = channelsOf(r);
    if (!weeklyDay && ch.fbFeed) continue;
    if (!Number.isFinite(atMs) || atMs > nowMs || nowMs - atMs > STORY_WINDOW_MS) continue;
    let slides: string[] = [];
    try {
      const v = typeof r.slides === 'string' ? JSON.parse(r.slides) : null;
      if (Array.isArray(v)) slides = v.filter((x): x is string => typeof x === 'string');
    } catch {
      slides = [];
    }
    const files = (slides.length > 1 ? slides : [String(r.file_name ?? '')]).filter((f) => FILE_RE.test(f)).slice(0, 10);
    const hasStory = FILE_RE.test(storyFile);
    const fbStory = hasStory && (weeklyDay ? weekly.fb : ch.fbStory);
    const igStory = hasStory && (weeklyDay ? weekly.ig : ch.igStory);
    let caption = '';
    let igFeed = !weeklyDay && ch.igFeed && files.length > 0;
    if (igFeed) {
      caption = captionOf({ body: String(r.body ?? ''), hashtags: String(r.hashtags ?? ''), agendaTags: String(r.agenda_tags ?? '') }, contact);
      if (findBannedPhrases(caption).length > 0) igFeed = false;
    }
    if (!fbStory && !igStory && !igFeed) continue;
    out.push({ postId, storyFile, atMs, fbStory, igStory, igFeed, files, caption });
  }
  return out;
}

/** Instagram aktarımında atlanacak Facebook gönderileri: içeriğin Instagram gönderisi kutucuğu kapalı. */
export function igFeedOffFbIds(snap: unknown): string[] {
  const rows = postsOf(snap);
  if (!rows) return [];
  return rows.filter((r) => typeof r.fb_post_id === 'string' && r.fb_post_id && !channelsOf(r).igFeed).map((r) => String(r.fb_post_id));
}
