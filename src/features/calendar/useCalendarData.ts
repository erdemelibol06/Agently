import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getCustomDays, getDisabledDayIds, type CustomDay } from '@/db/calendarRepository';
import type { DayDefinition } from '@/lib/calendar/engine';
import { allDefinitions } from './definitions';

export interface CalendarData {
  definitions: DayDefinition[];
  disabled: Set<string>;
  custom: CustomDay[];
}

/** Gün tanımlarını ve kullanıcı tercihlerini ekran her açıldığında yeniden yükler. */
export function useCalendarData(): { data: CalendarData | null; reload: () => Promise<void> } {
  const db = useSQLiteContext();
  const [data, setData] = useState<CalendarData | null>(null);

  const reload = useCallback(async () => {
    const [disabled, custom] = await Promise.all([getDisabledDayIds(db), getCustomDays(db)]);
    setData({ definitions: allDefinitions(custom), disabled, custom });
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { data, reload };
}
