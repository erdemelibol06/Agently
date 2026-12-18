/**
 * Hikâyeler (sunucu): Facebook'un planlama ile kendisi yayınladığı gönderilerin 9:16 hikâye görseli, uygulama kapalıyken
 * de Facebook ve Instagram hikâyesinde paylaşılır. Facebook hikâyeyi planlamaya izin vermediği için bu iş, gönderi
 * yayınlandıktan sonra (en geç 6 saat içinde) yapılır. Yalnızca eşitleme verisinde "Facebook'ta planlı" görünen
 * içerikler ele alınır; uygulamanın kendisinin hemen paylaştıkları (hikâyesini de kendisi paylaşır) ele alınmaz.
 */
import { trTime } from './reminders';
import { isStoryDay, parseStoryPrefs, STORY_PREFS_KEY } from '../../src/lib/weeklyStories';
import type { FbPagePost } from '../../src/lib/social/igMirror';

export const STORY_WINDOW_MS = 6 * 3600_000;

export interface StoryCandidate {
  postId: number;
  fbPostId: string;
  storyFile: string;
  atMs: number;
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
    out.push({ postId, fbPostId, storyFile, atMs });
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

/** Yalnızca hikâye olarak paylaşılan içerik (haftalık "Mutlu haftalar" / "Hayırlı cumalar"). */
export interface StoryOnlyCandidate {
  postId: number;
  storyFile: string;
  atMs: number;
}

/** Eşitleme verisindeki haftalık hikâye ayarı (Facebook / Instagram). */
export function storyOnlyTargets(snap: unknown): { fb: boolean; ig: boolean } {
  const rows = (snap as { tables?: { app_settings?: Record<string, unknown>[] } })?.tables?.app_settings;
  const row = Array.isArray(rows) ? rows.find((r) => r.key === STORY_PREFS_KEY) : undefined;
  const p = parseStoryPrefs(typeof row?.value === 'string' ? row.value : null);
  return { fb: p.fb, ig: p.ig };
}

/** Saati son 6 saatte gelmiş, onaylı (paylaşılmamış), hikâye görseli olan haftalık hikâyeler. */
export function storyOnlyCandidates(snap: unknown, nowMs: number): StoryOnlyCandidate[] {
  const rows = (snap as { tables?: { posts?: Record<string, unknown>[] } })?.tables?.posts;
  if (!Array.isArray(rows)) return [];
  const out: StoryOnlyCandidate[] = [];
  for (const r of rows) {
    const postId = Number(r.id);
    const storyFile = typeof r.story_file === 'string' ? r.story_file : '';
    const atMs = trTime(String(r.scheduled_at ?? ''));
    if (!Number.isInteger(postId) || !isStoryDay(String(r.day_id ?? '')) || r.status !== 'ready' || r.kind === 'video') continue;
    if (!/^[a-z0-9._-]+\.(jpe?g|png|webp)$/i.test(storyFile)) continue;
    if (!Number.isFinite(atMs) || atMs > nowMs || nowMs - atMs > STORY_WINDOW_MS) continue;
    out.push({ postId, storyFile, atMs });
  }
  return out;
}
