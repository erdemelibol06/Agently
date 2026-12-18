import React, { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, IconButton, Screen, SwitchRow, TextField } from '@/components';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { builtinProduct, findEntry, loadProducts, PRODUCT_CONFIG, saveUserProduct } from '@/features/products/productService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { cleanProduct, matchFor, newProductId, productProblems, TOPIC_ORDER, type CoverageScene, type Product, type ProductTopic } from '@/lib/products';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

const TOPIC_LABELS: Record<ProductTopic, string> = {
  nedir: 'Nedir?',
  kapsam: 'Neleri kapsar?',
  kimler: 'Kimler için?',
  hasar: 'Hasar anında ne yapmalı?',
  ipucu: 'Bilmeniz gerekenler',
};

const EMPTY: Product = {
  id: '',
  name: '',
  short: '',
  group: 'diger',
  mandatory: false,
  source: '',
  match: '',
  tagline: '',
  tags: [],
  visual: { scene: '', stock: '' },
  facts: [{ topic: 'nedir', text: '' }],
};

/**
 * Ürün ekleme / düzenleme. ?id= düzenler (hazır ürünse kendi kopyanız kaydedilir),
 * ?from= seçilen ürünü örnek alarak yeni bir çeşit oluşturur, ikisi de yoksa boş ürün.
 */
