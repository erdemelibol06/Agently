import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getCustomDays, getDisabledDayIds } from '@/db/calendarRepository';
import { getAllPoolItems, getPoolDays, type PoolItem } from '@/db/poolRepository';
import { allDefinitions } from '@/features/calendar/definitions';
import type { BadgeTone } from '@/components';
import { todayIso, upcomingOccurrences, type Occurrence } from '@/lib/calendar/engine';
import { keyOf, PRODUCTION_DAYS } from '@/lib/pool/plan';
import { usePoolState } from './PoolContext';
import type { EngineState } from './engine';

export interface PoolEntry {
  key: string;
  occurrence: Occurrence;
  items: PoolItem[];
  selected: PoolItem | null;
  done: boolean;
}

/** Önümüzdeki 30 günün özel günleri ve havuzdaki görselleri. Üretim ilerledikçe kendiliğinden yenilenir. */
export function usePoolData(): { entries: PoolEntry[] | null; reload: () => Promise<void> } {
  const db = useSQLiteContext();
  const { version } = usePoolState();
  const [entries, setEntries] = useState<PoolEntry[] | null>(null);

  const reload = useCallback(async () => {
    const [disabled, custom, items, days] = await Promise.all([getDisabledDayIds(db), getCustomDays(db), getAllPoolItems(db), getPoolDays(db)]);
    const occ = upcomingOccurrences(allDefinitions(custom), { from: todayIso(), days: PRODUCTION_DAYS, disabled });
    const done = new Set(days.filter((d) => d.status === 'done').map((d) => keyOf(d.dayId, d.occStart)));
    setEntries(
      occ.map((o) => {
        const key = keyOf(o.dayId, o.start);
        const its = items.filter((i) => i.dayId === o.dayId && i.occStart === o.start);
        return { key, occurrence: o, items: its, selected: its.find((i) => i.selected) ?? null, done: done.has(key) };
      }),
    );
  }, [db]);

  useEffect(() => {
    reload();
  }, [reload, version]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { entries, reload };
}

export function entryBadge(e: PoolEntry | undefined, engine: EngineState): { label: string; tone: BadgeTone } | null {
  if (!e) return null;
  if (e.selected) return { label: 'Seçildi', tone: 'success' };
  if (engine.currentKey === e.key) return { label: 'Üretiliyor', tone: 'info' };
  if (e.items.length > 0) return { label: 'Seçim bekliyor', tone: 'warning' };
  if (engine.auto && !e.done) return { label: 'Sırada', tone: 'neutral' };
  return null;
}
