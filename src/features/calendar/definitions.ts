import config from '@/config/ozelGunler.json';
import type { CustomDay } from '@/db/calendarRepository';
import { parseIso, type DayDefinition } from '@/lib/calendar/engine';

export const CATEGORY_LABELS: Record<string, string> = config.categories;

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