export default function ProductEditScreen() {
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [draft, setDraft] = useState<Product | null>(null);
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      await loadProducts(db);
      const base = findEntry(id ?? from ?? '')?.product;
      let p: Product;
      if (id && base) p = structuredClone(base);
      else if (from && base) p = { ...structuredClone(base), id: '', name: `${base.name} (yeni çeşit)`, match: '' };
      else p = structuredClone(EMPTY);
      setDraft(p);
      setTagsText(p.tags.map((x) => `#${x}`).join(' '));
    })();
  }, [db, id, from]);

  if (!draft) return null;

  const set = (patch: Partial<Product>) => setDraft({ ...draft, ...patch });
  const setFact = (index: number, text: string) => set({ facts: draft.facts.map((f, i) => (i === index ? { ...f, text } : f)) });
  const addFact = (topic: ProductTopic) => set({ facts: [...draft.facts, { topic, text: '' }] });
  const removeFact = (index: number) => set({ facts: draft.facts.filter((_, i) => i !== index) });
  const coverages = draft.visual.coverages ?? [];
  const setCoverages = (list: CoverageScene[]) => set({ visual: { ...draft.visual, coverages: list } });
  // Sahne değişince stok kelimeleri kayıtta sahneden yeniden çıkarılır.
  const setCoverage = (index: number, patch: Partial<CoverageScene>) =>
    setCoverages(coverages.map((c, i) => (i === index ? { ...c, ...patch, ...(patch.scene !== undefined ? { stock: '' } : {}) } : c)));
  const addCoverage = () => setCoverages([...coverages, { name: '', scene: '', stock: '' }]);
  const removeCoverage = (index: number) => setCoverages(coverages.filter((_, i) => i !== index));

  const isBuiltin = !!id && !!builtinProduct(id);
  const title = id ? 'Ürünü düzenle' : from ? 'Benzer ürün oluştur' : 'Ürün ekle';

  const save = async () => {
    const tags = tagsText.split(/[\s,]+/).filter(Boolean);
    const p = cleanProduct({
      ...draft,
      id: draft.id || newProductId(draft.name),
      tags,
      // Yeni çeşitte mevzuat eşleşmesi kısa addan çıkarılır (örnek ürününkinden değil).
      match: draft.match || matchFor(draft.short),
    });
    const problems = productProblems(p);
    if (problems.length) {
      Alert.alert('Eksik bilgi', problems.join('\n'));
      return;
    }
    const banned = findBannedPhrases([p.name, p.tagline, ...p.facts.map((f) => f.text), ...(p.visual.coverages ?? []).map((c) => c.name)].join(' '));
    if (banned.length) {
      Alert.alert('İfadeyi değiştirin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
      return;
    }
    setSaving(true);
    try {
      await saveUserProduct(db, p);
      engine.touch();
      if (id) goBack();
      else router.replace({ pathname: '/urunler/[id]', params: { id: p.id } });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title={title} subtitle={isBuiltin ? 'Değişiklikler sizin kopyanıza kaydedilir; istediğinizde hazır hâline döndürebilirsiniz.' : undefined} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <TextField label="Ürün adı" required value={draft.name} onChangeText={(name) => set({ name })} placeholder="ör. Diş Hekimi Mesleki Sorumluluk Sigortası" />
          <TextField
            label="Kısa ad"
            required
            hint="Görsel başlıklarında kullanılır."
            value={draft.short}
            onChangeText={(short) => set({ short })}
            placeholder="ör. Diş hekimi sorumluluk sigortası"
          />
          <TextField label="Görsel alt yazısı" value={draft.tagline} onChangeText={(tagline) => set({ tagline })} placeholder="ör. Mesleğinizi güvenle yapın" />
          <View style={{ gap: t.spacing.xs }}>
            <AppText variant="label">Grup</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.xs }}>
              {Object.entries(PRODUCT_CONFIG.groups).map(([g, label]) => (
                <Button key={g} title={label} size="small" variant={draft.group === g ? 'primary' : 'secondary'} onPress={() => set({ group: g })} />
              ))}
            </View>
          </View>
        </Card>

        <Card padded={false}>
          <SwitchRow title="Zorunlu sigorta" subtitle="Ürün sayfasında “Zorunlu” olarak işaretlenir." value={draft.mandatory} onValueChange={(mandatory) => set({ mandatory })} last />
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">Bilgiler</AppText>
          <AppText variant="caption" color="textSecondary">
            Paylaşım metinleri yalnızca buraya yazdığınız bilgilerle hazırlanır. Her konu için kısa ve doğru cümleler yazın; yıllık değişen limit ve oranları yazmamanız önerilir.
          </AppText>
          {TOPIC_ORDER.map((topic) => (
            <View key={topic} style={{ gap: t.spacing.sm }}>
              <AppText variant="label">{TOPIC_LABELS[topic]}</AppText>
              {draft.facts.map((f, i) =>
                f.topic === topic ? (
                  <View key={i} style={{ flexDirection: 'row', gap: t.spacing.sm, alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <TextField label={`${TOPIC_LABELS[topic]} bilgisi`} multiline value={f.text} onChangeText={(text) => setFact(i, text)} />
                    </View>
                    <View style={{ paddingTop: 26 }}>
                      <IconButton icon="close" label="Bilgiyi sil" size={36} onPress={() => removeFact(i)} />
                    </View>
                  </View>
                ) : null,
              )}
              <Button title="Bilgi ekle" icon="plus" size="small" variant="ghost" onPress={() => addFact(topic)} />
            </View>
          ))}
          <TextField
            label="Kaynak"
            hint="Bilgilerin dayandığı genel şart ya da kanun. Paylaşım metnine yazılmaz."
            value={draft.source}
            onChangeText={(source) => set({ source })}
            placeholder="ör. Sorumluluk Sigortaları Genel Şartları"
          />
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">Görsel ve etiketler</AppText>
          <TextField
            label="Görselde ne olsun?"
            required
            multiline
            hint="Kısa bir sahne tarifi. İngilizce yazılırsa görsel modelleri daha doğru sonuç verir."
            value={draft.visual.scene}
            onChangeText={(scene) => set({ visual: { ...draft.visual, scene, stock: '' } })}
            placeholder="ör. a dentist seen from behind in a bright modern dental clinic"
          />
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Teminat sahneleri</AppText>
            <AppText variant="caption" color="textSecondary">
              Her teminat için bir hasar anı yazın (ör. Yangın: dumanı tüten bir mutfak). En az iki teminat sahnesi varsa "Neleri kapsar?" görselleri bunlarla sırayla hazırlanır; diğer konularda üstteki sahneyle karışık kullanılır. Görsellerde kimse yaralı gösterilmez. Teminat adı yalnızca uygulamada görünür, paylaşım metnine yazılmaz.
            </AppText>
            {coverages.map((c, i) => (
              <View key={i} style={{ gap: t.spacing.sm, padding: t.spacing.md, borderRadius: t.radius.md, borderWidth: 1, borderColor: t.colors.border }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <TextField label={`${i + 1}. teminat`} value={c.name} onChangeText={(name) => setCoverage(i, { name })} placeholder="ör. Yangın" />
                  </View>
                  <View style={{ paddingTop: 26 }}>
                    <IconButton icon="close" label="Teminat sahnesini sil" size={36} onPress={() => removeCoverage(i)} />
                  </View>
                </View>
                <TextField
                  label="Görselde ne olsun?"
                  multiline
                  value={c.scene}
                  onChangeText={(scene) => setCoverage(i, { scene })}
                  placeholder="ör. a dental clinic after a burst pipe, water on the floor around the dental chair"
                />
              </View>
            ))}
            <Button title="Teminat sahnesi ekle" icon="plus" size="small" variant="ghost" onPress={addCoverage} />
          </View>
          <TextField label="Hashtagler" value={tagsText} onChangeText={setTagsText} placeholder="#DişHekimi #MeslekiSorumluluk" autoCapitalize="none" />
        </Card>

        <Button title="Kaydet" icon="check" loading={saving} onPress={save} />
      </View>
    </Screen>
  );
}
