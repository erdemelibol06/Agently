import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

interface Props {
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  last?: boolean;
  /** Verilirse yazı alanı dokunulabilir olur (ör. ayrıntı ekranı). */
  onPress?: () => void;
}

/** Card içinde kullanılan açma/kapama satırı. */
export function SwitchRow({ title, subtitle, value, onValueChange, last, onPress }: Props) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.md,
        paddingHorizontal: t.spacing.lg,
        paddingVertical: t.spacing.md,
        minHeight: 56,
        borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        borderBottomColor: t.colors.border,
      }}
    >
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityHint={onPress ? 'Ayrıntıları açar' : undefined}
        style={({ pressed }) => ({ flex: 1, gap: 2, opacity: pressed ? 0.6 : 1 })}
      >
        <AppText variant="bodyStrong" color={value ? 'text' : 'textSecondary'}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textSecondary" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </Pressable>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: t.colors.primary, false: t.colors.borderStrong }}
        accessibilityLabel={title}
      />
    </View>
  );
}
