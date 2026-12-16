import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Icon } from '@/components';
import { automationStatus } from '@/features/sync/automationService';
import { checkConnection, getMetaConfig } from '@/features/social/metaService';
import { useTheme } from '@/theme';

/** Bağlantı hatası Meta'nın "anahtar geçersiz/süresi dolmuş" hatası mı? */
export function isExpiredText(s: string): boolean {
  return /süresi dolmuş|expired|Error validating access token|invalid oauth|session has been invalidated|code\W*190/i.test(s);
}

let lastCheck = 0;
let lastResult: string | null = null;
const EVERY = 30 * 60 * 1000;

/**
 * Anasayfa uyarısı: Facebook bağlantısının süresi dolmuşsa (bu cihazda ya da sunucudaki otomatik Instagram
 * aktarımında) paylaşımlar gitmez; kullanıcı yeniden bağlamaya yönlendirilir. Yarım saatte bir denetlenir.
 */
export function ConnectionAlert() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(lastResult);

  useFocusEffect(
    useCallback(() => {
      if (Date.now() - lastCheck < EVERY) {
        setProblem(lastResult);
        return;
      }
      lastCheck = Date.now();
      (async () => {
        let msg: string | null = null;
        const cfg = await getMetaConfig(db).catch(() => null);
        if (cfg) {
          const r = await checkConnection(db).catch(() => null);
          if (r && !r.ok && isExpiredText(r.message)) msg = 'Facebook bağlantısının süresi dolmuş. Paylaşımlar Facebook ve Instagram\'a gitmiyor.';
        }
        if (!msg) {
          const s = await automationStatus(db).catch(() => null);
          if (s?.enabled && s.last && s.last.ok === false && isExpiredText(s.last.message)) {
            msg = 'Sunucudaki otomatik Instagram aktarımı çalışmıyor: Facebook bağlantısının süresi dolmuş.';
          }
        }
        lastResult = msg;
        setProblem(msg);
      })();
    }, [db]),
  );

  if (!problem) return null;
  return (
    <Pressable
      onPress={() => router.push('/sosyal/facebook')}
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
          {problem}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          Dokunun ve Facebook'u yeniden bağlayın. Yeni bağlantı sunucuya da otomatik gönderilir.
        </AppText>
      </View>
      <Icon name="chevronRight" size={18} color={t.colors.textSecondary} />
    </Pressable>
  );
}
