import config from '@/config/ozelGunler.json';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getDayPrefs, type CustomDay } from '@/db/calendarRepository';
import { getProfile, getSetting, setSetting } from '@/db/repositories';
import { applyAllDayScenes, cleanScenes, DAY_SCENES_KEY, parseDayScenes, type DayScenes } from '@/lib/calendar/dayScenes';
import { effectiveDisabled } from '@/lib/calendar/cities';
import { parseIso, type DayDefinition } from '@/lib/calendar/engine';

export const CATEGORY_LABELS: Record<string, string> = { ...config.categories, sozluk: 'Sigorta Sözlüğü', urun: 'Sigorta ürünü' };

/** Yapılandırma dosyasındaki hazır günler. */
export const BUILTIN_DAYS: DayDefinition[] = config.days as DayDefinition[];

export const CUSTOM_PREFIX = 'ozel-';

export function customDayToDefinition(c: CustomDay): DayDefinition {
  const { month, day } = parseIso(c.date);
  return {
    id: `${CUSTOM_PREFIX}${c.id}`,
    name: c.name,
    category: 'ozel',
    description: c.note || undefined,
    // Gündemden şehit haberiyle açılan içerik (başsağlığı tonu) anma günü gibi ağırbaşlı hazırlanır.
    ...(/şehitlerimizi anma|başsağlığı/i.test(c.note ?? '') ? { tone: 'solemn' as const } : {}),
    rule: c.yearly ? { type: 'fixed', month, day } : { type: 'table', dates: [{ start: c.date }] },
  };
}

/** Kapalı günler: kullanıcının kapattıkları + acentenin şehrine ait olmayan şehir günleri. */
export async function loadDisabled(db: SQLiteDatabase): Promise<Set<string>> {
  const [prefs, profile] = await Promise.all([getDayPrefs(db), getProfile(db).catch(() => null)]);
  return effectiveDisabled(BUILTIN_DAYS, prefs, [profile?.address ?? '']);
}

export function allDefinitions(custom: CustomDay[], scenes: DayScenes = {}): DayDefinition[] {
  return applyAllDayScenes([...BUILTIN_DAYS, ...custom.map(customDayToDefinition)], scenes);
}

/** Kullanıcının özel günler için yazdığı görsel sahneleri. */
export async function loadDayScenes(db: SQLiteDatabase): Promise<DayScenes> {
  return parseDayScenes(await getSetting(db, DAY_SCENES_KEY).catch(() => null));
}

/** Bir günün sahnelerini kaydeder; boş liste hazır sahnelere döndürür. */
export async function saveDayScenes(db: SQLiteDatabase, dayId: string, scenes: string[]): Promise<void> {
  const map = await loadDayScenes(db);
  const clean = cleanScenes(scenes);
  if (clean.length > 0) map[dayId] = clean;
  else delete map[dayId];
  await setSetting(db, DAY_SCENES_KEY, JSON.stringify(map));
}

export function isCustomId(id: string): boolean {
  return id.startsWith(CUSTOM_PREFIX);
}

export function customIdNumber(id: string): number | null {
  if (!isCustomId(id)) return null;
  const n = Number(id.slice(CUSTOM_PREFIX.length));
  return Number.isInteger(n) ? n : null;
}
