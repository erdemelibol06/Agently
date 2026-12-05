import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, ListRow, Screen } from '@/components';
import { getIntros } from '@/db/introRepository';
import { IntroPreview } from '@/features/intro/IntroThumb';
import type { Intro } from '@/db/introRepository';
import { useTheme } from '@/theme';

export default function StudioScreen() {
  const t = useTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const [intros, setIntros] = useState<Intro[]>([]);

  useFocusEffect(
    useCallback(() => {
      getIntros(db).then(setIntros);
    }, [db]),
  );

  const main = intros.find((i) => i.isMain);
  const open = (section: 'sablonlar' | 'hashtagler' | 'intro') => router.push({ pathname: '/ayarlar/[section]', params: { section } });

  return (
    <Screen title="Stüdyo" subtitle="Ürünler, gündem, şablonlar ve videolar" hasTabBar>
      <View style={{ gap: t.spacing.lg }}>
        <Card padded={false}>
          <ListRow icon="info" title="Sigorta ürünleri" subtitle="Trafik, kasko, DASK, sağlık… kaynaklı bilgilendirici içerikler" onPress={() => router.push('/urunler')} />
          <ListRow icon="sparkle" title="Gündem" subtitle="Viral konular, maçlar: tek dokunuşla paylaşım hazırla" onPress={() => router.push('/gundem')} />
          <ListRow icon="play" title="Videoya intro ekle" subtitle="Ana introyu videonuzun başına veya sonuna ekleyin" onPress={() => router.push('/video-intro')} />
          <ListRow icon="sparkle" title="Intro" subtitle={intros.length ? `${intros.length} intro · ana intro seçili` : 'Henüz intro yok'} onPress={() => open('intro')} />
          <ListRow icon="studio" title="Şablonlar" subtitle="Logo, telefon ve başlığın görseldeki yeri" onPress={() => open('sablonlar')} />
          <ListRow icon="share" title="Hashtagler" subtitle="Sabit ve yerel etiketler" onPress={() => open('hashtagler')} last />
        </Card>
        {main ? (
          <View style={{ alignItems: 'center', gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary">
              Ana intro
            </AppText>
            <IntroPreview intro={main} width={180} />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
