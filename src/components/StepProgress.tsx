import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';

/** Sihirbaz için bölümlü ilerleme çubuğu. */
export function StepProgress({ total, current }: { total: number; current: number }) {
  const t = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', gap: t.spacing.xs }}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: current + 1 }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: 4,
            borderRadius: 2,
            backgroundColor: i <= current ? t.colors.primary : t.colors.borderStrong,
          }}
        />
      ))}
    </View>
  );
}
