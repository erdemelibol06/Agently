/**
 * Üretim kuyruğu planı (React'ten bağımsız, test edilebilir).
 * Her özel gün için 3 alternatif. "done" olan gün atlanır; kullanıcı bir görseli kaldırınca gün yeniden
 * "pending" olur ve eksik alternatif, kaldırılanı üreten sağlayıcı sona alınarak üretilir.
 */

export const ALTERNATIVES = 3;
export const PRODUCTION_DAYS = 30;

export interface PlanOccurrence {
  dayId: string;
  start: string;
  end: string;
}

export interface PlanItem {
  dayId: string;
  occStart: string;
  style: number | null;
  selected: boolean;
}

export interface PlanDay {
  dayId: string;
  occStart: string;
  status: 'pending' | 'done';
  avoidProvider?: string | null;
}

export interface Job<O extends PlanOccurrence> {
  occurrence: O;
  /** Üretilecek tarz numaraları (0, 1, 2). */
  styles: number[];
  /** Bu sağlayıcı sıranın sonuna alınır (kaldırılan görselin yerine başka modelle üretim). */
  avoidProvider: string | null;
}

export const keyOf = (dayId: string, start: string) => `${dayId}@${start}`;

export function planJobs<O extends PlanOccurrence>(
  occurrences: readonly O[],
  days: readonly PlanDay[],
  items: readonly PlanItem[],
  priority?: string | null,
): Job<O>[] {
  const status = new Map(days.map((d) => [keyOf(d.dayId, d.occStart), d.status]));
  const avoid = new Map(days.map((d) => [keyOf(d.dayId, d.occStart), d.avoidProvider ?? null]));
  const byKey = new Map<string, PlanItem[]>();
  for (const it of items) {
    const k = keyOf(it.dayId, it.occStart);
    byKey.set(k, [...(byKey.get(k) ?? []), it]);
  }
  const jobs: Job<O>[] = [];
  for (const o of occurrences) {
    const k = keyOf(o.dayId, o.start);
    if (status.get(k) === 'done') continue;
    const existing = byKey.get(k) ?? [];
    if (existing.some((i) => i.selected)) continue;
    const used = new Set(existing.map((i) => i.style).filter((s): s is number => s !== null));
    const free = [0, 1, 2].filter((s) => !used.has(s));
    const needed = Math.max(0, ALTERNATIVES - existing.length);
    const styles = free.slice(0, needed);
    while (styles.length < needed) styles.push(styles.length % ALTERNATIVES);
    jobs.push({ occurrence: o, styles, avoidProvider: avoid.get(k) ?? null });
  }
  if (priority) {
    const i = jobs.findIndex((j) => keyOf(j.occurrence.dayId, j.occurrence.start) === priority);
    if (i > 0) jobs.unshift(...jobs.splice(i, 1));
  }
  return jobs;
}
