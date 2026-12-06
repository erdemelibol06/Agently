import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getCustomDays, type CustomDay } from '@/db/calendarRepository';
import type { DayDefinition } from '@/lib/calendar/engine';
import { allDefinitions, loadDayScenes, loadDisabled } from './definitions';
import type { DayScenes } from '@/lib/calendar/dayScenes';

export interface CalendarData {
  definitions: DayDefinition[];
  disabled: Set<string>;
  custom: CustomDay[];
  /** Kullanıcının yazdığı sahneler (kayıt yoksa gün hazır sahneleri kullanır). */
  scenes: DayScenes;
}

/** Gün tanımlarını ve kullanıcı tercihlerini ekran her açıldığında yeniden yükler. */
export function useCalendarData(): { data: CalendarData | null; reload: () => Promise<void> } {
  const db = useSQLiteContext();
  const [data, setData] = useState<CalendarData | null>(null);

  const reload = useCallback(async () => {
    const [disabled, custom, scenes] = await Promise.all([loadDisabled(db), getCustomDays(db), loadDayScenes(db)]);
    setData({ definitions: allDefinitions(custom, scenes), disabled, custom, scenes });
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { data, reload };
}
