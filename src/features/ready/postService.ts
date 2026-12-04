import type { SQLiteDatabase } from 'expo-sqlite';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { deletePost, getPost, getPosts, updatePost, type Post } from '@/db/contentRepository';
import { setPoolDayStatus } from '@/db/poolRepository';
import { cancelPostReminder, schedulePostReminder } from '@/lib/notifications';
import { deleteMedia, mediaUri } from '@/lib/media';
import { fromLocalStamp, toLocalStamp } from '@/lib/schedule';

/** Instagram'a yapıştırılacak metin: açıklama + boş satır + hashtagler. */
export function captionOf(p: Pick<Post, 'body' | 'hashtags'>): string {
  return [p.body.trim(), p.hashtags.trim()].filter(Boolean).join('\n\n');
}

export async function copyCaption(p: Post): Promise<void> {
  await Clipboard.setStringAsync(captionOf(p));
}

/**
 * Paylaş: metin panoya kopyalanır, ardından görselle iPhone paylaşım menüsü açılır
 * (Instagram dışarıdan açıklama kabul etmediği için metin yapıştırılır).
 */
export async function sharePost(p: Post): Promise<'shared' | 'unavailable'> {
  await copyCaption(p);
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(mediaUri(p.fileName), { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: p.name });
  return 'shared';
}

export async function scheduleReminder(db: SQLiteDatabase, p: Post): Promise<void> {
  if (p.status !== 'ready') {
    await cancelPostReminder(p.id);
    return;
  }
  const id = await schedulePostReminder({ id: p.id, name: p.name, at: fromLocalStamp(p.scheduledAt) });
  await updatePost(db, p.id, { notificationId: id });
}

/** Uygulama açılışında: bekleyen tüm paylaşımların bildirimleri yeniden kurulur (kimlik sabit, tekrar olmaz). */
export async function resyncReminders(db: SQLiteDatabase): Promise<void> {
  const now = Date.now();
  for (const p of await getPosts(db)) {
    if (p.status === 'ready' && fromLocalStamp(p.scheduledAt).getTime() > now) await scheduleReminder(db, p);
  }
}

export async function reschedule(db: SQLiteDatabase, id: number, at: Date): Promise<void> {
  await updatePost(db, id, { scheduledAt: toLocalStamp(at) });
  const p = await getPost(db, id);
  if (p) await scheduleReminder(db, p);
}

export async function markShared(db: SQLiteDatabase, id: number, shared: boolean): Promise<void> {
  await updatePost(db, id, shared ? { status: 'shared', sharedAt: new Date().toISOString() } : { status: 'ready', sharedAt: null });
  const p = await getPost(db, id);
  if (p) await scheduleReminder(db, p);
}

/** Paylaşımı siler; gün 30 günlük pencerede ise görselleri yeniden üretilebilsin diye Havuz'a geri açılır. */
export async function removePost(db: SQLiteDatabase, id: number): Promise<void> {
  const p = await deletePost(db, id);
  if (!p) return;
  await cancelPostReminder(id);
  deleteMedia(p.fileName);
  await setPoolDayStatus(db, { dayId: p.dayId, occStart: p.occStart, occEnd: p.occEnd, status: 'pending' });
}
