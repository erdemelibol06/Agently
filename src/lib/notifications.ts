import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { reminderContent, type OneTap } from './social/reminder';

/**
 * Yerel bildirimler (sunucu yok): paylaşım zamanı ve her ayın 1'i 12.00'de "Kaynakları güncelle".
 * Bildirime dokununca `data.url` adresi açılır (kök düzende dinlenir).
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Android bildirim kanalı (Android 8+ kanal ister; Android 13+ kanal yoksa izin penceresi çıkmaz). Gündem push bildirimleri de bu kanala ("default") gelir. */
export const CHANNEL_ID = 'default';
let channelReady = false;
async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android' || channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Paylaşım ve gündem bildirimleri',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
  }).catch(() => {});
  channelReady = true;
}

export async function ensureNotificationPermission(): Promise<boolean> {
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const req = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } });
  return req.granted;
}

const MONTHLY_ID = 'kaynak-aylik';

export async function setMonthlySourceReminder(enabled: boolean): Promise<boolean> {
  await Notifications.cancelScheduledNotificationAsync(MONTHLY_ID).catch(() => {});
  if (!enabled) return true;
  if (!(await ensureNotificationPermission())) return false;
  await Notifications.scheduleNotificationAsync({
    identifier: MONTHLY_ID,
    content: {
      title: 'Kaynakları güncelle',
      body: 'TSB ve SEDDK kaynaklarında yeni bir şey var mı? Uygulamayı açıp tek dokunuşla tarayın.',
      data: { url: '/ayarlar/kaynaklar' },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.MONTHLY, channelId: CHANNEL_ID, day: 1, hour: 12, minute: 0 },
  });
  return true;
}

const postId = (id: number) => `paylasim-${id}`;

/** Paylaşım zamanı bildirimi. Zaman geçmişse kurulmaz. Bildirim kimliğini döndürür. */
export async function schedulePostReminder(post: { id: number; name: string; at: Date; oneTap: OneTap[]; facebookAuto?: boolean }): Promise<string | null> {
  await cancelPostReminder(post.id);
  if (post.at.getTime() <= Date.now() + 5_000) return null;
  if (!(await ensureNotificationPermission())) return null;
  const c = reminderContent(post);
  return Notifications.scheduleNotificationAsync({
    identifier: postId(post.id),
    content: { title: c.title, body: c.body, data: { url: c.url } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, channelId: CHANNEL_ID, date: post.at },
  });
}

export async function cancelPostReminder(id: number): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(postId(id)).catch(() => {});
  await Notifications.cancelScheduledNotificationAsync(agendaId(id)).catch(() => {});
}

const agendaId = (id: number) => `gundem-${id}`;

/** Paylaşımdan bir gün önce: gündem etiketlerini ekleme hatırlatması (plan: "bir gün önce eklenir ve onaya düşer"). */
export async function scheduleAgendaReminder(post: { id: number; name: string; at: Date }): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(agendaId(post.id)).catch(() => {});
  const at = new Date(post.at.getTime() - 24 * 3600_000);
  if (at.getTime() <= Date.now() + 60_000) return;
  if (!(await ensureNotificationPermission())) return;
  await Notifications.scheduleNotificationAsync({
    identifier: agendaId(post.id),
    content: {
      title: 'Yarın paylaşım var',
      body: `${post.name}: gündem etiketlerini ekleyip onaylayın.`,
      data: { url: `/hazir/${post.id}` },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, channelId: CHANNEL_ID, date: at },
  });
}



const WEEKLY_ID = 'haftalik-ozet';

/** Haftalık özet: tek bir bildirim, uygulama her açıldığında ve içerik onaylandığında yeniden kurulur. */
export async function scheduleWeeklySummary(s: { at: Date; title: string; body: string; url: string } | null): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(WEEKLY_ID).catch(() => {});
  if (!s || s.at.getTime() <= Date.now() + 60_000) return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await Notifications.scheduleNotificationAsync({
    identifier: WEEKLY_ID,
    content: { title: s.title, body: s.body, data: { url: s.url } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, channelId: CHANNEL_ID, date: s.at },
  });
}
export { Notifications };

/** Sigorta Sözlüğü serisi bitti; yeni turdan önce atlanan terimlere bakılması için hemen bildirim. */
export async function notifyGlossaryReview(count: number): Promise<void> {
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (!perm?.granted) return;
  await Notifications.scheduleNotificationAsync({
    identifier: 'sozluk-tur',
    content: {
      title: 'Sigorta Sözlüğü serisi bitti',
      body: `Yeni tur başlamadan önce ${count} terime bakın: paylaşılmamış ya da çıkarılmış. İsterseniz yeni turun başına ekleyin.`,
      data: { url: '/sozluk' },
    },
    trigger: null,
  }).catch(() => {});
}
