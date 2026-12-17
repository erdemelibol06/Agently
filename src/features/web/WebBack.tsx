import React from 'react';
import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { AppText, Icon } from '@/components';
import { useTheme } from '@/theme';

/**
 * Web'de başlıktaki geri düğmesi: sayfa doğrudan açıldıysa ya da yenilendiyse geçmiş olmayabilir;
 * o zaman Anasayfa'ya döner. Böylece her alt sayfada geri dönülecek bir düğme vardır.
 */
export function WebBack() {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Geri"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      hitSlop={8}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name="chevronLeft" size={28} color={t.colors.primary} />
      <AppText variant="label" style={{ color: t.colors.primary, fontSize: 18, lineHeight: 24, fontFamily: t.fonts.semibold }}>
        Geri
      </AppText>
    </Pressable>
  );
}
