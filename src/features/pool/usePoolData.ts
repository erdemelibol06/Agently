import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getAllPoolTexts, getPosts, type PoolText, type Post } from '@/db/contentRepository';
import { getAllPoolItems, getPoolDays, type PoolItem } from '@/db/poolRepository';
import { loadPoolOccurrences, loadStoryPrefs } from '@/features/calendar/occurrences';
import { isStoryDay } from '@/lib/weeklyStories';
import type { BadgeTone } from '@/components';
import { todayIso, type Occurrence } from '@/lib/calendar/engine';
import { keyOf, PRODUCTION_DAYS } from '@/lib/pool/plan';
import { usePoolState } from './PoolContext';
import type { EngineState } from './engine';

export interface PoolEntry {
  key: string;
  occurrence: Occurrence;
  items: PoolItem[];
  selected: PoolItem | null;
  done: boolean;
  text: PoolText | null;
  /** Onaylandıysa. */
  post: Post | null;
  /** Havuz'da seçilen paylaşım saati ("HH:MM"); boşsa 10.00. */
  shareTime: string | null;
  /** Seçilen paylaşım günü; boşsa özel günün ilk günü. */
  shareDate: string | null;
  /** Görsel üretilemediyse sebebi ("no-match:N", "no-brief", "failed"). */
  imageNote: string | null;
}

/** Önümüzdeki 30 günün özel günleri ve havuzdaki görselleri. Üretim ilerledikçe kendiliğinden yenilenir. */
export function usePoolData(): { entries: PoolEntry[] | null; reload: () => Promise<void> } {
  const db = useSQLiteContext();
  const { version } = usePoolState();
  const [entries, setEntries] = useState<PoolEntry[] | null>(null);

  const reload = useCallback(async () => {
    const [occ, items, days, texts, posts, storyPrefs] = await Promise.all([
      loadPoolOccurrences(db, todayIso(), PRODUCTION_DAYS),
      getAllPoolItems(db),
      getPoolDays(db),
      getAllPoolTexts(db),
      getPosts(db),
      loadStoryPrefs(db),
    ]);
    const notes = new Map(days.map((d) => [keyOf(d.dayId, d.occStart), d.imageNote ?? null] as const));
    const dates = new Map(days.map((d) => [keyOf(d.dayId, d.occStart), d.shareDate ?? null] as const));
    const times = new Map(days.map((d) => [keyOf(d.dayId, d.occStart), d.shareTime ?? null] as const));
    const done = new Set(days.filter((d) => d.status === 'done').map((d) => keyOf(d.dayId, d.occStart)));
    setEntries(
      occ.map((o) => {
        const key = keyOf(o.dayId, o.start);
        const its = items.filter((i) => i.dayId === o.dayId && i.occStart === o.start);
        return {
          key,
          occurrence: o,
          items: its,
          selected: its.find((i) => i.selected) ?? null,
          done: done.has(key),
          text: texts.find((x) => x.dayId === o.dayId && x.occStart === o.start) ?? null,
          post: posts.find((x) => x.dayId === o.dayId && x.occStart === o.start) ?? null,
          shareTime: times.get(key) ?? (isStoryDay(o.dayId) ? storyPrefs.time : null),
          shareDate: dates.get(key) ?? null,
          imageNote: notes.get(key) ?? null,
        };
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
  if (e.post) return e.post.status === 'shared' ? { label: 'Paylaşıldı', tone: 'success' } : { label: 'Onaylandı', tone: 'success' };
  if (e.selected) return { label: 'Seçildi', tone: 'success' };
  if (engine.currentKey === e.key) return { label: 'Üretiliyor', tone: 'info' };
  if (e.items.length > 0) return { label: 'Seçim bekliyor', tone: 'warning' };
  if (e.done && e.imageNote) return { label: 'Görsel bulunamadı', tone: 'danger' };
  if (engine.auto && !e.done) return { label: 'Sırada', tone: 'neutral' };
  return null;
}
