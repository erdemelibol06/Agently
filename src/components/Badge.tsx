import React from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const t = useTheme();
  const map = {
    neutral: { bg: t.colors.neutralSoft, fg: t.colors.textSecondary },
    info: { bg: t.colors.infoSoft, fg: t.colors.info },
    success: { bg: t.colors.successSoft, fg: t.colors.success },
    warning: { bg: t.colors.warningSoft, fg: t.colors.warning },
    danger: { bg: t.colors.dangerSoft, fg: t.colors.danger },
  } as const;
  const c = map[tone];
  return (
    <View style={{ backgroundColor: c.bg, borderRadius: t.radius.sm, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <AppText variant="tab" style={{ color: c.fg, fontFamily: t.fonts.semibold, fontSize: 12, lineHeight: 15 }} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}
