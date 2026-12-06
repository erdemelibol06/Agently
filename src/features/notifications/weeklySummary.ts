import type { SQLiteDatabase } from 'expo-sqlite';
import { getPosts } from '@/db/contentRepository';
import { getSetting, setSetting } from '@/db/repositories';
import { loadOccurrences } from '@/features/calendar/occurrences';
import { scheduleWeeklySummary } from '@/lib/notifications';
import { nextMondayAt, WEEKLY_KEY, weeklyText, weekOf } from '@/lib/weekly';

export async function getWeeklyEnabled(db: SQLiteDatabase): Promise<boolean> {
  return (await getSetting(db, WEEKLY_KEY).catch(() => null)) !== 'off';
}

export async function setWeeklyEnabled(db: SQLiteDatabase, on: boolean): Promise<void> {
  await setSetting(db, WEEKLY_KEY, on ? 'on' : 'off');
  await refreshWeeklySummary(db);
}

/** Gelecek pazartesinin özet bildirimini o haftanın güncel planıyla yeniden kurar. */
export async function refreshWeeklySummary(db: SQLiteDatabase, now = new Date()): Promise<void> {
  if (!(await getWeeklyEnabled(db))) {
    await scheduleWeeklySummary(null);
    return;
  }
  const at = nextMondayAt(now);
  const { from, to } = weekOf(at);
  const [posts, occ] = await Promise.all([getPosts(db), loadOccurrences(db, from, 6)]);
  const week = posts
    .filter((p) => p.status === 'ready' && p.scheduledAt.slice(0, 10) >= from && p.scheduledAt.slice(0, 10) <= to)
    .sort((a, b) => (a.scheduledAt < b.scheduledAt ? -1 : 1));
  const done = new Set(posts.map((p) => `${p.dayId}@${p.occStart}`));
  const pending = occ.filter((o) => o.start >= from && o.start <= to && !done.has(`${o.dayId}@${o.start}`)).length;
  await scheduleWeeklySummary({ at, ...weeklyText({ planned: week.length, pending, firstName: week[0]?.name }) });
}
