import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  size?: 'regular' | 'small';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  flex?: boolean;
  accessibilityHint?: string;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'regular',
  icon,
  disabled,
  loading,
  style,
  flex,
  accessibilityHint,
}: ButtonProps) {
  const t = useTheme();
  const c = t.colors;
  const isDisabled = disabled || loading;

  const palette: Record<Variant, { bg: string; bgPressed: string; fg: string; border?: string }> = {
    primary: { bg: c.primary, bgPressed: c.primaryPressed, fg: c.onPrimary },
    secondary: { bg: c.surface, bgPressed: c.surfaceMuted, fg: c.text, border: c.borderStrong },
    ghost: { bg: 'transparent', bgPressed: c.surfaceMuted, fg: c.primary },
    danger: { bg: c.surface, bgPressed: c.dangerSoft, fg: c.danger, border: c.borderStrong },
  };
  const v = palette[variant];
  const height = size === 'small' ? t.sizes.buttonHeightSmall : t.sizes.buttonHeight;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      hitSlop={size === 'small' ? 4 : 0}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          minHeight: size === 'small' ? undefined : t.sizes.touchTarget,
          paddingHorizontal: size === 'small' ? t.spacing.md : t.spacing.lg,
          borderRadius: size === 'small' ? t.radius.md - 2 : t.radius.lg - 2,
          backgroundColor: pressed ? v.bgPressed : v.bg,
          borderWidth: v.border ? StyleSheet.hairlineWidth * 2 : 0,
          borderColor: v.border,
          opacity: isDisabled ? 0.45 : 1,
        },
        flex && styles.flex,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={size === 'small' ? 16 : 18} color={v.fg} strokeWidth={2} /> : null}
          <AppText variant={size === 'small' ? 'label' : 'bodyStrong'} style={{ color: v.fg }} numberOfLines={1}>
            {title}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
