import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppText } from '@/components';
import { useTheme } from '@/theme';

/** Görselin üretildiği istem: dokununca açılır, uzun basınca kopyalanır. */
export function PromptBox({ prompt }: { prompt: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const stock = prompt.startsWith('Stok araması:');
  return (
    <Pressable
      onPress={() => setOpen((v) => !v)}
      onLongPress={async () => {
        await Clipboard.setStringAsync(prompt);
        setCopied(true);
      }}
      accessibilityRole="button"
      accessibilityLabel={stock ? 'Stok araması' : 'Kullanılan istem'}
      accessibilityHint="Açmak için dokunun, kopyalamak için basılı tutun"
    >
      <View style={{ backgroundColor: t.colors.surfaceMuted, borderRadius: t.radius.md, padding: t.spacing.md, gap: 4 }}>
        <AppText variant="label" color="textSecondary">
          {stock ? 'Stok araması' : 'Kullanılan istem (İngilizce)'} {open ? '▲' : '▼'}
        </AppText>
        <AppText variant="caption" selectable numberOfLines={open ? undefined : 2}>
          {stock ? prompt.replace(/^Stok araması:\s*/, '') : prompt}
        </AppText>
        {open && !stock ? (
          <AppText variant="caption" color="textSecondary">
            Her isteğin sonuna ayrıca "yazı, logo ve filigran olmasın; üstte ve altta başlık için sade alan bırak" eki gönderilir.
          </AppText>
        ) : null}
        {copied ? (
          <AppText variant="caption" color="success">
            Kopyalandı
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}
