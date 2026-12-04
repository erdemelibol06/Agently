import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppText, EmptyState, Icon, IconButton, Screen, SegmentedControl } from '@/components';
import { QuotaPill } from '@/features/ai/QuotaPill';
import { DayRow } from '@/features/calendar/DayRow';
import { ProductionCard } from '@/features/pool/ProductionCard';
import { usePoolState } from '@/features/pool/PoolContext';
import { entryBadge, usePoolData } from '@/features/pool/usePoolData';
import { useCalendarData } from '@/features/calendar/useCalendarData';
import { todayIso, upcomingOccurrences } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';

const RANGES = [
  { value: 7, label: '7 gün' },
  { value: 15, label: '15 gün' },
  { value: 30, label: '1 ay' },
];

export default function UpcomingScreen() {
  const t = useTheme();
  const router = useRouter();
  const { data } = useCalendarData();
  const { entries } = usePoolData();
  const engine = usePoolState();
  const entryMap = useMemo(() => new Map((entries ?? []).map((e) => [e.key, e])), [entries]);
  const [range, setRange] = useState(30);
  const [today, setToday] = useState(todayIso());

  // Uygulama ertesi güne açık kalırsa "bugün" yenilenir.
  useFocusEffect(
    React.useCallback(() => {
      setToday(todayIso());
    }, []),
  );

  const list = useMemo(
    () => (data ? upcomingOccurrences(data.definitions, { from: today, days: range, disabled: data.disabled }) : []),
    [data, today, range],
  );

  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? '';
  const subtitle = data ? `Önümüzdeki ${rangeLabel} · ${list.length} özel gün` : 'Yükleniyor…';

  return (
    <Screen
      title="Yaklaşan Paylaşımlar"
      subtitle={subtitle}
      hasTabBar
      headerTop={<QuotaPill />}
      headerRight={<IconButton icon="plus" label="Özel gün ekle" onPress={() => router.push('/gun/yeni')} />}
    >
      <View style={{ gap: t.spacing.lg }}>
        <ProductionCard />
        <SegmentedControl options={RANGES} value={range} onChange={setRange} accessibilityLabel="Zaman aralığı" />

        {!data ? (
          <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.huge }} />
        ) : list.length === 0 ? (
          <EmptyState
            icon="calendar"
            title="Bu aralıkta özel gün yok"
            message="Daha geniş bir aralık seçebilir ya da acentenize özel bir gün ekleyebilirsiniz."
          />
        ) : (
          <View style={{ gap: t.spacing.sm + 2 }}>
            {list.map((o) => {
              const e = entryMap.get(`${o.dayId}@${o.start}`);
              const hasItems = !!e && e.items.length > 0;
              return (
                <DayRow
                  key={`${o.dayId}-${o.start}`}
                  occurrence={o}
                  today={today}
                  status={entryBadge(e, engine)}
                  note={e?.post ? 'Paylaşıma hazır' : hasItems && !e.selected ? `${e.items.length} alternatif hazır` : undefined}
                  onPress={() =>
                    e?.post
                      ? router.push({ pathname: '/hazir/[id]', params: { id: String(e.post.id) } })
                      : hasItems
                      ? router.push({ pathname: '/havuz', params: { key: e.key } })
                      : router.push({ pathname: '/gun/[id]', params: { id: o.dayId, start: o.start, end: o.end, estimated: o.estimated ? '1' : '0' } })
                  }
                />
              );
            })}
          </View>
        )}

        {data ? (
          <Pressable
            onPress={() => router.push('/gunler')}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: t.spacing.xs,
              minHeight: 44,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <AppText variant="label" color="primary">
              Tüm günler{data.disabled.size > 0 ? ` · ${data.disabled.size} kapalı` : ''}
            </AppText>
            <Icon name="chevronRight" size={16} color={t.colors.primary} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>
    </Screen>
  );
}
