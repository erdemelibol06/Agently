import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { resyncReminders } from '@/features/ready/postService';
import { refreshWeeklySummary } from './weeklySummary';
import { publishDueReposts } from '@/features/social/historyService';
import { dedupeReportText, repairDuplicateImages } from '@/features/media/repairDuplicates';
import { reduceStoredHashtags } from '@/features/content/hashtagMigration';
import { catchUpFacebookStories, enableStoriesOnce } from '@/features/social/metaService';
import { getReminderEnabled } from '@/features/sources/sourceService';
import { Notifications, setMonthlySourceReminder } from '@/lib/notifications';

/** Bildirime dokununca ilgili ekranı açar; aylık kaynak hatırlatmasını kurar. Yalnızca kurulum bittikten sonra çalışır. */
export function NotificationBridge() {
  const router = useRouter();
  const db = useSQLiteContext();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    // Bir kez: karusellerde aynı görselin iki kez bulunduğu kayıtlar düzeltilir (paylaşımdan önce).
    repairDuplicateImages(db)
      .then((r) => {
        const text = r ? dedupeReportText(r) : null;
        if (text) Alert.alert('Tekrar eden görseller', text);
      })
      .catch(() => null)
      // Bir kez: bekleyen içeriklerdeki 10–15 hashtag 5'e iner (Instagram sınırı).
      .then(() => reduceStoredHashtags(db))
      .catch(() => 0)
      // Bir kez: Instagram ve Facebook hikâyesi açılır (her paylaşım hikâyede de).
      .then(() => enableStoriesOnce(db))
      .catch(() => {})
      .then(() => getReminderEnabled(db))
      .then((on) => setMonthlySourceReminder(on))
      .then(() => resyncReminders(db))
      .then(() => refreshWeeklySummary(db))
      .catch(() => {})
      .then(() => publishDueReposts(db))
      .catch(() => {})
      .then(() => catchUpFacebookStories(db))
      .catch(() => {});
    // Saati gelen yeniden paylaşımlar (Instagram, LinkedIn) uygulama öne gelince de gönderilir.
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        publishDueReposts(db).catch(() => {});
        catchUpFacebookStories(db).catch(() => {});
      }
    });
    return () => sub.remove();
  }, [db]);

  useEffect(() => {
    if (!response) return;
    const id = response.notification.request.identifier + response.notification.date;
    if (handled.current === id) return;
    handled.current = id;
    const url = response.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as Href);
  }, [response, router]);

  return null;
}
