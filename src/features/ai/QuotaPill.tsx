import React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Icon } from '@/components';
import { useTheme } from '@/theme';
import { activeProvider } from './aiService';
import { useAiState } from './status';

/** Takvim ekranında: şu an görselleri hangi hizmetin hazırlayacağı ve kalan hak. */
export function QuotaPill() {
  const t = useTheme();
  const router = useRouter();
  const { state } = useAiState();
  if (!state) return null;

  const a = activeProvider(state, 'image');
  let label: string;
  let tone: 'ok' | 'warn';
  if (a === 'none-configured') {
    label = 'Görsel anahtarı yok · ayarla';
    tone = 'warn';
  } else if (a === 'all-exhausted') {
    label = 'Bugünkü görsel kotası doldu';
    tone = 'warn';
  } else {
    const av = a.model.availability;
    const left = av.status === 'ok' && av.remaining !== null ? `${av.remaining}/${av.limit} hak` : `bugün ${av.used} kullanıldı`;
    label = `${a.status.provider.name} · ${left}`;
    tone = 'ok';
  }
  const fg = tone === 'ok' ? t.colors.textSecondary : t.colors.warning;

  return (
    <View style={{ flexDirection: 'row' }}>
      <Pressable
        onPress={() => router.push({ pathname: '/ayarlar/[section]', params: { section: 'yapay-zeka' } })}
        accessibilityRole="button"
        accessibilityLabel={`Görsel hizmeti: ${label}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: t.spacing.md,
          minHeight: 30,
          borderRadius: 15,
          backgroundColor: tone === 'ok' ? t.colors.surface : t.colors.warningSoft,
          borderWidth: tone === 'ok' ? 1 : 0,
          borderColor: t.colors.border,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Icon name="sparkle" size={14} color={fg} strokeWidth={2} />
        <AppText variant="caption" style={{ color: fg }}>
          {label}
        </AppText>
      </Pressable>
    </View>
  );
}
