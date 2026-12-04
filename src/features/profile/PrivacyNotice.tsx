import React from 'react';
import { View } from 'react-native';
import { AppText, Icon } from '@/components';
import { useTheme } from '@/theme';

export function PrivacyNotice() {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: t.spacing.md,
        padding: t.spacing.md + 2,
        borderRadius: t.radius.md,
        backgroundColor: t.colors.warningSoft,
      }}
    >
      <Icon name="info" size={20} color={t.colors.warning} strokeWidth={2} />
      <AppText variant="caption" color="warning" style={{ flex: 1 }}>
        Müşteri yüzü veya müşteriye ait bilgi içeren fotoğraf eklemeyin. Fotoğraflar yalnızca bu telefonda saklanır.
      </AppText>
    </View>
  );
}
