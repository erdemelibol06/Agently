import { parseChannels } from '@/lib/social/channels';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getSetting, setSetting } from '@/db/repositories';
import { getPost, updatePost } from '@/db/contentRepository';
import { fromLocalStamp } from '@/lib/schedule';
import { isStoryDay } from '@/lib/weeklyStories';
import { mirrorSecretText } from '@/features/social/metaService';
import { contentHash } from '@/lib/sync';
import { getTarget } from './syncService';

/**
 * Sunucudaki otomatik Instagram aktarımının ayarını güncel tutar: Facebook Sayfası bağlıysa Sayfa/Instagram
 * kimlikleri ve Sayfa anahtarı sunucuya (şifreli) gönderilir; bağlantı kaldırılınca sunucudan da silinir.
 * Yalnızca değişince gönderilir. Telefon web'e bağlı değilse bir şey yapmaz.
 */
export const AUTOMATION_SENT_KEY = 'automation_ig_sent';

export async function serverMirrorsInstagram(db: SQLiteDatabase): Promise<boolean> {
  return !!(await getSetting(db, AUTOMATION_SENT_KEY).catch(() => null));
}

export async function syncAutomation(db: SQLiteDatabase): Promise<void> {
  const t = await getTarget(db);
  if (!t) return;
  const sent = (await getSetting(db, AUTOMATION_SENT_KEY).catch(() => null)) ?? '';
  const r = await mirrorSecretText(db).catch(() => null);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (t.token) headers.Authorization = `Bearer ${t.token}`;
  if (!r || !r.ok) {
    if (!sent) return;
    const res = await fetch(`${t.base}/api/automation/instagram`, { method: 'PUT', headers, body: JSON.stringify({ enabled: false }) });
    if (res.ok) await setSetting(db, AUTOMATION_SENT_KEY, '');
    return;
  }
  const h = contentHash(r.text);
  if (h === sent) return;
  const res = await fetch(`${t.base}/api/automation/instagram`, { method: 'PUT', headers, body: JSON.stringify({ config: r.text }) });
  if (res.ok) await setSetting(db, AUTOMATION_SENT_KEY, h);
}

export interface AutomationStatus {
  enabled: boolean;
  last: { at: number; ok?: boolean; message: string; lastPublishedAt?: number | null } | null;
}

export async function automationStatus(db: SQLiteDatabase): Promise<AutomationStatus | null> {
  const t = await getTarget(db);
  if (!t) return null;
  const res = await fetch(`${t.base}/api/automation/instagram`, { headers: t.token ? { Authorization: `Bearer ${t.token}` } : {} }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json()) as AutomationStatus;
}

/** Sunucunun paylaştığı haftalık hikâyeler: içerik "paylaşıldı" olarak işaretlenir (Facebook / Instagram hikâyesi). */
export async function applyStoryResults(db: SQLiteDatabase): Promise<void> {
  const t = await getTarget(db);
  if (!t) return;
  const res = await fetch(`${t.base}/api/automation/stories`, { headers: t.token ? { Authorization: `Bearer ${t.token}` } : {} }).catch(() => null);
  if (!res?.ok) return;
  const j = (await res.json().catch(() => ({}))) as { results?: { postId: number; at: number; kind: 'fb' | 'ig' | 'igfeed'; doneAt: number; ok: boolean; mediaId?: string | null }[] };
  const byPost = new Map<number, { at: number; fb?: boolean; ig?: boolean; igfeed?: boolean; mediaId?: string | null; doneAt: number }>();
  for (const r of j.results ?? []) {
    const cur = byPost.get(r.postId) ?? { at: r.at, doneAt: r.doneAt };
    cur[r.kind] = r.ok;
    if (r.kind === 'igfeed') cur.mediaId = r.mediaId ?? null;
    cur.doneAt = Math.max(cur.doneAt, r.doneAt);
    byPost.set(r.postId, cur);
  }
  for (const [postId, r] of byPost) {
    const p = await getPost(db, postId).catch(() => null);
    if (!p || p.status === 'shared' || fromLocalStamp(p.scheduledAt).getTime() !== r.at) continue;
    const weekly = isStoryDay(p.dayId);
    if (!weekly && parseChannels(p.channels).fbFeed) continue;
    const doneIso = new Date(r.doneAt).toISOString();
    const patch: Parameters<typeof updatePost>[2] = {};
    // Haftalık hikâyelerde durum alanları hikâyeyi gösterir; diğerlerinde Instagram durumu gönderiyi.
    if (r.fb !== undefined && weekly) Object.assign(patch, r.fb ? { fbStatus: 'published', fbError: null, fbAt: doneIso } : { fbStatus: 'error', fbError: 'Facebook hikâyesi paylaşılamadı.' });
    if (r.ig !== undefined && weekly) Object.assign(patch, r.ig ? { igStatus: 'published', igError: null, igAt: doneIso } : { igStatus: 'error', igError: 'Instagram hikâyesi paylaşılamadı.' });
    if (r.igfeed !== undefined) Object.assign(patch, r.igfeed ? { igStatus: 'published', igError: null, igAt: doneIso, igMediaId: r.mediaId ?? null } : { igStatus: 'error', igError: 'Instagram gönderisi paylaşılamadı.' });
    if (r.fb || r.ig || r.igfeed) Object.assign(patch, { status: 'shared', sharedAt: p.sharedAt ?? doneIso });
    await updatePost(db, p.id, patch);
  }
}
