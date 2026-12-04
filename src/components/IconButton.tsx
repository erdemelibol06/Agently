import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTheme } from '@/theme';
import { Icon, type IconName } from './Icon';

interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
  size?: number;
}

export function IconButton({ icon, label, onPress, tone = 'default', size = 44 }: IconButtonProps) {
  const t = useTheme();
  const color = tone === 'danger' ? t.colors.danger : t.colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={size < 44 ? (44 - size) / 2 : 0}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: t.radius.md,
        borderWidth: StyleSheet.hairlineWidth * 2,
        borderColor: t.colors.borderStrong,
        backgroundColor: pressed ? t.colors.surfaceMuted : t.colors.surface,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <Icon name={icon} size={Math.round(size * 0.45)} color={color} strokeWidth={2} />
    </Pressable>
  );
}
