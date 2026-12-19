import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Icon } from '@/components';
import { loadGlossaryReview } from '@/features/calendar/occurrences';
import { useTheme } from '@/theme';

/** Anasayfa: Sigorta Sözlüğü serisi bitti, yeni tur kullanıcının kontrolünü bekliyor. */
export function GlossaryReviewAlert() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [count, setCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      loadGlossaryReview(db)
        .then((r) => setCount(r ? r.missed.length : 0))
        .catch(() => {});
    }, [db]),
  );

  if (count === 0) return null;
  return (
    <Pressable
      onPress={() => router.push('/sozluk')}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: t.spacing.md,
        alignItems: 'center',
        padding: t.spacing.md,
        borderRadius: t.radius.md,
        backgroundColor: t.colors.warningSoft,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name="info" size={22} color={t.colors.warning} strokeWidth={2} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label">Sigorta Sözlüğü serisi bitti</AppText>
        <AppText variant="caption" color="textSecondary">
          Yeni tur başlamadan önce {count} terime bakın (paylaşılmamış ya da çıkarılmış). Dokunun.
        </AppText>
      </View>
      <Icon name="chevronRight" size={18} color={t.colors.textSecondary} />
    </Pressable>
  );
}
