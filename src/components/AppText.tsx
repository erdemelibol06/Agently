import React from 'react';
import { Text, type TextProps } from 'react-native';
import { useTheme, type Palette, type TypographyVariant } from '@/theme';
import { trUpperChildren } from './trCase';

type ColorKey = keyof Palette;

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: ColorKey;
  align?: 'left' | 'center' | 'right';
}

export function AppText({ variant = 'body', color = 'text', align, style, children, ...rest }: AppTextProps) {
  const t = useTheme();
  // Büyük harf (overline vb.) Türkçe kurallarıyla: "BİLDİRİMLER".
  const fixed = trUpperChildren([t.typography[variant], { color: t.colors[color] }, align ? { textAlign: align } : null, style], children);
  return (
    <Text {...rest} maxFontSizeMultiplier={1.4} style={fixed.style}>
      {fixed.children}
    </Text>
  );
}
