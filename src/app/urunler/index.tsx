import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, ListRow, Screen, SegmentedControl, SwitchRow } from '@/components';
import { CAMPAIGNS, loadCampaignsOff, loadProducts, loadSeriesPrefs, PRODUCT_CONFIG, productSourceStatus, saveSeriesPrefs, setCampaignEnabled, type ProductSourceStatus } from '@/features/products/productService';
import { nextCampaignDate } from '@/lib/campaigns';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { glossarySlots, type GlossaryPrefs } from '@/lib/glossary';
import { topicsOf, type ProductEntry } from '@/lib/products';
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
  const [entries, setEntries] = useState<ProductEntry[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [campaignsOff, setCampaignsOff] = useState<string[] | null>(null);
  const [showCampaigns, setShowCampaigns] = useState(false);

  useFocusEffect(
    useCallback(() => {
      loadSeriesPrefs(db).then(setPrefs);
      loadCampaignsOff(db).then(setCampaignsOff);
      loadProducts(db).then((list) => {
        setEntries(list);
        productSourceStatus(db).then(setStatus);
      });
    }, [db]),
  );

  const update = async (next: GlossaryPrefs) => {
    setPrefs(next);
    await saveSeriesPrefs(db, next);
    engine.touch();
  };

  const toggleCampaign = async (id: string, on: boolean) => {
    setCampaignsOff((prev) => (on ? (prev ?? []).filter((x) => x !== id) : [...(prev ?? []), id]));
    await setCampaignEnabled(db, id, on);
    engine.touch();
  };

  const active = entries.filter((e) => !e.hidden);
  const hidden = entries.filter((e) => e.hidden);
  const groups = Object.entries(PRODUCT_CONFIG.groups)
    .map(([id, label]) => ({ id, label, items: active.filter((e) => (PRODUCT_CONFIG.groups[e.product.group] ? e.product.group : 'diger') === id) }))
    .filter((g) => g.items.length > 0);

  const row = (e: ProductEntry, i: number, list: ProductEntry[]) => {
    const p = e.product;
    const alerts = status.get(p.id)?.alerts.length ?? 0;
    const extra = [`${topicsOf(p).length} konu`, p.mandatory ? 'zorunlu' : '', e.origin === 'custom' ? 'sizin eklediğiniz' : e.origin === 'edited' ? 'düzenlendi' : '', alerts ? `${alerts} yeni mevzuat` : '']
      .filter(Boolean)
      .join(' · ');
    return (
      <ListRow
        key={p.id}
        icon={e.origin === 'custom' ? 'plus' : 'info'}
        title={p.name}
        subtitle={extra}
        trailing={alerts ? <Badge label="Kontrol" tone="warning" /> : undefined}
        onPress={() => router.push({ pathname: '/urunler/[id]', params: { id: p.id } })}
        last={i === list.length - 1}
      />
    );
  };
  const alertCount = [...status.values()].filter((s) => s.alerts.length > 0).length;
  const upcoming = prefs ? glossarySlots({ ...prefs, anchor: null }, todayIso(), 30) : [];

  return (
    <Screen title="Sigorta ürünleri" subtitle={`${active.length} ürün paylaşımda${hidden.length ? ` · ${hidden.length} kapalı` : ''}`} hasNativeHeader>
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

        {campaignsOff ? (
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              Dönemsel kampanyalar
            </AppText>
            <AppText variant="caption" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              Yılın belirli dönemlerinde ilgili ürün içeriği takvime kendiliğinden eklenir (ör. kış öncesi kasko, yaz tatili öncesi seyahat sağlık). Metin yine yalnızca ürün bilgileriyle yazılır. Bir kampanyaya dokunarak görsel istemlerini görebilir, görsel, animasyon ya da video üretebilirsiniz.
            </AppText>
            {(() => {
              const today = todayIso();
              const sorted = [...CAMPAIGNS].sort((a, b) => (nextCampaignDate(a, today) < nextCampaignDate(b, today) ? -1 : 1));
              const shown = showCampaigns ? sorted : sorted.slice(0, 3);
              const productName = (id: string) => entries.find((e) => e.product.id === id);
              return (
                <>
                  <Card padded={false}>
                    {shown.map((c, i) => {
                      const e = productName(c.product);
                      const on = !campaignsOff.includes(c.id);
                      return (
                        <SwitchRow
                          key={c.id}
                          title={c.title}
                          subtitle={`${e?.product.short ?? c.product} · ${formatLong(nextCampaignDate(c, today), false)}${e?.hidden ? ' · ürün paylaşım dışı' : ''}`}
                          value={on}
                          onValueChange={(v) => toggleCampaign(c.id, v)}
                          onPress={() => router.push({ pathname: '/kampanya/[id]', params: { id: c.id } })}
                          last={i === shown.length - 1}
                        />
                      );
                    })}
                  </Card>
                  <Button
                    title={showCampaigns ? 'Daha az göster' : `Tüm kampanyalar (${CAMPAIGNS.length})`}
                    variant="ghost"
                    size="small"
                    onPress={() => setShowCampaigns((v) => !v)}
                  />
                </>
              );
            })()}
          </View>
        ) : null}

        {groups.map((g) => (
          <View key={g.id} style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              {g.label}
            </AppText>
            <Card padded={false}>{g.items.map(row)}</Card>
          </View>
        ))}

        <Button title="Ürün ekle" icon="plus" variant="secondary" onPress={() => router.push('/urunler/duzenle')} />
        <AppText variant="caption" color="textSecondary">
          Bir ürünü açıp “Benzerini oluştur” diyerek çeşit ekleyebilirsiniz (ör. Mesleki sorumluluk → Diş hekimi mesleki sorumluluk). Paylaşım yapmak istemediğiniz ürünü ürün sayfasından kapatabilirsiniz.
        </AppText>

        {hidden.length > 0 ? (
          <View style={{ gap: t.spacing.sm }}>
            <Button
              title={showHidden ? 'Paylaşım dışı ürünleri gizle' : `Paylaşım dışı ürünler (${hidden.length})`}
              variant="ghost"
              onPress={() => setShowHidden((v) => !v)}
            />
            {showHidden ? <Card padded={false}>{hidden.map(row)}</Card> : null}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
