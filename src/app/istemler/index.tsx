import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, ListRow, Screen } from '@/components';
import { loadProducts, PRODUCT_CONFIG } from '@/features/products/productService';
import { promptGroups } from '@/lib/productPrompts';
import type { ProductEntry } from '@/lib/products';
import { useTheme } from '@/theme';

/** İçerik > Görsel istemleri: her sigorta ürününün görselleri hangi sahne tariflerinden üretiliyor. */
export default function PromptsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [entries, setEntries] = useState<ProductEntry[]>([]);

  useFocusEffect(
    useCallback(() => {
      loadProducts(db).then(setEntries);
    }, [db]),
  );

  const groups = Object.entries(PRODUCT_CONFIG.groups)
    .map(([id, label]) => ({ id, label, items: entries.filter((e) => (PRODUCT_CONFIG.groups[e.product.group] ? e.product.group : 'diger') === id) }))
    .filter((g) => g.items.length > 0);

  return (
    <Screen title="Görsel istemleri" subtitle={`${entries.length} sigorta ürünü`} hasNativeHeader>
      <View style={{ gap: t.spacing.xl }}>
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="label">Görsel istemi nedir?</AppText>
          <AppText variant="callout" color="textSecondary">
            Yapay zekâya “bu fotoğrafı çiz” diye verilen kısa sahne tarifidir. Örneğin kasko paylaşımı için: “yağmurlu bir akşam park hâlindeki bir araç, arkadan görünen sahibi”.
          </AppText>
          <AppText variant="callout" color="textSecondary">
            1. Bir ürün seçin.{'\n'}2. Hangi paylaşımda hangi sahnelerin kullanıldığını görün.{'\n'}3. Sahneye dokunup değiştirin ya da yeni sahne ekleyin, sonra Kaydet.
          </AppText>
        </Card>

        {groups.map((g) => (
          <View key={g.id} style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              {g.label}
            </AppText>
            <Card padded={false} style={{ overflow: 'hidden' }}>
              {g.items.map((e, i) => (
                <ListRow
                  key={e.product.id}
                  icon="sparkle"
                  title={e.product.name}
                  subtitle={`${(() => {
                    const g = promptGroups(e.product);
                    return [`${g.general.length} genel`, g.coverages.length ? `${g.coverages.length} teminat` : '', g.hasar.length ? `${g.hasar.length} hasar` : ''].filter(Boolean).join(' · ');
                  })()} sahne${e.origin === 'edited' ? ' · düzenlendi' : e.origin === 'custom' ? ' · sizin eklediğiniz' : ''}${e.hidden ? ' · paylaşım dışı' : ''}`}
                  onPress={() => router.push({ pathname: '/istemler/[id]', params: { id: e.product.id } })}
                  last={i === g.items.length - 1}
                />
              ))}
            </Card>
          </View>
        ))}

        <AppText variant="caption" color="textSecondary">
          Özel günlerin sahneleri İçerik › Önemli günler bölümünde güne dokunarak değiştirilir. Sözlük terimlerinin görseli, İçerik sekmesindeki Sigorta Sözlüğü'nde terimi açıp düzenlerken değiştirilir.
        </AppText>
      </View>
    </Screen>
  );
}
