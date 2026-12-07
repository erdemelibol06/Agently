import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AppText, Badge, Icon } from '@/components';
import { MediaThumb } from '@/features/media/MediaThumb';
import { formatLong, relativeLabel } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';
import type { EngineState } from './engine';
import { entryBadge, type PoolEntry } from './usePoolData';

/** "Bugün · 7 Aralık", "Yarın · 8 Aralık", "9 Aralık Çarşamba" (Onaylanan listesindeki gibi). */
function dayText(e: PoolEntry, today: string): string {
  const o = e.occurrence;
  const rel = relativeLabel(o, today);
  const long = formatLong(o.start, false).replace(/ \d{4}$/, '');
  return rel === 'Bugün' || rel === 'Yarın' ? `${rel} · ${long}` : formatLong(o.start).replace(/ \d{4} /, ' ');
}

/** Havuz listelerinde küçük görselli satır (Seçim bekliyor ve Hazırlanacak). */
export function PoolRow({ entry: e, today, engine, onPress, last }: { entry: PoolEntry; today: string; engine: EngineState; onPress: () => void; last: boolean }) {
  const t = useTheme();
  const media = e.selected ?? e.items[0];
  const badge = entryBadge(e, engine);
  const generating = engine.currentKey === e.key;
  const noImage = e.items.length === 0 && e.done && !!e.imageNote && !generating;
  const note = e.items.length > 1 && !e.selected ? ` · ${e.items.length} alternatif` : '';
  const thumb = { width: 44, height: 55, borderRadius: 8, backgroundColor: t.colors.surfaceMuted };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${e.occurrence.name}, ${dayText(e, today)}${badge ? `, ${badge.label}` : ''}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.md,
        paddingHorizontal: t.spacing.md,
        paddingVertical: t.spacing.sm + 2,
        backgroundColor: pressed ? t.colors.surfaceMuted : t.colors.surface,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: t.colors.border,
      })}
    >
      {media ? (
        <MediaThumb fileName={media.fileName} kind={media.kind} thumbFile={media.thumbFile} style={thumb} />
      ) : (
        <View style={[thumb, { alignItems: 'center', justifyContent: 'center' }]}>
          {generating ? <ActivityIndicator size="small" color={t.colors.textSecondary} /> : <Icon name={noImage ? 'info' : 'image'} size={18} color={noImage ? t.colors.danger : t.colors.textTertiary} />}
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {e.occurrence.name}
        </AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>
          {dayText(e, today)}
          {note}
        </AppText>
        {badge && badge.label !== 'Seçim bekliyor' ? (
          <View style={{ flexDirection: 'row' }}>
            <Badge label={badge.label} tone={badge.tone} />
          </View>
        ) : null}
      </View>
      <Icon name="chevronRight" size={18} color={t.colors.textTertiary} strokeWidth={2} />
    </Pressable>
  );
}
