import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Card, ListRow, Screen } from '@/components';
import type { ContentSectionId } from '@/features/profile/sections';
import { useTheme } from '@/theme';

/** İçerik sekmesi: paylaşımların hammaddesi (konular, görseller, şablonlar, istemler, metin dili). */
export default function ContentScreen() {
  const t = useTheme();
  const router = useRouter();
  const open = (section: ContentSectionId) => router.push({ pathname: '/icerik/[section]', params: { section } });

  const group = (title: string, rows: React.ReactNode) => (
    <View style={{ gap: t.spacing.sm }}>
      <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
        {title}
      </AppText>
      <Card padded={false} style={{ overflow: 'hidden' }}>
        {rows}
      </Card>
    </View>
  );

  return (
    <Screen title="İçerik" subtitle="Konular, görseller, reklamlar ve geçmiş paylaşımlar" hasTabBar>
      <View style={{ gap: t.spacing.xxl }}>
        {group(
          'Konular',
          <>
            <ListRow icon="info" title="Sigorta ürünleri" subtitle="Trafik, kasko, DASK, sağlık… bilgilendirici içerikler" onPress={() => router.push('/urunler')} />
            <ListRow icon="calendar" title="Önemli günler" subtitle="Günleri açın, kapatın; kendi özel gününüzü ekleyin" onPress={() => router.push('/gunler')} />
            <ListRow icon="folder" title="Sigorta Sözlüğü" subtitle="Haftalık terim serisi: terimler ve seri günü" onPress={() => router.push('/sozluk')} />
            <ListRow icon="sparkle" title="Gündem" subtitle="Viral konular, maçlar: tek dokunuşla paylaşım hazırla" onPress={() => router.push('/gundem')} last />
          </>,
        )}
        {group(
          'Görsel ve video',
          <>
            <ListRow icon="image" title="Görsel istemleri" subtitle="Hangi sigorta ürünü için hangi sahneler çiziliyor: ekleyin, silin" onPress={() => router.push('/istemler')} />
            <ListRow icon="studio" title="Şablonlar" subtitle="Kullanacaklarınızı açın, gerisini kapatın" onPress={() => open('sablonlar')} />
            <ListRow icon="folder" title="Galeri" subtitle="Yüklediğiniz ve oluşturulan görseller, videolar" onPress={() => router.push('/galeri')} />
            <ListRow icon="folder" title="Fotoğraf albümleri" subtitle="Kendi fotoğraflarınız; Atatürk ve milli günlerde bu albümden seçilir" onPress={() => open('albumler')} />
            <ListRow icon="play" title="Video hazırla" subtitle="Konuya göre Reels senaryosu" onPress={() => router.push('/video')} last />
          </>,
        )}
        {group(
          'Geçmiş',
          <ListRow icon="calendar" title="Geçmiş paylaşımlar" subtitle="Facebook ve Instagram'daki eski gönderileriniz: görsel, metin ve hashtagler" onPress={() => router.push('/gecmis')} last />,
        )}
        {group(
          'Reklam',
          <>
            <ListRow icon="sparkle" title="Reklamlar" subtitle="Logolu, ürün kartlı tanıtım afişleri hazırlayın" onPress={() => router.push('/reklamlar')} />
            <ListRow icon="image" title="Reklam görsel istemleri" subtitle="Ürün kartları ve arka planlar: Türkçe istemler" onPress={() => router.push('/reklamlar/istemler')} last />
          </>,
        )}
        {group(
          'Metin',
          <>
            <ListRow icon="sparkle" title="Metin tonu" subtitle="Paylaşım metinlerinin dili ve uzunluğu" onPress={() => open('metin-tonu')} />
            <ListRow icon="share" title="Hashtagler" subtitle="Sabit ve yerel etiketler" onPress={() => open('hashtagler')} last />
          </>,
        )}
      </View>
    </Screen>
  );
}
