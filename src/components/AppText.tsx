import React from 'react';
import { Text, type TextProps } from 'react-native';
import { useTheme, type Palette, type TypographyVariant } from '@/theme';

type ColorKey = keyof Palette;

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: ColorKey;
  align?: 'left' | 'center' | 'right';
}

export function AppText({ variant = 'body', color = 'text', align, style, ...rest }: AppTextProps) {
  const t = useTheme();
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={1.4}
      style={[t.typography[variant], { color: t.colors[color] }, align ? { textAlign: align } : null, style]}
    />
  );
}
