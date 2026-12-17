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
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.xs, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name="chevronLeft" size={20} color={t.colors.primary} />
      <AppText variant="label" style={{ color: t.colors.primary }}>
        Geri
      </AppText>
    </Pressable>
  );
}
