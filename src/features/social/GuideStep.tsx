import React from 'react';
import { View } from 'react-native';
import { AppText } from '@/components';
import { useTheme } from '@/theme';

/** Numaralı kurulum adımı. */
export function GuideStep({ n, title, children }: { n: number; title: string; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: t.colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        <AppText variant="caption" style={{ color: t.colors.onPrimary, fontFamily: t.fonts.semibold }}>
          {n}
        </AppText>
      </View>
      <View style={{ flex: 1, gap: t.spacing.xs }}>
        <AppText variant="callout" style={{ fontFamily: t.fonts.semibold }}>
          {title}
        </AppText>
        {children}
      </View>
    </View>
  );
}

/** Adım içindeki açıklama metni. */
export function GuideText({ children }: { children: React.ReactNode }) {
  return (
    <AppText variant="caption" color="textSecondary">
      {children}
    </AppText>
  );
}
