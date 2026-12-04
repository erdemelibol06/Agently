import React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Card, Screen } from '@/components';
import { findTerm } from '@/features/calendar/occurrences';
import { formatLong } from '@/lib/calendar/engine';
import { useTheme } from '@/theme';

export default function GlossaryTermScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start?: string }>();
  const t = useTheme();
  const term = findTerm(id ?? '');
  if (!term) return null;
  return (
    <Screen eyebrow="Sigorta Sözlüğü" title={`${term.term} nedir?`} subtitle={start ? `Paylaşım: ${formatLong(start)}` : 'Henüz tarihi yok'} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="body">{term.explanation}</AppText>
          <AppText variant="caption" color="textSecondary">
            Kaynak: {term.source}
          </AppText>
        </Card>
        <AppText variant="caption" color="textSecondary">
          Görseli, paylaşım gününden önce “Görselleri hazırla” ile diğer içeriklerle birlikte üretilir ve Havuz'da onayınızı bekler. Açıklamada bir düzeltme gerekirse Havuz'daki Düzenle ile metni değiştirebilirsiniz.
        </AppText>
      </View>
    </Screen>
  );
}
