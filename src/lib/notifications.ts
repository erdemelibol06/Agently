import * as Notifications from 'expo-notifications';

/**
 * Yerel bildirimler (sunucu yok): paylaşım zamanı ve her ayın 1'i 12.00'de "Kaynakları güncelle".
 * Bildirime dokununca `data.url` adresi açılır (kök düzende dinlenir).
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function ensureNotificationPermission(): Promise<boolean> {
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
    trigger: { type: Notifications.SchedulableTriggerInputTypes.MONTHLY, day: 1, hour: 12, minute: 0 },
  });
  return true;
}

const postId = (id: number) => `paylasim-${id}`;

/** Paylaşım zamanı bildirimi. Zaman geçmişse kurulmaz. Bildirim kimliğini döndürür. */
export async function schedulePostReminder(post: { id: number; name: string; at: Date }): Promise<string | null> {
  await cancelPostReminder(post.id);
  if (post.at.getTime() <= Date.now() + 5_000) return null;
  if (!(await ensureNotificationPermission())) return null;
  return Notifications.scheduleNotificationAsync({
    identifier: postId(post.id),
    content: {
      title: 'Paylaşım zamanı',
      body: `${post.name} içeriği hazır. Dokunun, görsel ve metin açılsın.`,
      data: { url: `/hazir/${post.id}` },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: post.at },
  });
}

export async function cancelPostReminder(id: number): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(postId(id)).catch(() => {});
}

export { Notifications };
