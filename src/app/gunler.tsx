import React, { useMemo } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, SwitchRow } from '@/components';
import { setDayEnabled } from '@/db/calendarRepository';
import { CATEGORY_LABELS } from '@/features/calendar/definitions';
import { useCalendarData } from '@/features/calendar/useCalendarData';
import { formatRange, todayIso, upcomingOccurrences, type Occurrence } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';

const CATEGORY_ORDER = ['ozel', 'sigorta', 'milli', 'anma', 'dini', 'genel', 'yerel', 'mevsimsel'];

/** Tüm önemli günler; buradan açılıp kapatılır. */
export default function AllDaysScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { data, reload } = useCalendarData();

  const nextById = useMemo(() => {
    const map = new Map<string, Occurrence>();
    if (!data) return map;
    for (const o of upcomingOccurrences(data.definitions, { from: todayIso(), days: 400 })) {
      if (!map.has(o.dayId)) map.set(o.dayId, o);
    }
    return map;
  }, [data]);

  if (!data) return null;

  const groups = CATEGORY_ORDER.map((cat) => ({
    cat,
    days: data.definitions
      .filter((d) => d.category === cat)
      .sort((a, b) => {
        const na = nextById.get(a.id)?.start ?? '9999';
        const nb = nextById.get(b.id)?.start ?? '9999';
        return na < nb ? -1 : na > nb ? 1 : 0;
      }),
  })).filter((g) => g.days.length > 0);

  const toggle = async (id: string, v: boolean) => {
    await setDayEnabled(db, id, v);
    reload();
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Önemli günler' }} />
      <Screen hasNativeHeader>
        <View style={{ gap: t.spacing.xxl }}>
          <AppText color="textSecondary">
            Kapattığınız günler listede görünmez ve onlar için içerik üretilmez. İstediğiniz zaman yeniden açabilirsiniz. Bir güne dokunarak görsel sahnelerini görebilir, görsel, animasyon ya da video üretebilirsiniz.
          </AppText>
          <Button title="Özel gün ekle" icon="plus" variant="secondary" onPress={() => router.push('/gun/yeni')} />
          {groups.map((g) => (
            <View key={g.cat} style={{ gap: t.spacing.sm }}>
              <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
                {CATEGORY_LABELS[g.cat] ?? g.cat}
              </AppText>
              <Card padded={false} style={{ overflow: 'hidden' }}>
                {g.days.map((d, i) => {
                  const next = nextById.get(d.id);
                  const when = next ? `${formatRange(next.start, next.end)}${next.estimated ? ' · tahmini' : ''}` : 'Tarihi henüz belli değil';
                  return (
                    <SwitchRow
                      key={d.id}
                      title={d.name}
                      subtitle={when}
                      value={!data.disabled.has(d.id)}
                      onValueChange={(v) => toggle(d.id, v)}
                      onPress={() =>
                        router.push({
                          pathname: '/gun/[id]',
                          params: next ? { id: d.id, start: next.start, end: next.end, estimated: next.estimated ? '1' : '0' } : { id: d.id },
                        })
                      }
                      last={i === g.days.length - 1}
                    />
                  );
                })}
              </Card>
            </View>
          ))}
        </View>
      </Screen>
    </>
  );
}
