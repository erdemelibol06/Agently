import type { SQLiteDatabase } from 'expo-sqlite';
import { exclusiveTx } from '@/db/tx';

export interface CustomDay {
  id: number;
  name: string;
  /** YYYY-MM-DD; yıllık günlerde yalnızca ay ve gün kullanılır. */
  date: string;
  yearly: boolean;
  note: string;
}

/** Kapatılan gün kimlikleri. */
export async function getDisabledDayIds(db: SQLiteDatabase): Promise<Set<string>> {
  const rows = await db.getAllAsync<{ day_id: string }>('SELECT day_id FROM day_prefs WHERE enabled = 0');
  return new Set(rows.map((r) => r.day_id));
}

/** Kullanıcının açık/kapalı tercihleri (yalnızca dokunulmuş günler). */
export async function getDayPrefs(db: SQLiteDatabase): Promise<Map<string, boolean>> {
  const rows = await db.getAllAsync<{ day_id: string; enabled: number }>('SELECT day_id, enabled FROM day_prefs');
  return new Map(rows.map((r) => [r.day_id, r.enabled === 1]));
}

export async function setDayEnabled(db: SQLiteDatabase, dayId: string, enabled: boolean): Promise<void> {
  await db.runAsync(
    'INSERT INTO day_prefs (day_id, enabled) VALUES (?, ?) ON CONFLICT(day_id) DO UPDATE SET enabled = excluded.enabled',
    dayId,
    enabled ? 1 : 0,
  );
}

export async function getCustomDays(db: SQLiteDatabase): Promise<CustomDay[]> {
  const rows = await db.getAllAsync<{ id: number; name: string; date: string; yearly: number; note: string }>(
    'SELECT id, name, date, yearly, note FROM custom_days ORDER BY id',
  );
  return rows.map((r) => ({ ...r, yearly: r.yearly === 1 }));
}

export async function addCustomDay(db: SQLiteDatabase, day: Omit<CustomDay, 'id'>): Promise<number> {
  const r = await db.runAsync(
    'INSERT INTO custom_days (name, date, yearly, note) VALUES (?, ?, ?, ?)',
    day.name,
    day.date,
    day.yearly ? 1 : 0,
    day.note,
  );
  return r.lastInsertRowId;
}

export async function deleteCustomDay(db: SQLiteDatabase, id: number): Promise<void> {
  await exclusiveTx(db, async (txn) => {
    await txn.runAsync('DELETE FROM custom_days WHERE id = ?', id);
    await txn.runAsync('DELETE FROM day_prefs WHERE day_id = ?', `ozel-${id}`);
  });
}
