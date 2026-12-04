import React from 'react';
import { Alert, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, Screen, SwitchRow } from '@/components';
import { deleteCustomDay, setDayEnabled } from '@/db/calendarRepository';
import { CATEGORY_LABELS, customIdNumber } from '@/features/calendar/definitions';
import { useCalendarData } from '@/features/calendar/useCalendarData';
import { formatLong, formatRange, relativeLabel, todayIso } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';

export default function DayDetailScreen() {
  const { id, start, end, estimated: estimatedParam } = useLocalSearchParams<{ id: string; start?: string; end?: string; estimated?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { data, reload } = useCalendarData();

  if (!data) return null;
  const def = data.definitions.find((d) => d.id === id);
  if (!def) return null;

  const enabled = !data.disabled.has(def.id);
  const customId = customIdNumber(def.id);
  const today = todayIso();
  const hasDate = typeof start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(start);
  const endDate = typeof end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : start;
  const estimated = estimatedParam === '1';

  const toggle = async (v: boolean) => {
    await setDayEnabled(db, def.id, v);
    reload();
  };

  const remove = () => {
    if (customId === null) return;
    Alert.alert(`"${def.name}" silinsin mi?`, undefined, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await deleteCustomDay(db, customId);
          router.back();
        },
      },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader>
        <View style={{ gap: t.spacing.xl }}>
          <View style={{ gap: t.spacing.sm }}>
            <Badge label={CATEGORY_LABELS[def.category] ?? def.category} tone={def.tone === 'solemn' ? 'neutral' : 'info'} />
            <AppText variant="title" accessibilityRole="header">
              {def.name}
            </AppText>
            {hasDate ? (
              <AppText color="textSecondary">
                {start === endDate ? formatLong(start!) : formatRange(start!, endDate!)} · {relativeLabel({ start: start!, end: endDate! }, today)}
              </AppText>
            ) : null}
          </View>

          {def.description ? (
            <Card>
              <AppText>{def.description}</AppText>
            </Card>
          ) : null}

          {estimated ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.warningSoft }}>
              <Icon name="info" size={20} color={t.colors.warning} strokeWidth={2} />
              <AppText variant="caption" color="warning" style={{ flex: 1 }}>
                Bu tarih tahminidir. Resmî duyuru yapıldığında gün listesi güncellenecek; paylaşımdan önce kontrol edin.
              </AppText>
            </View>
          ) : null}

          {def.tone === 'solemn' ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md, padding: t.spacing.md + 2, borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted }}>
              <Icon name="info" size={20} color={t.colors.textSecondary} strokeWidth={2} />
              <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                Anma günü: Bu günün içerikleri ağırbaşlı bir dille hazırlanır, tanıtım ya da satış ifadesi içermez.
              </AppText>
            </View>
          ) : null}

          <Card padded={false}>
            <SwitchRow
              title="Bu gün için paylaşım hazırla"
              subtitle={enabled ? 'Açık · listede ve üretimde yer alır' : 'Kapalı · listede görünmez'}
              value={enabled}
              onValueChange={toggle}
              last
            />
          </Card>

          {customId !== null ? <Button title="Bu özel günü sil" variant="danger" icon="trash" onPress={remove} /> : null}
        </View>
      </Screen>
    </>
  );
}
