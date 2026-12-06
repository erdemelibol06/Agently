import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, ListRow, Screen } from '@/components';
import { useTheme } from '@/theme';

export default function StudioScreen() {
  const t = useTheme();
  const router = useRouter();
  const open = (section: 'sablonlar' | 'hashtagler') => router.push({ pathname: '/ayarlar/[section]', params: { section } });

  return (
    <Screen title="Stüdyo" subtitle="Ürünler, gündem, galeri, videolar ve şablonlar" hasTabBar>
      <View style={{ gap: t.spacing.lg }}>
        <Card padded={false}>
          <ListRow icon="info" title="Sigorta ürünleri" subtitle="Trafik, kasko, DASK, sağlık… bilgilendirici içerikler" onPress={() => router.push('/urunler')} />
          <ListRow icon="folder" title="Sigorta Sözlüğü" subtitle="Haftalık terim serisi: terimleri açın, kapatın, ekleyin" onPress={() => router.push('/sozluk')} />
          <ListRow icon="sparkle" title="Gündem" subtitle="Viral konular, maçlar: tek dokunuşla paylaşım hazırla" onPress={() => router.push('/gundem')} />
          <ListRow icon="image" title="Galeri" subtitle="Yüklediğiniz ve oluşturulan görseller, videolar: yeniden kullanın" onPress={() => router.push('/galeri')} />
          <ListRow icon="play" title="Video hazırla" subtitle="Konuya göre Reels senaryosu; videoyu güne ekleyin, metin ve hashtag hazırlansın" onPress={() => router.push('/video')} />
          <ListRow icon="studio" title="Şablonlar" subtitle="25 şablon: kullanacaklarınızı açın, gerisini kapatın" onPress={() => open('sablonlar')} />
          <ListRow icon="share" title="Hashtagler" subtitle="Sabit ve yerel etiketler" onPress={() => open('hashtagler')} last />
        </Card>
      </View>
    </Screen>
  );
}
