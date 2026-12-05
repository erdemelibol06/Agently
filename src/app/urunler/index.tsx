import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Card, ListRow, Screen, SegmentedControl, SwitchRow } from '@/components';
import { loadSeriesPrefs, PRODUCT_CONFIG, PRODUCTS, productSourceStatus, saveSeriesPrefs, type ProductSourceStatus } from '@/features/products/productService';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { glossarySlots, type GlossaryPrefs } from '@/lib/glossary';
import { topicsOf } from '@/lib/products';
import { useTheme } from '@/theme';

const WEEKDAYS = [
  { value: 1, label: 'Pzt' },
  { value: 2, label: 'Sal' },
  { value: 3, label: 'Çar' },
  { value: 4, label: 'Per' },
  { value: 5, label: 'Cum' },
  { value: 6, label: 'Cmt' },
  { value: 0, label: 'Paz' },
];

/** Sigorta ürünleri: ürün bazlı bilgilendirici içerikler ve haftalık seri. */
export default function ProductsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [prefs, setPrefs] = useState<GlossaryPrefs | null>(null);
  const [status, setStatus] = useState<Map<string, ProductSourceStatus>>(new Map());

  useFocusEffect(
    useCallback(() => {
      loadSeriesPrefs(db).then(setPrefs);
      productSourceStatus(db).then(setStatus);
    }, [db]),
  );

  const update = async (next: GlossaryPrefs) => {
    setPrefs(next);
    await saveSeriesPrefs(db, next);
    engine.touch();
  };

  const groups = Object.entries(PRODUCT_CONFIG.groups)
    .map(([id, label]) => ({ id, label, items: PRODUCTS.filter((p) => p.group === id) }))
    .filter((g) => g.items.length > 0);
  const alertCount = [...status.values()].filter((s) => s.alerts.length > 0).length;
  const upcoming = prefs ? glossarySlots({ ...prefs, anchor: null }, todayIso(), 30) : [];

  return (
    <Screen title="Sigorta ürünleri" subtitle={`${PRODUCTS.length} ürün için bilgilendirici içerikler`} hasNativeHeader>
      <View style={{ gap: t.spacing.xl }}>
        <AppText variant="callout" color="textSecondary">
          Her ürünün bilgileri ilgili genel şart ya da kanuna dayanır. Metinler yalnızca bu bilgilerle yazılır, paylaşımdan önce kaynağa göre kontrol edilir. Kaynak güncellemesinde (TSB, SEDDK) ürünle ilgili yeni mevzuat çıkarsa ürün işaretlenir.
        </AppText>

        {alertCount > 0 ? (
          <Card style={{ gap: 4, backgroundColor: t.colors.warningSoft }}>
            <AppText variant="label">Mevzuat kontrolü bekleyen {alertCount} ürün var</AppText>
            <AppText variant="caption" color="textSecondary">
              İşaretli ürünleri açıp yeni başlıkları inceleyin, bilgiler güncelse “Kontrol ettim” deyin.
            </AppText>
          </Card>
        ) : null}

        {prefs ? (
          <View style={{ gap: t.spacing.sm }}>
            <Card padded={false}>
              <SwitchRow
                title="Haftalık ürün serisi"
                subtitle="Her hafta sıradaki ürün içeriği takvime eklenir; görselleri Havuz'da onayınızı bekler."
                value={prefs.enabled}
                onValueChange={(v) => update({ ...prefs, enabled: v })}
                last
              />
            </Card>
            {prefs.enabled ? (
              <>
                <SegmentedControl options={WEEKDAYS} value={prefs.weekday} onChange={(v) => update({ ...prefs, weekday: v })} accessibilityLabel="Seri günü" />
                <AppText variant="caption" color="textSecondary">
                  Önümüzdeki 30 gün: {upcoming.map((d) => formatLong(d)).join(', ') || '—'}
                </AppText>
              </>
            ) : null}
          </View>
        ) : null}

        {groups.map((g) => (
          <View key={g.id} style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              {g.label}
            </AppText>
            <Card padded={false}>
              {g.items.map((p, i) => {
                const alerts = status.get(p.id)?.alerts.length ?? 0;
                return (
                  <ListRow
                    key={p.id}
                    icon="info"
                    title={p.name}
                    subtitle={`${topicsOf(p).length} konu${p.mandatory ? ' · zorunlu' : ''}${alerts ? ` · ${alerts} yeni mevzuat` : ''}`}
                    trailing={alerts ? <Badge label="Kontrol" tone="warning" /> : undefined}
                    onPress={() => router.push({ pathname: '/urunler/[id]', params: { id: p.id } })}
                    last={i === g.items.length - 1}
                  />
                );
              })}
            </Card>
          </View>
        ))}
      </View>
    </Screen>
  );
}
