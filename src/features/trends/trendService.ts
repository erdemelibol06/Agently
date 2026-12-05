import type { SQLiteDatabase } from 'expo-sqlite';
import Constants from 'expo-constants';
import { addCustomDay } from '@/db/calendarRepository';
import { CUSTOM_PREFIX } from '@/features/calendar/definitions';
import { todayIso } from '@/lib/calendar/engine';
import { ensureNotificationPermission, Notifications } from '@/lib/notifications';
import { classifyTrend, parseTrendsRss, trendNote, TRENDS_URL, type Trend, type TrendTone } from '@/lib/trends';

export type TrendStatus = 'new' | 'dismissed' | 'used';
export interface StoredTrend extends Trend {
  status: TrendStatus;
  firstSeen: string;
  lastSeen: string;
}

interface Row {
  id: string;
  title: string;
  traffic: number;
  news_title: string;
  news_source: string;
  status: TrendStatus;
  first_seen: string;
  last_seen: string;
}

const toTrend = (r: Row): StoredTrend => ({
  id: r.id,
  title: r.title,
  traffic: r.traffic,
  newsTitle: r.news_title,
  newsSource: r.news_source,
  status: r.status,
  firstSeen: r.first_seen,
  lastSeen: r.last_seen,
  ...classifyTrend(r.title, r.news_title),
});

/** Google gündem listesini indirip kaydeder; kullanıcının gizlediği/kullandığı konular korunur. */
export async function refreshTrends(db: SQLiteDatabase): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(TRENDS_URL);
    if (!res.ok) return { ok: false, message: `Gündem alınamadı (HTTP ${res.status}).` };
    const list = parseTrendsRss(await res.text());
    const now = new Date().toISOString();
    for (const t of list) {
      await db.runAsync(
        `INSERT INTO trends (id, title, traffic, news_title, news_source, status, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, 'new', ?, ?)
         ON CONFLICT(id) DO UPDATE SET traffic = MAX(traffic, excluded.traffic), news_title = excluded.news_title, news_source = excluded.news_source, last_seen = excluded.last_seen`,
        t.id,
        t.title,
        t.traffic,
        t.newsTitle,
        t.newsSource,
        now,
        now,
      );
    }
    // Üç günden eski konular silinir.
    await db.runAsync("DELETE FROM trends WHERE last_seen < ?", new Date(Date.now() - 3 * 24 * 3600_000).toISOString());
    return { ok: true };
  } catch {
    return { ok: false, message: 'Gündeme ulaşılamadı. İnternet bağlantınızı kontrol edin.' };
  }
}

export async function getTrends(db: SQLiteDatabase): Promise<StoredTrend[]> {
  const rows = await db.getAllAsync<Row>('SELECT * FROM trends ORDER BY last_seen DESC, traffic DESC');
  // Son yenilemede görülenler önce, kendi içinde en çok aranan önce.
  const latest = rows[0]?.last_seen;
  const list = rows.map(toTrend);
  return [...list.filter((t) => t.lastSeen === latest).sort((a, b) => b.traffic - a.traffic), ...list.filter((t) => t.lastSeen !== latest)];
}

export async function setTrendStatus(db: SQLiteDatabase, id: string, status: TrendStatus): Promise<void> {
  await db.runAsync('UPDATE trends SET status = ? WHERE id = ?', status, id);
}

/**
 * Gündem konusundan bugünlük bir özel gün oluşturur; görseller ve metin normal akışla (Havuz) hazırlanır.
 * Döndürülen anahtar Havuz'da o günü açmak ve üretimi öne almak için kullanılır.
 */
export async function prepareFromTrend(db: SQLiteDatabase, t: Trend, headline: string, tone: TrendTone): Promise<{ dayId: string; start: string }> {
  const date = todayIso();
  const id = await addCustomDay(db, { name: headline.trim() || t.title, date, yearly: false, note: trendNote(t, tone) });
  await setTrendStatus(db, t.id, 'used');
  return { dayId: `${CUSTOM_PREFIX}${id}`, start: date };
}

export type PushTokenResult = { ok: true; token: string } | { ok: false; message: string };

/** Bu telefonun Expo bildirim kimliği (GitHub'daki gündem görevine eklenir). */
export async function getPushToken(): Promise<PushTokenResult> {
  if (!(await ensureNotificationPermission())) return { ok: false, message: 'Bildirim izni verilmedi. Ayarlar > Agently > Bildirimler bölümünden açın.' };
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    return {
      ok: false,
      message: 'Uygulama henüz Expo hesabına bağlanmamış. GUNDEM.md dosyasındaki 1. adımı (eas init) yapın, sonra tekrar deneyin.',
    };
  }
  try {
    const r = await Notifications.getExpoPushTokenAsync({ projectId });
    return { ok: true, token: r.data };
  } catch (e) {
    return { ok: false, message: `Kimlik alınamadı: ${e instanceof Error ? e.message : String(e)}` };
  }
}
