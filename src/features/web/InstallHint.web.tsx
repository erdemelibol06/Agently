import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Icon } from '@/components';
import { isIOS, isStandalone } from '@/lib/web/pwa';
import { useTheme } from '@/theme';

const KEY = 'agently_install_hint_closed';

/** iPhone'da Safari'den açılmışsa: ana ekrana ekleme hatırlatması (kapatılabilir). */
export function InstallHint() {
  const t = useTheme();
  const router = useRouter();
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  if (closed || !isIOS() || isStandalone()) return null;
  return (
    <Pressable
      onPress={() => router.push('/bildirimler' as never)}
      accessibilityRole="button"
      style={{ flexDirection: 'row', gap: t.spacing.md, alignItems: 'center', padding: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.surface, borderWidth: 1, borderColor: t.colors.border }}
    >
      <Icon name="download" size={20} color={t.colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="callout" style={{ fontFamily: t.fonts.semibold }}>
          Agently'yi ana ekrana ekleyin
        </AppText>
        <AppText variant="caption" color="textSecondary">
          Uygulama gibi açılır ve paylaşım saatinde bildirim gelir. Nasıl yapılır?
        </AppText>
      </View>
      <Pressable
        onPress={() => {
          try {
            localStorage.setItem(KEY, '1');
          } catch {}
          setClosed(true);
        }}
        accessibilityLabel="Kapat"
        hitSlop={10}
      >
        <Icon name="close" size={18} color={t.colors.textTertiary} />
      </Pressable>
    </Pressable>
  );
}
