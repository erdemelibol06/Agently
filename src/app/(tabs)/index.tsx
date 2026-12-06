import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppText, Button, EmptyState, Icon, IconButton, Screen, SegmentedControl } from '@/components';
import { toBulkRow } from '@/features/pool/bulkService';
import { bulkStatus, bulkWindow, SELECTABLE } from '@/lib/pool/bulk';
import { QuotaPill } from '@/features/ai/QuotaPill';
import { DayRow } from '@/features/calendar/DayRow';
import { ProductionCard } from '@/features/pool/ProductionCard';
import { StartCard } from '@/features/onboarding/StartCard';
import { usePoolState } from '@/features/pool/PoolContext';
import { entryBadge, usePoolData } from '@/features/pool/usePoolData';
import { useCalendarData } from '@/features/calendar/useCalendarData';
import { addDays, todayIso } from '@/lib/calendar/engine';
import { isGlossaryDay } from '@/features/calendar/occurrences';
import { productOf } from '@/features/products/productService';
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

  // Özel günler + Sigorta Sözlüğü (üretim penceresi 30 gün; liste seçilen aralığa göre süzülür).
  const list = useMemo(() => {
    const end = addDays(today, range);
    return (entries ?? []).map((e) => e.occurrence).filter((o) => o.start <= end);
  }, [entries, today, range]);

  // Toplu hazırlamaya hazır gün sayısı (önümüzdeki 2 hafta).
  const bulkReady = useMemo(() => bulkWindow((entries ?? []).map(toBulkRow), today).filter((r) => SELECTABLE.includes(bulkStatus(r))).length, [entries, today]);

  const rangeLabel = RANGES.find((r) => r.value === range)?.label ?? '';
  const subtitle = entries ? `Önümüzdeki ${rangeLabel} · ${list.length} paylaşım günü` : 'Yükleniyor…';

  return (
    <Screen
      title="Yaklaşan Paylaşımlar"
      subtitle={subtitle}
      hasTabBar
      headerTop={<QuotaPill />}
      headerRight={
        <View style={{ flexDirection: 'row', gap: t.spacing.xs }}>
          <IconButton icon="calendar" label="Aylık takvim" onPress={() => router.push('/takvim')} />
          <IconButton icon="plus" label="Özel gün ekle" onPress={() => router.push('/gun/yeni')} />
        </View>
      }
    >
      <View style={{ gap: t.spacing.lg }}>
        <StartCard />
        <ProductionCard />
        {bulkReady >= 2 ? <Button title={`Toplu hazırla · ${bulkReady} gün hazır`} icon="check" variant="secondary" onPress={() => router.push('/toplu-hazirla')} /> : null}
        <SegmentedControl options={RANGES} value={range} onChange={setRange} accessibilityLabel="Zaman aralığı" />

        {!entries ? (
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
                      : productOf(o.dayId)
                      ? router.push({ pathname: '/urunler/[id]', params: { id: productOf(o.dayId)!.product.id } })
                      : isGlossaryDay(o.dayId)
                      ? router.push({ pathname: '/sozluk/[id]', params: { id: o.dayId.slice('sozluk-'.length), start: o.start } })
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
