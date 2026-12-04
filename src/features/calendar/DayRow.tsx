import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText, Badge, type BadgeTone } from '@/components';
import { formatRange, monthShort, parseIso, relativeLabel, type IsoDate, type Occurrence } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';

interface Props {
  occurrence: Occurrence;
  today: IsoDate;
  onPress: () => void;
  /** Havuz durumu (Sırada, Üretiliyor, Seçim bekliyor, Seçildi). */
  status?: { label: string; tone: BadgeTone } | null;
  /** Ek bilgi satırı (ör. "3 alternatif hazır"). */
  note?: string;
}

export function DayRow({ occurrence: o, today, onPress, status, note }: Props) {
  const t = useTheme();
  const { day } = parseIso(o.start);
  const multiDay = o.start !== o.end;
  const relative = relativeLabel(o, today);
  const base = multiDay ? `${relative} · ${formatRange(o.start, o.end)}` : relative;
  const detail = note ? `${base} · ${note}` : base;
  const isToday = o.start <= today && o.end >= today;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${o.name}, ${formatRange(o.start, o.end)}, ${relative}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.md + 2,
        padding: t.spacing.md,
        borderRadius: t.radius.lg,
        backgroundColor: pressed ? t.colors.surfaceMuted : t.colors.surface,
        borderWidth: StyleSheet.hairlineWidth * 2,
        borderColor: isToday ? t.colors.primary : t.colors.border,
      })}
    >
      <View style={{ width: 52, alignItems: 'center' }}>
        <AppText style={{ fontFamily: t.fonts.bold, fontSize: 22, lineHeight: 26, color: t.colors.text }}>{day}</AppText>
        <AppText variant="overline" color="textSecondary" style={{ letterSpacing: 0.4 }}>
          {monthShort(o.start)}
        </AppText>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong" numberOfLines={2}>
          {o.name}
        </AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>
          {detail}
        </AppText>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        {status ? <Badge label={status.label} tone={status.tone} /> : null}
        {o.estimated ? <Badge label="Tahmini" tone="warning" /> : null}
      </View>
    </Pressable>
  );
}
