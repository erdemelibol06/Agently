import React, { useCallback, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, Icon, ListRow, Screen, showActionMenu } from '@/components';
import { AdCanvas } from '@/features/ads/AdCanvas';
import { createAd, deleteAd, duplicateAd, listAds, type AdRecord } from '@/features/ads/adService';
import { loadProducts } from '@/features/products/productService';
import { loadBrand } from '@/features/templates/useBrand';
import type { Brand } from '@/features/templates/PostCanvas';
import { useTheme } from '@/theme';

/** İçerik > Reklamlar: tanıtım görselleri (ürün kartlı afiş). */
export default function AdsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [ads, setAds] = useState<AdRecord[] | null>(null);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [list, b] = await Promise.all([listAds(db), loadBrand(db)]);
    setAds(list);
    setBrand(b);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const create = async () => {
    setBusy(true);
    try {
      await loadProducts(db);
      const id = await createAd(db);
      router.push({ pathname: '/reklamlar/[id]', params: { id: String(id), yeni: '1' } });
    } finally {
      setBusy(false);
    }
  };

  const menu = (ad: AdRecord) =>
    showActionMenu(ad.design.headline || 'Reklam', [
      { label: 'Düzenle', onPress: () => router.push({ pathname: '/reklamlar/[id]', params: { id: String(ad.id) } }) },
      {
        label: 'Kopyasını oluştur',
        onPress: async () => {
          await duplicateAd(db, ad.id);
          load();
        },
      },
      {
        label: 'Sil',
        destructive: true,
        onPress: async () => {
          await deleteAd(db, ad.id);
          load();
        },
      },
    ]);

  const colW = (width - t.spacing.lg * 2 - t.spacing.md) / 2;

  return (
    <Screen title="Reklamlar" subtitle="Ürünlerinizi tanıtan afiş görselleri" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="callout">
            Logonuz, başlığınız, ürün kartları ve "teklif alın" çağrısıyla tanıtım görseli hazırlayın. Arka plan ve kart görsellerini yapay zekâ çizer; yazıları uygulama kusursuz Türkçeyle basar.
          </AppText>
          <Button title="Yeni reklam" icon="plus" loading={busy} onPress={create} />
        </Card>

        <Card padded={false} style={{ overflow: 'hidden' }}>
          <ListRow icon="sparkle" title="Reklam görsel istemleri" subtitle="Ürün kartları ve arka planlar için Türkçe istemler" onPress={() => router.push('/reklamlar/istemler')} last />
        </Card>

        {ads && brand ? (
          ads.length === 0 ? (
            <EmptyState icon="image" title="Henüz reklam yok" message="Yeni reklam ile örnek bir tasarımla başlayın; her şeyi değiştirebilirsiniz." />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.md }}>
              {ads.map((ad) => (
                <Pressable
                  key={ad.id}
                  onPress={() => router.push({ pathname: '/reklamlar/[id]', params: { id: String(ad.id) } })}
                  onLongPress={() => menu(ad)}
                  accessibilityRole="button"
                  accessibilityLabel={`${ad.design.headline}, düzenle`}
                  style={{ width: colW, gap: t.spacing.xs }}
                >
                  <View style={{ borderRadius: t.radius.md, overflow: 'hidden', borderWidth: 1, borderColor: t.colors.border }}>
                    <AdCanvas width={colW - 2} design={ad.design} brand={brand} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.xs }}>
                    <AppText variant="label" numberOfLines={1} style={{ flex: 1 }}>
                      {ad.design.headline || 'Reklam'}
                    </AppText>
                    <Pressable onPress={() => menu(ad)} hitSlop={10} accessibilityLabel="Seçenekler">
                      <Icon name="more" size={18} color={t.colors.textSecondary} />
                    </Pressable>
                  </View>
                  <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                    {ad.design.cards.map((c) => c.title).join(' · ')}
                  </AppText>
                </Pressable>
              ))}
            </View>
          )
        ) : null}
      </View>
    </Screen>
  );
}
