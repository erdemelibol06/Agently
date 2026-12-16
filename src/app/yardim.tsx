import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Card, Icon, Screen, TextField } from '@/components';
import { GuideBullets } from '@/features/social/GuideStep';
import { HELP_CATEGORIES, searchHelp } from '@/lib/helpTopics';
import { useTheme } from '@/theme';

/** Yardım ve sık sorulanlar: aranabilir, açılır kapanır; her yanıtta çözüm ekranına giden düğme. */
export default function HelpScreen() {
  const t = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const found = useMemo(() => searchHelp(query), [query]);

  return (
    <Screen title="Yardım ve sık sorulanlar" subtitle="Aradığınızı yazın ya da konuya dokunun" hasNativeHeader>
      <Card style={{ gap: t.spacing.sm }}>
        <AppText variant="caption" color="textSecondary">
          Bir şey çalışmıyorsa önce Durum ekranına bakın: uygulama sorunu kendisi bulur ve çözüm düğmesini gösterir.
        </AppText>
        <Button title="Durum ve sorun giderme" size="small" icon="check" onPress={() => router.push('/durum' as never)} />
      </Card>

      <TextField label="Ara" placeholder="ör. instagram, bildirim, yedek, anahtar" value={query} onChangeText={setQuery} autoCorrect={false} />

      {found.length === 0 ? (
        <AppText variant="caption" color="textSecondary">
          Sonuç bulunamadı. Daha kısa bir kelime deneyin ya da Durum ekranındaki "Durum raporunu kopyala" ile raporu iletin.
        </AppText>
      ) : null}

      {HELP_CATEGORIES.map((cat) => {
        const items = found.filter((x) => x.category === cat);
        if (items.length === 0) return null;
        return (
          <View key={cat} style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary">
              {cat}
            </AppText>
            {items.map((h) => {
              const isOpen = open === h.id || query.trim().length > 2;
              return (
                <Card key={h.id} style={{ gap: t.spacing.sm }}>
                  <Pressable accessibilityRole="button" onPress={() => setOpen(open === h.id ? null : h.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                    <AppText variant="heading" style={{ flex: 1 }}>
                      {h.q}
                    </AppText>
                    <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} size={18} color={t.colors.textTertiary} />
                  </Pressable>
                  {isOpen ? (
                    <View style={{ gap: t.spacing.sm }}>
                      <GuideBullets items={h.steps} />
                      {h.route ? (
                        <View style={{ alignItems: 'flex-start' }}>
                          <Button title={h.routeLabel ?? 'Aç'} size="small" variant="secondary" onPress={() => router.push(h.route as never)} />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </View>
        );
      })}
    </Screen>
  );
}
