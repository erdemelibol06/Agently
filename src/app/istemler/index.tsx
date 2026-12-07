import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Card, ListRow, Screen } from '@/components';
import { loadProducts, PRODUCT_CONFIG } from '@/features/products/productService';
import { promptCount } from '@/lib/productPrompts';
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
        <AppText variant="callout" color="textSecondary">
          Yapay zekâ bir ürünün görselini bu sahne tariflerinden (istemlerden) biriyle çizer; her alternatif farklı bir sahne kullanır. Ürüne dokunup sahne ekleyebilir, silebilir ya da değiştirebilirsiniz.
        </AppText>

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
                  subtitle={`${promptCount(e.product)} istem${e.origin === 'edited' ? ' · düzenlendi' : e.origin === 'custom' ? ' · sizin eklediğiniz' : ''}${e.hidden ? ' · paylaşım dışı' : ''}`}
                  onPress={() => router.push({ pathname: '/istemler/[id]', params: { id: e.product.id } })}
                  last={i === g.items.length - 1}
                />
              ))}
            </Card>
          </View>
        ))}

        <AppText variant="caption" color="textSecondary">
          Özel günlerin sahneleri, Havuz'da o günün içeriği açılıp sağ üstteki ⋯ menüsünden “Gün bilgilerini düzenle” ile değiştirilir. Sözlük terimlerinin görseli, İçerik sekmesindeki Sigorta Sözlüğü'nde terimi açıp düzenlerken değiştirilir.
        </AppText>
      </View>
    </Screen>
  );
}
