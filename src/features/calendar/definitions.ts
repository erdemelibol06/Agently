import config from '@/config/ozelGunler.json';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getDayPrefs, type CustomDay } from '@/db/calendarRepository';
import { getBranches, getProfile } from '@/db/repositories';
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
    rule: c.yearly ? { type: 'fixed', month, day } : { type: 'table', dates: [{ start: c.date }] },
  };
}

/** Kapalı günler: kullanıcının kapattıkları + acentenin şehrine ait olmayan şehir günleri. */
export async function loadDisabled(db: SQLiteDatabase): Promise<Set<string>> {
  const [prefs, profile, branches] = await Promise.all([getDayPrefs(db), getProfile(db).catch(() => null), getBranches(db).catch(() => [])]);
  return effectiveDisabled(BUILTIN_DAYS, prefs, [profile?.address ?? '', ...branches.map((b) => b.address)]);
}

export function allDefinitions(custom: CustomDay[]): DayDefinition[] {
  return [...BUILTIN_DAYS, ...custom.map(customDayToDefinition)];
}

export function isCustomId(id: string): boolean {
  return id.startsWith(CUSTOM_PREFIX);
}

export function customIdNumber(id: string): number | null {
  if (!isCustomId(id)) return null;
  const n = Number(id.slice(CUSTOM_PREFIX.length));
  return Number.isInteger(n) ? n : null;
}
