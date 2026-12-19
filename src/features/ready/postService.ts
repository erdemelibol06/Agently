import { parseChannels } from '@/lib/social/channels';
import { linkedinOneTap } from '@/features/social/linkedinService';
import { isStoryDay } from '@/lib/weeklyStories';
import { serverMirrorsInstagram } from '@/features/sync/automationService';
import type { OneTap } from '@/lib/social/reminder';
import type { SQLiteDatabase } from 'expo-sqlite';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { deletePost, getPost, getPosts, updatePost, type Post } from '@/db/contentRepository';
import { setPoolDayStatus } from '@/db/poolRepository';
import { captionOf } from '@/lib/caption';
import { getCaptionContact } from '@/features/content/captionContact';
import { cancelPostReminder, scheduleAgendaReminder, schedulePostReminder } from '@/lib/notifications';
import { deleteMedia, mediaUri } from '@/lib/media';
import { fromLocalStamp, toLocalStamp } from '@/lib/schedule';
import { cancelFacebook, getMetaConfig, syncFacebook } from '@/features/social/metaService';

export { captionOf };

/** Paylaşım metnini (iletişim satırlarıyla) panoya kopyalar. */
export async function copyCaption(db: SQLiteDatabase, p: Post): Promise<void> {
  await Clipboard.setStringAsync(captionOf(p, await getCaptionContact(db)));
}

/**
 * Paylaş: metin panoya kopyalanır, ardından görselle iPhone paylaşım menüsü açılır
 * (Instagram dışarıdan açıklama kabul etmediği için metin yapıştırılır).
 */
export async function sharePost(db: SQLiteDatabase, p: Post, format: 'post' | 'story' = 'post'): Promise<'shared' | 'unavailable'> {
  await copyCaption(db, p);
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  if (p.kind === 'video') {
    await Sharing.shareAsync(mediaUri(p.fileName), { mimeType: 'video/mp4', UTI: 'public.movie', dialogTitle: p.name });
    return 'shared';
  }
  const file = format === 'story' && p.storyFile ? p.storyFile : p.fileName;
  await Sharing.shareAsync(mediaUri(file), { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: p.name });
  return 'shared';
}

export async function scheduleReminder(db: SQLiteDatabase, p: Post): Promise<void> {
  if (p.status !== 'ready') {
    await cancelPostReminder(p.id);
    return;
  }
  const at = fromLocalStamp(p.scheduledAt);
  const meta = await getMetaConfig(db).catch(() => null);
  const oneTap: OneTap[] = [];
  const ch = parseChannels(p.channels);
  // Facebook gönderisi kapalıysa varsa planlı gönderi kaldırılsın (arka planda).
  if (!ch.fbFeed && meta?.autoFacebook && p.fbStatus === 'scheduled') void syncFacebook(db, p.id);
  // Haftalık hikâye ya da Facebook gönderisi kapalı içerik: sunucu bağlıysa saatinde kendisi paylaşır.
  const storyOnly = isStoryDay(p.dayId);
  const feedless = storyOnly || !ch.fbFeed;
  if (feedless && p.kind !== 'video' && (await serverMirrorsInstagram(db).catch(() => false))) {
    await cancelPostReminder(p.id);
    await updatePost(db, p.id, { notificationId: null });
    return;
  }
  if (!storyOnly && ch.igFeed && !!meta?.igId && meta.autoInstagram && p.kind !== 'video' && p.igStatus !== 'published') oneTap.push('ig');
  if (!storyOnly && p.liStatus !== 'published' && (await linkedinOneTap(db, p).catch(() => false))) oneTap.push('li');
  const facebookAuto = !storyOnly && ch.fbFeed && !!meta?.autoFacebook;
  const id = await schedulePostReminder({ id: p.id, name: p.name, at, oneTap, facebookAuto });
  if (!storyOnly && !p.agendaTags.trim()) await scheduleAgendaReminder({ id: p.id, name: p.name, at }).catch(() => {});
  await updatePost(db, p.id, { notificationId: id });
  // Facebook Sayfası bağlıysa gönderi Facebook'ta planlanır (arka planda; değişmediyse bir şey yapmaz).
  if (facebookAuto) void syncFacebook(db, p.id);
}

/** Uygulama açılışında: bekleyen tüm paylaşımların bildirimleri yeniden kurulur (kimlik sabit, tekrar olmaz). */
export async function resyncReminders(db: SQLiteDatabase): Promise<void> {
  const now = Date.now();
  for (const p of await getPosts(db)) {
    if (p.status === 'ready' && fromLocalStamp(p.scheduledAt).getTime() > now) await scheduleReminder(db, p);
  }
}

/** Metin değişince planlı Facebook gönderisi de güncellenir. */
export async function saveText(db: SQLiteDatabase, id: number, body: string, hashtags: string): Promise<void> {
  await updatePost(db, id, { body, hashtags });
  const p = await getPost(db, id);
  if (p) await scheduleReminder(db, p);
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
  await cancelFacebook(p).catch(() => {});
  deleteMedia(p.fileName);
  deleteMedia(p.storyFile);
  deleteMedia(p.thumbFile);
  deleteMedia(p.slides);
  // Reklamlar takvim gününe bağlı değildir; Havuz'a geri açılacak gün yoktur.
  if (!p.dayId.startsWith('reklam:') && !p.dayId.startsWith('gecmis:')) await setPoolDayStatus(db, { dayId: p.dayId, occStart: p.occStart, occEnd: p.occEnd, status: 'pending' });
}

/** Gündem etiketlerini kaydeder; eklendiyse "bir gün önce" hatırlatması kaldırılır. */
export async function saveAgendaTags(db: SQLiteDatabase, id: number, tags: string): Promise<void> {
  await updatePost(db, id, { agendaTags: tags });
  const p = await getPost(db, id);
  if (p) await scheduleReminder(db, p);
}
