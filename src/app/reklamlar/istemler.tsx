import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, IconButton, ListRow, Screen, TextField } from '@/components';
import { adProductInfos, loadAdPrompts, saveAdPrompts, type AdPrompts } from '@/features/ads/adService';
import { loadProducts } from '@/features/products/productService';
import type { AdProductInfo } from '@/lib/ads/ads';
import { BACKGROUND_PRESETS, PRODUCT_AD_SCENES } from '@/lib/ads/scenes';
import { useTheme } from '@/theme';

const MAX_BACKGROUNDS = 10;
const defaultScene = (p: AdProductInfo) => PRODUCT_AD_SCENES[p.id]?.tr ?? `${p.short} ile ilgili, güven veren gerçekçi bir sahne`;

/**
 * Reklam görsel istemleri: ürün kartları ve arka plan seçenekleri Türkçe görünür ve düzenlenir.
 * Görsel modeline İngilizcesi gönderilir (hazır istemlerin çevirisi hazır, düzenlenenler bir kez çevrilip saklanır).
 */
export default function AdPromptsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [prompts, setPrompts] = useState<AdPrompts | null>(null);
  const [products, setProducts] = useState<AdProductInfo[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [bgDrafts, setBgDrafts] = useState<{ name: string; tr: string }[] | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    await loadProducts(db);
    setProducts(adProductInfos());
    const p = await loadAdPrompts(db);
    setPrompts(p);
    setBgDrafts(p.backgrounds ?? BACKGROUND_PRESETS.map(({ name, tr }) => ({ name, tr })));
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!prompts || !bgDrafts) return null;

  const store = async (next: AdPrompts) => {
    setPrompts(next);
    await saveAdPrompts(db, next);
  };

  const openProduct = (p: AdProductInfo) => {
    if (open === p.id) {
      setOpen(null);
      return;
    }
    setOpen(p.id);
    setDraft(prompts.products[p.id] ?? defaultScene(p));
  };

  const saveProduct = async (p: AdProductInfo) => {
    const text = draft.trim();
    const products = { ...prompts.products };
    if (!text || text === defaultScene(p)) delete products[p.id];
    else products[p.id] = text;
    await store({ ...prompts, products });
    setOpen(null);
  };

  const resetProduct = async (p: AdProductInfo) => {
    const products = { ...prompts.products };
    delete products[p.id];
    await store({ ...prompts, products });
    setDraft(defaultScene(p));
  };

  const bgDirty = JSON.stringify(bgDrafts) !== JSON.stringify(prompts.backgrounds ?? BACKGROUND_PRESETS.map(({ name, tr }) => ({ name, tr })));
  const saveBackgrounds = async () => {
    const list = bgDrafts.map((b) => ({ name: b.name.trim(), tr: b.tr.trim() })).filter((b) => b.name && b.tr);
    await store({ ...prompts, backgrounds: list.length ? list : null });
    setBgDrafts(list.length ? list : BACKGROUND_PRESETS.map(({ name, tr }) => ({ name, tr })));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Screen title="Reklam görsel istemleri" subtitle="Türkçe yazın; görsel modeline en doğru biçimde aktarılır" hasNativeHeader>
      <View style={{ gap: t.spacing.xl }}>
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="callout">
            İstemleri Türkçe görür ve yazarsınız. Uygulama arka planda bunları görsel modellerinin en iyi anladığı İngilizceye çevirir; ışık, kompozisyon, kalite ve "görselde yazı olmasın" yönergelerini kendisi ekler.
          </AppText>
          <AppText variant="caption" color="textSecondary">
            Hazır istemlerin çevirisi önceden hazırlanmıştır. Değiştirdiğiniz istem ilk kullanımda bir kez çevrilip saklanır. Metin hizmeti yoksa Türkçesi gönderilir.
          </AppText>
        </Card>

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Ürün kartı görselleri
          </AppText>
          <Card padded={false} style={{ overflow: 'hidden' }}>
            {products.map((p, i) => {
              const custom = !!prompts.products[p.id];
              const last = i === products.length - 1;
              return (
                <View key={p.id}>
                  <ListRow icon="image" title={p.short} subtitle={custom ? `Düzenlendi · ${prompts.products[p.id]}` : defaultScene(p)} onPress={() => openProduct(p)} last={last && open !== p.id} />
                  {open === p.id ? (
                    <View style={{ padding: t.spacing.lg, gap: t.spacing.sm, borderBottomWidth: last ? 0 : 1, borderColor: t.colors.border }}>
                      <TextField label="Kart görselinde ne olsun?" value={draft} onChangeText={setDraft} multiline autoFocus />
                      <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
                        <Button title="Kaydet" size="small" onPress={() => saveProduct(p)} />
                        {custom ? <Button title="Hazır isteme dön" size="small" variant="ghost" onPress={() => resetProduct(p)} /> : null}
                        <Button title="Vazgeç" size="small" variant="ghost" onPress={() => setOpen(null)} />
                      </View>
                      <AppText variant="caption" color="textSecondary">
                        Yeni reklamlarda ve "Ürünü değiştir" ile seçilen kartlarda kullanılır. Mevcut reklamların istemi reklamın kendi ekranından değiştirilir.
                      </AppText>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </View>

        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
            Arka plan seçenekleri
          </AppText>
          <Card style={{ gap: t.spacing.lg }}>
            {bgDrafts.map((b, i) => (
              <View key={i} style={{ gap: t.spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <TextField label="Seçenek adı" value={b.name} onChangeText={(v) => setBgDrafts(bgDrafts.map((x, j) => (j === i ? { ...x, name: v } : x)))} maxLength={30} />
                  </View>
                  <IconButton icon="trash" tone="danger" label="Seçeneği sil" onPress={() => setBgDrafts(bgDrafts.filter((_, j) => j !== i))} />
                </View>
                <TextField label="Arka planda ne olsun?" value={b.tr} onChangeText={(v) => setBgDrafts(bgDrafts.map((x, j) => (j === i ? { ...x, tr: v } : x)))} multiline />
              </View>
            ))}
            {bgDrafts.length < MAX_BACKGROUNDS ? (
              <Button title="Seçenek ekle" size="small" variant="secondary" icon="plus" onPress={() => setBgDrafts([...bgDrafts, { name: '', tr: '' }])} style={{ alignSelf: 'flex-start' }} />
            ) : null}
            <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap', alignItems: 'center' }}>
              <Button title="Kaydet" size="small" disabled={!bgDirty} onPress={saveBackgrounds} />
              {prompts.backgrounds ? (
                <Button
                  title="Hazır listeye dön"
                  size="small"
                  variant="ghost"
                  onPress={async () => {
                    await store({ ...prompts, backgrounds: null });
                    setBgDrafts(BACKGROUND_PRESETS.map(({ name, tr }) => ({ name, tr })));
                  }}
                />
              ) : null}
              {saved ? (
                <AppText variant="caption" color="success">
                  Kaydedildi
                </AppText>
              ) : null}
            </View>
          </Card>
        </View>
      </View>
    </Screen>
  );
}
