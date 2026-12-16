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

/** "**kalın**" işaretli metni parçalara ayırır: basılacak düğme ve menü adları kalın görünür. */
function Rich({ text }: { text: string }) {
  const t = useTheme();
  return (
    <>
      {text.split('**').map((part, i) =>
        i % 2 === 1 ? (
          <AppText key={i} variant="caption" color="text" style={{ fontFamily: t.fonts.semibold }}>
            {part}
          </AppText>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Madde madde kısa yönergeler; "**…**" ile yazılanlar kalın görünür. */
export function GuideBullets({ items }: { items: string[] }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.xs }}>
      {items.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: t.spacing.sm }}>
          <AppText variant="caption" color="textTertiary">
            •
          </AppText>
          <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
            <Rich text={s} />
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** "Başlamadan önce" listesi: onay işaretli kısa maddeler. */
export function Checklist({ title, items }: { title: string; items: string[] }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.sm }}>
      <AppText variant="label">{title}</AppText>
      {items.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: t.spacing.sm }}>
          <AppText variant="caption" color="success">
            ✓
          </AppText>
          <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
            <Rich text={s} />
          </AppText>
        </View>
      ))}
    </View>
  );
}
