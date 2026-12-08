import React, { useCallback, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen, SwitchRow, NotFound } from '@/components';
import { activeTerms, loadTerms } from '@/features/calendar/occurrences';
import { usePoolEngine } from '@/features/pool/PoolContext';
import {
  acknowledgeProductSources,
  deleteUserProduct,
  findEntry,
  loadProducts,
  PRODUCT_CONFIG,
  planProductContent,
  productSourceStatus,
  setProductHidden,
  type ProductSourceStatus,
} from '@/features/products/productService';
import { getScans } from '@/features/sources/sourceService';
import { formatLong, todayIso } from '@/lib/calendar/engine';
import { keyOf } from '@/lib/pool/plan';
import { topicsOf, topicTitle, type ProductEntry, type ProductTopic } from '@/lib/products';
import { useTheme } from '@/theme';

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Ürün ayrıntısı: kaynaklı bilgiler, mevzuat kontrolü, ilgili sözlük terimleri ve içerik hazırlama. */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [entry, setEntry] = useState<ProductEntry | undefined>(() => findEntry(id));
  const product = entry?.product;
  const [status, setStatus] = useState<ProductSourceStatus | null>(null);
  const [lastScan, setLastScan] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [topic, setTopic] = useState<ProductTopic | null>(null);
  const [date, setDate] = useState(new Date());

  const load = useCallback(async () => {
    await Promise.all([loadProducts(db), loadTerms(db)]);
    const e = findEntry(id);
    setEntry(e);
    if (!e) {
      setLoaded(true);
      return;
    }
    const [m, scans] = await Promise.all([productSourceStatus(db, [e.product]), getScans(db)]);
    setStatus(m.get(e.product.id) ?? null);
    const ok = scans.filter((s) => s.ok).map((s) => s.scannedAt).sort();
    setLastScan(ok.length ? ok[ok.length - 1] : null);
    setLoaded(true);
  }, [db, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!entry || !product) return loaded ? <NotFound message="Bu ürün bulunamadı. Silinmiş olabilir." /> : null;

  const toggleHidden = async (share: boolean) => {
    await setProductHidden(db, product.id, !share);
    engine.touch();
    load();
  };

  const remove = () =>
    Alert.alert(
      entry.origin === 'custom' ? 'Ürünü sil' : 'Hazır hâline döndür',
      entry.origin === 'custom'
        ? `${product.name} silinsin mi? Henüz görseli hazırlanmamış planlı içerikleri de kaldırılır.`
        : 'Yaptığınız değişiklikler silinir, ürün uygulamayla gelen bilgilere döner.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: entry.origin === 'custom' ? 'Sil' : 'Döndür',
          style: 'destructive',
          onPress: async () => {
            await deleteUserProduct(db, product.id);
            engine.touch();
            if (entry.origin === 'custom') router.back();
            else load();
          },
        },
      ],
    );
  const topics = topicsOf(product);
  const related = activeTerms().filter((g) => g.source === product.source);

  const prepare = async () => {
    if (!topic) return;
    const iso = toIso(date);
    if (iso < todayIso()) {
      Alert.alert('Tarih geçmiş', 'Bugün ya da ileri bir tarih seçin.');
      return;
    }
    const dayId = await planProductContent(db, product.id, topic, iso);
    const key = keyOf(dayId, iso);
    engine.touch();
    await engine.start(key);
    setTopic(null);
    router.push({ pathname: '/havuz/[key]', params: { key } });
  };

  return (
    <Screen title={product.name} subtitle={product.tagline} hasNativeHeader headerRight={product.mandatory ? <Badge label="Zorunlu" tone="info" /> : undefined}>
      <View style={{ gap: t.spacing.lg }}>
        <Card padded={false}>
          <SwitchRow
            title="Bu ürün için paylaşım yap"
            subtitle={entry.hidden ? 'Kapalı: haftalık seriye girmez, listede “Paylaşım dışı” bölümünde durur.' : 'Açık: haftalık seride sırası gelince takvime eklenir.'}
            value={!entry.hidden}
            onValueChange={toggleHidden}
            last
          />
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">İçerik hazırla</AppText>
          <AppText variant="caption" color="textSecondary">
            Bir konu seçin; 3 görsel ve paylaşım metni seçtiğiniz gün için Havuz'da hazırlanır. Görselde tarih yazmaz.
          </AppText>
          {topics.map((tp) => (
            <View key={tp} style={{ gap: t.spacing.sm }}>
              <Button
                title={topicTitle(PRODUCT_CONFIG, product, tp)}
                variant={topic === tp ? 'primary' : 'secondary'}
                icon="sparkle"
                onPress={() => setTopic(topic === tp ? null : tp)}
              />
              {topic === tp ? (
                <View style={{ gap: t.spacing.sm, paddingHorizontal: t.spacing.xs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <AppText variant="label">Paylaşım günü</AppText>
                    <DateTimePicker
                      value={date}
                      mode="date"
                      display="compact"
                      locale="tr-TR"
                      minimumDate={new Date()}
                      accentColor={t.colors.primary}
                      themeVariant={t.scheme}
                      onChange={(_, d) => d && setDate(d)}
                    />
                  </View>
                  <Button title="Hazırla" onPress={prepare} />
                </View>
              ) : null}
            </View>
          ))}
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">Bilgiler</AppText>
          {topics.map((tp) => (
            <View key={tp} style={{ gap: 4 }}>
              <AppText variant="label">{topicTitle(PRODUCT_CONFIG, product, tp)}</AppText>
              {product.facts
                .filter((f) => f.topic === tp)
                .map((f) => (
                  <AppText key={f.text} variant="callout" color="textSecondary">
                    • {f.text}
                  </AppText>
                ))}
            </View>
          ))}
          <AppText variant="caption" color="textTertiary">
            {entry.origin === 'builtin'
              ? `Kaynak: ${product.source}. Bilgiler en son ${formatLong(PRODUCT_CONFIG.checkedAt)} tarihinde gözden geçirildi; limit, oran ve süre gibi yıllık değişen rakamlar bilerek yazılmadı.`
              : `Kaynak: ${product.source}. Bu bilgiler sizin tarafınızdan ${entry.origin === 'custom' ? 'yazıldı' : 'düzenlendi'}; metinler yalnızca bunlarla hazırlanır.`}
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            <Button title="Düzenle" icon="palette" variant="secondary" flex onPress={() => router.push({ pathname: '/urunler/duzenle', params: { id: product.id } })} />
            <Button title="Benzerini oluştur" icon="plus" variant="secondary" flex onPress={() => router.push({ pathname: '/urunler/duzenle', params: { from: product.id } })} />
          </View>
          {entry.origin !== 'builtin' ? (
            <Button title={entry.origin === 'custom' ? 'Ürünü sil' : 'Hazır hâline döndür'} icon={entry.origin === 'custom' ? 'trash' : 'refresh'} variant="ghost" onPress={remove} />
          ) : null}
        </Card>

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">Mevzuat kontrolü</AppText>
          <AppText variant="caption" color="textSecondary">
            Kaynak güncelleme (TSB genel şartlar, SEDDK yönetmelik, genelge, tebliğ ve duyurular) taramasında bu ürünle ilgili yeni başlıklar burada görünür.
            {lastScan ? ` Son tarama: ${formatLong(lastScan.slice(0, 10))}.` : ' Henüz tarama yapılmadı.'}
          </AppText>
          {status && status.alerts.length > 0 ? (
            <>
              {status.alerts.map((a) => (
                <AppText key={a.url} variant="callout" color="primary" onPress={() => Linking.openURL(a.url)}>
                  {a.title}
                </AppText>
              ))}
              <Button
                title="Kontrol ettim, bilgiler güncel"
                variant="secondary"
                icon="check"
                onPress={async () => {
                  await acknowledgeProductSources(db, product.id);
                  load();
                }}
              />
            </>
          ) : (
            <AppText variant="caption" color="success">
              {status?.scanned ? '✓ Bu ürünle ilgili yeni mevzuat başlığı yok.' : 'Tarama yapınca sonuç burada görünür.'}
            </AppText>
          )}
          <Button title="Kaynakları tara" variant="ghost" icon="refresh" onPress={() => router.push({ pathname: '/ayarlar/[section]', params: { section: 'kaynaklar' } })} />
        </Card>

        {related.length > 0 ? (
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="heading">İlgili sözlük terimleri</AppText>
            <AppText variant="caption" color="textSecondary">
              Aynı genel şartlara dayanan Sigorta Sözlüğü terimleri.
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs }}>
              {related.map((g) => (
                <Button key={g.id} title={g.term} variant="secondary" size="small" onPress={() => router.push({ pathname: '/sozluk/[id]', params: { id: g.id } })} />
              ))}
            </View>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
