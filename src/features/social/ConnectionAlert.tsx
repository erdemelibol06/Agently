import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Icon } from '@/components';
import { runHealthChecks } from '@/features/health/healthService';
import type { HealthCheck } from '@/lib/health';
import { useTheme } from '@/theme';

export { isExpiredText } from '@/lib/health';

let lastCheck = 0;
let lastResult: HealthCheck[] = [];
const EVERY = 30 * 60 * 1000;

/**
 * Anasayfa uyarısı: Durum denetimlerinde "Sorun" çıkarsa (Facebook süresi doldu, Instagram aktarımı durdu,
 * sunucu çalışmıyor, yedek alınamadı...) kırmızı kart gösterilir. Tek sorun varsa doğrudan çözüm ekranına,
 * birden çoksa Durum ekranına gider. Yarım saatte bir denetlenir.
 */
export function ConnectionAlert() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [errors, setErrors] = useState<HealthCheck[]>(lastResult);

  useFocusEffect(
    useCallback(() => {
      if (Date.now() - lastCheck < EVERY) {
        setErrors(lastResult);
        return;
      }
      lastCheck = Date.now();
      runHealthChecks(db)
        .then((r) => {
          lastResult = r.checks.filter((c) => c.level === 'error');
          setErrors(lastResult);
        })
        .catch(() => {});
    }, [db]),
  );

  if (errors.length === 0) return null;
  const one = errors.length === 1 ? errors[0] : null;
  const route = one?.action?.route ?? '/durum';
  return (
    <Pressable
      onPress={() => router.push(route as never)}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: t.spacing.md,
        alignItems: 'center',
        padding: t.spacing.md,
        borderRadius: t.radius.md,
        backgroundColor: t.colors.dangerSoft,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name="info" size={22} color={t.colors.danger} strokeWidth={2} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="label" color="danger">
          {one ? `${one.title}: sorun var` : `${errors.length} sorun var: ${errors.map((e) => e.title).join(', ')}`}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {one ? `${one.detail} Dokunun ve çözün.` : 'Dokunun; Durum ekranı her sorunun nedenini ve çözüm düğmesini gösterir.'}
        </AppText>
      </View>
      <Icon name="chevronRight" size={18} color={t.colors.textSecondary} />
    </Pressable>
  );
}
