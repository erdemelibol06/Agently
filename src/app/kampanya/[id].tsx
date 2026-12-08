import React, { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Card, ListRow, NotFound, Screen, SwitchRow } from '@/components';
import { ProduceCard } from '@/features/pool/ProduceCard';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { CAMPAIGNS, findEntry, loadCampaignsOff, loadProducts, PRODUCT_CONFIG, planCampaign, setCampaignEnabled } from '@/features/products/productService';
import { nextCampaignDate } from '@/lib/campaigns';
import { formatLong, relativeLabel, todayIso } from '@/lib/calendar/engine';
import { promptGroups } from '@/lib/productPrompts';
import { useTheme } from '@/theme';

/** Dönemsel kampanya ayrıntısı: dönem bilgisi, ürünün görsel istemleri, açma/kapama ve Üret kartı. */
export default function CampaignScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [off, setOff] = useState<string[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        await loadProducts(db);
        setOff(await loadCampaignsOff(db));
      })();
    }, [db]),
  );

  const c = CAMPAIGNS.find((x) => x.id === id);
  if (!c) return <NotFound message="Bu kampanya bulunamadı." />;
  if (!off) return null;

  const entry = findEntry(c.product);
  const product = entry?.product;
  const on = !off.includes(c.id);
  const today = todayIso();
  const date = nextCampaignDate(c, today);
  const topicTitle = (PRODUCT_CONFIG.topics[c.topic] ?? '').replace('{short}', product?.short ?? '');
  const groups = product ? promptGroups(product) : null;
  const sceneCount = groups ? groups.general.length + groups.hasar.length + groups.coverages.length : 0;

  const toggle = async (v: boolean) => {
    await setCampaignEnabled(db, c.id, v);
    engine.touch();
    setOff(await loadCampaignsOff(db));
  };

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader>
        <View style={{ gap: t.spacing.xl }}>
          <View style={{ gap: t.spacing.sm }}>
            <Badge label="Dönemsel kampanya" tone="info" />
            <AppText variant="title" accessibilityRole="header">
              {c.title}
            </AppText>
            <AppText color="textSecondary">
              {formatLong(date)} · {relativeLabel({ start: date, end: date }, today)}
            </AppText>
          </View>

          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="label">İçerik</AppText>
            <AppText>
              {product?.short ?? c.product}: {topicTitle}
            </AppText>
            <AppText variant="caption" color="textSecondary">
              Metin yalnızca ürünün bilgi tabanındaki bilgilerle yazılır; kampanya başlığı ve aşağıdaki dönem bilgisi yalnızca girişi döneme bağlar.
            </AppText>
            <AppText variant="label" style={{ marginTop: t.spacing.xs }}>
              Dönem bilgisi (yapay zekâya verilen)
            </AppText>
            <AppText variant="callout" color="textSecondary">
              {c.context}
            </AppText>
          </Card>

          <Card padded={false}>
            <SwitchRow
              title="Bu kampanyayı takvime ekle"
              subtitle={on ? 'Açık · her yıl bu tarihte içerik hazırlanır' : 'Kapalı · takvime eklenmez'}
              value={on}
              onValueChange={toggle}
              last
            />
          </Card>

          {product ? (
            <Card padded={false}>
              <ListRow
                icon="image"
                title="Görsel istemleri"
                subtitle={`${product.short}: ${sceneCount} sahne · görüntüleyin, düzenleyin`}
                onPress={() => router.push({ pathname: '/istemler/[id]', params: { id: product.id } })}
              />
              <ListRow
                icon="info"
                title="Ürün bilgileri"
                subtitle="Metnin dayandığı bilgi tabanı ve kaynak"
                onPress={() => router.push({ pathname: '/urunler/[id]', params: { id: product.id } })}
                last
              />
            </Card>
          ) : null}

          {on && product && !entry?.hidden ? (
            <ProduceCard
              resolve={async () => {
                const o = await planCampaign(db, c.id);
                if (!o) Alert.alert('Üretilemedi', 'Kampanya kapalı ya da ürünü paylaşım dışı.');
                else engine.touch();
                return o;
              }}
            />
          ) : (
            <AppText variant="caption" color="textSecondary">
              {entry?.hidden
                ? 'Bu kampanyanın ürünü paylaşım dışı. Üretmek için önce Sigorta ürünleri ekranından ürünü açın.'
                : 'Görsel, animasyon ya da video üretmek için önce kampanyayı açın.'}
            </AppText>
          )}
        </View>
      </Screen>
    </>
  );
}
