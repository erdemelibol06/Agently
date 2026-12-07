import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

interface Option<T extends string | number> {
  value: T;
  label: string;
  /** Etiketin altında küçük sayı (ör. bölümdeki içerik sayısı). */
  count?: number;
}

interface Props<T extends string | number> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
}

export function SegmentedControl<T extends string | number>({ options, value, onChange, accessibilityLabel }: Props<T>) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        backgroundColor: t.colors.surfaceMuted,
        borderRadius: t.radius.md,
        padding: 3,
        gap: 3,
      }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={o.count !== undefined ? `${o.label}, ${o.count}` : o.label}
            onPress={() => {
              if (selected) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(o.value);
            }}
            style={[
              styles.item,
              {
                borderRadius: t.radius.md - 3,
                backgroundColor: selected ? t.colors.surface : 'transparent',
                shadowColor: '#000',
                shadowOpacity: selected && t.scheme === 'light' ? 0.08 : 0,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 1 },
              },
            ]}
          >
            <AppText variant="label" color={selected ? 'text' : 'textSecondary'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {o.label}
            </AppText>
            {o.count !== undefined ? (
              <AppText variant="caption" color={selected ? 'primary' : 'textTertiary'} style={{ fontFamily: t.fonts.semibold }}>
                {o.count}
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 4 },
});
