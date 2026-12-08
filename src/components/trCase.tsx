import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

/**
 * `textTransform: 'uppercase'` Türkçeyi bilmez ("i" → "I", "Bildirimler" → "BILDIRIMLER").
 * Büyük harfe çevrilecek metin tr-TR kurallarıyla çevrilir ("BİLDİRİMLER", "HİKÂYE").
 */
export function trUpperChildren(style: StyleProp<TextStyle>, children: React.ReactNode): { style: StyleProp<TextStyle>; children: React.ReactNode } {
  const flat = StyleSheet.flatten(style);
  if (flat?.textTransform !== 'uppercase') return { style, children };
  const up = (c: React.ReactNode): React.ReactNode => (typeof c === 'string' ? c.toLocaleUpperCase('tr-TR') : Array.isArray(c) ? c.map(up) : c);
  return { style: [style, { textTransform: 'none' }], children: up(children) };
}

/** Text: büyük harf dönüşümü Türkçe kurallarıyla. */
export function TrText({ style, children, ...rest }: TextProps) {
  const fixed = trUpperChildren(style, children);
  return (
    <Text {...rest} style={fixed.style}>
      {fixed.children}
    </Text>
  );
}
