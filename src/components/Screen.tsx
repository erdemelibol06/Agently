import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

interface ScreenProps {
  title?: string;
  subtitle?: string;
  /** Başlığın üstünde küçük üst etiket (ör. "Adım 2 / 5"). */
  eyebrow?: string;
  headerRight?: React.ReactNode;
  headerTop?: React.ReactNode;
  children: React.ReactNode;
  /** Ekranın altına sabitlenen alan (ana düğmeler). */
  footer?: React.ReactNode;
  scroll?: boolean;
  /** Sekme çubuğu varsa alt güvenli alan eklenmez. */
  hasTabBar?: boolean;
  /** Üstte native başlık varsa üst boşluk küçültülür. */
  hasNativeHeader?: boolean;
}

export function Screen({
  title,
  subtitle,
  eyebrow,
  headerRight,
  headerTop,
  children,
  footer,
  scroll = true,
  hasTabBar,
  hasNativeHeader,
}: ScreenProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const pad = t.sizes.screenPadding;
  const topPad = hasNativeHeader ? t.spacing.sm : insets.top + t.spacing.lg;

  const header =
    title || headerTop ? (
      <View style={{ gap: t.spacing.xs, marginBottom: t.spacing.xl }}>
        {headerTop}
        {eyebrow ? (
          <AppText variant="overline" color="textSecondary">
            {eyebrow}
          </AppText>
        ) : null}
        {title ? (
          <View style={styles.titleRow}>
            <AppText variant="display" accessibilityRole="header" style={styles.flex}>
              {title}
            </AppText>
            {headerRight}
          </View>
        ) : null}
        {subtitle ? <AppText color="textSecondary">{subtitle}</AppText> : null}
      </View>
    ) : null;

  const content = (
    <>
      {header}
      {children}
    </>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: t.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {scroll ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{ paddingHorizontal: pad, paddingTop: topPad, paddingBottom: t.spacing.xxxl }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          {content}
        </ScrollView>
      ) : (
        <View style={[styles.flex, { paddingHorizontal: pad, paddingTop: topPad }]}>{content}</View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: pad,
            paddingTop: t.spacing.md,
            paddingBottom: hasTabBar ? t.spacing.md : Math.max(insets.bottom, t.spacing.lg),
            backgroundColor: t.colors.background,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: t.colors.border,
          }}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
