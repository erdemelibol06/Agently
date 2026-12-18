import type { SQLiteDatabase } from 'expo-sqlite';
import { isStoryDay } from '@/lib/weeklyStories';
import { getPost, getPosts, updatePost } from '@/db/contentRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { getCaptionContact } from '@/features/content/captionContact';
import { getLinkedInConnection, linkedInToken } from '@/features/social/accountsService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { captionOf } from '@/lib/caption';
import { fromLocalStamp } from '@/lib/schedule';
import { linkedinCommentary } from '@/lib/social/linkedin';
import { LI_WINDOW_MS, liJobRef, type LiJob } from '@/lib/social/linkedinQueue';
import { contentHash } from '@/lib/sync';
import { getTarget } from './syncService';

/**
 * Sunucudan LinkedIn paylaşımı: planlı içerikler (son metin, görseller, saat) sunucuya bildirilir; sunucu saati gelince
 * yayınlar (uygulama kapalıyken de). Sonuçlar uygulamaya geri işlenir. Yalnızca değişince gönderilir.
 */
export const LI_SENT_KEY = 'automation_li_sent';
const HORIZON_MS = 120 * 24 * 3600_000;

export async function serverPostsLinkedIn(db: SQLiteDatabase): Promise<boolean> {
  return !!(await getSetting(db, LI_SENT_KEY).catch(() => null));
}

async function call(db: SQLiteDatabase, path: string, init: RequestInit = {}): Promise<Response | null> {
  const t = await getTarget(db);
  if (!t) return null;
  const headers = new Headers(init.headers);
  if (t.token) headers.set('Authorization', `Bearer ${t.token}`);
  return fetch(`${t.base}${path}`, { ...init, headers }).catch(() => null);
}

/** Sunucunun yaptığı paylaşımları içeriklere işler. */
async function applyResults(db: SQLiteDatabase): Promise<void> {
  const res = await call(db, '/api/automation/linkedin');
  if (!res?.ok) return;
  const j = (await res.json()) as { results?: { postId: number; at: number; doneAt: number; by: string; url: string | null; error: string | null; pending?: boolean }[] };
  for (const r of j.results ?? []) {
    if (r.by !== 'server' || r.pending) continue;
    const p = await getPost(db, r.postId).catch(() => null);
    if (!p || p.liStatus === 'published' || fromLocalStamp(p.scheduledAt).getTime() !== r.at) continue;
    if (r.error) {
      if (p.liStatus !== 'error') await updatePost(db, p.id, { liStatus: 'error', liError: r.error });
    } else {
      const doneIso = new Date(r.doneAt).toISOString();
      await updatePost(db, p.id, { liStatus: 'published', liError: null, liUrl: r.url, liAt: doneIso, status: 'shared', sharedAt: p.sharedAt ?? doneIso });
    }
  }
}

export async function syncLinkedInQueue(db: SQLiteDatabase): Promise<void> {
  if (!(await getTarget(db))) return;
  await applyResults(db).catch(() => {});
  const sent = (await getSetting(db, LI_SENT_KEY).catch(() => null)) ?? '';
  const conn = await getLinkedInConnection(db);
  const token = await linkedInToken().catch(() => null);
  if (!conn?.sub || conn.auto === false || !token) {
    if (!sent) return;
    const res = await call(db, '/api/automation/linkedin', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: false }) });
    if (res?.ok) await setSetting(db, LI_SENT_KEY, '');
    return;
  }
  const now = Date.now();
  const contact = await getCaptionContact(db);
  const jobs: LiJob[] = [];
  for (const p of await getPosts(db)) {
    if (p.kind === 'video' || isStoryDay(p.dayId) || p.liStatus != null || p.status === 'shared') continue;
    const at = fromLocalStamp(p.scheduledAt).getTime();
    if (!Number.isFinite(at) || at < now - LI_WINDOW_MS || at > now + HORIZON_MS) continue;
    const caption = captionOf(p, contact);
    if (findBannedPhrases(caption).length > 0) continue;
    const files = [...new Set(p.slides.length > 1 ? p.slides : [p.fileName])].filter(Boolean).slice(0, 20);
    if (files.length === 0) continue;
    jobs.push({ postId: p.id, at, commentary: linkedinCommentary(caption), alt: p.name.slice(0, 120), files });
  }
  const body = JSON.stringify({ token, sub: conn.sub, jobs });
  const h = contentHash(body);
  if (h === sent) return;
  const res = await call(db, '/api/automation/linkedin', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body });
  if (res?.ok) await setSetting(db, LI_SENT_KEY, h);
}

/**
 * Uygulama LinkedIn'de kendisi yayınlamadan önce: sunucu bu içeriği yaptıysa ya da yapıyorsa uygulama yayınlamaz.
 * 'mine' → uygulama yayınlasın; 'server' → sunucu yaptı/yapıyor (sonuç geri işlenir).
 */
export async function claimLinkedIn(db: SQLiteDatabase, p: { id: number; scheduledAt: string }): Promise<'mine' | 'server'> {
  if (!(await serverPostsLinkedIn(db))) return 'mine';
  const ref = liJobRef({ postId: p.id, at: fromLocalStamp(p.scheduledAt).getTime() });
  const [postId, at] = ref.split('|');
  const res = await call(db, `/api/automation/linkedin/claim/${postId}/${at}`, { method: 'POST' });
  if (!res?.ok) return 'mine';
  const j = (await res.json().catch(() => ({ ok: true }))) as { ok?: boolean };
  if (j.ok) return 'mine';
  await applyResults(db).catch(() => {});
  return 'server';
}
