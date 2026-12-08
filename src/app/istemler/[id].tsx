import React, { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, IconButton, Screen, TextField, NotFound } from '@/components';
import { builtinProduct, findProduct, loadProducts, saveUserProduct } from '@/features/products/productService';
import { applyPromptGroups, MAX_PROMPTS, PROMPT_GROUP_INFO, promptGroups, promptProblems, samePrompts, type PromptGroups } from '@/lib/productPrompts';
import type { Product } from '@/lib/products';
import { useTheme } from '@/theme';

/** Bir sigorta ürününün görsel istemleri: genel, hasar anı ve teminat sahneleri. */
export default function ProductPromptsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [product, setProduct] = useState<Product | null>(null);
  const [draft, setDraft] = useState<PromptGroups | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    loadProducts(db).then(() => {
      const p = findProduct(id) ?? null;
      setProduct(p);
      setDraft(p ? promptGroups(p) : null);
      setLoaded(true);
    });
  }, [db, id]);

  const builtin = builtinProduct(id);
  const original = useMemo(() => (product ? promptGroups(product) : null), [product]);
  const dirty = !!draft && !!original && !samePrompts(draft, original);
  const differsFromBuiltin = !!builtin && !!original && !samePrompts(original, promptGroups(builtin));

  if (!product || !draft) {
    if (loaded) return <NotFound message="Ürün bulunamadı." />;
    return (
      <Screen hasNativeHeader>
        <AppText color="textSecondary">Yükleniyor…</AppText>
      </Screen>
    );
  }

  const save = async (next: PromptGroups) => {
    const problems = promptProblems(next);
    setErrors(problems);
    if (problems.length > 0) return;
    setSaving(true);
    try {
      const updated = applyPromptGroups(product, next);
      await saveUserProduct(db, updated);
      setProduct(updated);
      setDraft(promptGroups(updated));
    } finally {
      setSaving(false);
    }
  };

  const resetToBuiltin = () =>
    Alert.alert('Hazır istemlere dönülsün mü?', 'Bu ürün için eklediğiniz ya da değiştirdiğiniz sahneler silinir; ürün bilgileri değişmez.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Hazırlara dön', onPress: () => builtin && save(promptGroups(builtin)) },
    ]);

  const listCard = (key: 'general' | 'hasar') => {
    const list = draft[key];
    const info = PROMPT_GROUP_INFO[key];
    const set = (next: string[]) => setDraft({ ...draft, [key]: next });
    return (
      <Card style={{ gap: t.spacing.md }}>
        <View style={{ gap: t.spacing.xs }}>
          <AppText variant="heading">
            {info.title} · {list.length}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {info.usage}
          </AppText>
        </View>
        {list.length === 0 ? (
          <AppText variant="caption" color="textSecondary">
            {key === 'hasar' ? 'Hasar anı sahnesi yok; bu konuda teminat ve genel sahneler kullanılır.' : 'Sahne yok.'}
          </AppText>
        ) : null}
        {list.map((scene, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.sm }}>
            <View style={{ flex: 1 }}>
              <TextField label={key === 'general' && i === 0 ? '1. sahne (ana sahne)' : `${i + 1}. sahne`} multiline value={scene} onChangeText={(text) => set(list.map((s, j) => (j === i ? text : s)))} />
            </View>
            <View style={{ paddingTop: 26 }}>
              <IconButton icon="close" label={`${info.title}: ${i + 1}. sahneyi sil`} size={36} onPress={() => set(list.filter((_, j) => j !== i))} />
            </View>
          </View>
        ))}
        {list.length < MAX_PROMPTS ? <Button title="Sahne ekle" icon="plus" size="small" variant="ghost" onPress={() => set([...list, ''])} /> : null}
      </Card>
    );
  };

  const cov = draft.coverages;
  const setCov = (next: PromptGroups['coverages']) => setDraft({ ...draft, coverages: next });

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen
        title={product.name}
        subtitle="Görsel istemleri"
        hasNativeHeader
        footer={dirty ? <Button title="Kaydet" loading={saving} onPress={() => save(draft)} /> : undefined}
      >
        <View style={{ gap: t.spacing.lg }}>
          <AppText variant="caption" color="textSecondary">
            Sahneyi İngilizce yazarsanız sonuç daha isabetli olur. İnsanları arkadan ya da uzaktan anlatın; müşteri bilgisi, marka ve plaka yazmayın. Gerçekçi fotoğraf, ışık ve yazısız görsel kuralları otomatik eklenir.
          </AppText>

          {listCard('general')}

          <Card style={{ gap: t.spacing.md }}>
            <View style={{ gap: t.spacing.xs }}>
              <AppText variant="heading">
                {PROMPT_GROUP_INFO.coverages.title} · {cov.length}
              </AppText>
              <AppText variant="caption" color="textSecondary">
                {PROMPT_GROUP_INFO.coverages.usage}
              </AppText>
            </View>
            {cov.map((c, i) => (
              <View key={i} style={{ gap: t.spacing.sm, paddingTop: i === 0 ? 0 : t.spacing.sm, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.colors.border }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <TextField label="Teminat" value={c.name} placeholder="ör. Cam kırılması" onChangeText={(name) => setCov(cov.map((x, j) => (j === i ? { ...x, name } : x)))} />
                  </View>
                  <View style={{ paddingTop: 26 }}>
                    <IconButton icon="close" label={`${c.name || `${i + 1}. teminat`} sahnesini sil`} size={36} onPress={() => setCov(cov.filter((_, j) => j !== i))} />
                  </View>
                </View>
                <TextField label="Görselde ne olsun?" multiline value={c.scene} onChangeText={(scene) => setCov(cov.map((x, j) => (j === i ? { ...x, scene } : x)))} />
              </View>
            ))}
            {cov.length < MAX_PROMPTS ? <Button title="Teminat sahnesi ekle" icon="plus" size="small" variant="ghost" onPress={() => setCov([...cov, { name: '', scene: '' }])} /> : null}
          </Card>

          {listCard('hasar')}

          {errors.length > 0 ? (
            <View style={{ gap: 2 }}>
              {errors.map((e) => (
                <AppText key={e} variant="caption" color="danger">
                  {e}
                </AppText>
              ))}
            </View>
          ) : null}

          {differsFromBuiltin && !dirty ? <Button title="Hazır istemlere dön" variant="secondary" onPress={resetToBuiltin} /> : null}
          {dirty ? <Button title="Değişiklikleri geri al" variant="ghost" onPress={() => original && (setDraft(original), setErrors([]))} /> : null}
          <Button title="Ürün bilgilerini aç" variant="ghost" onPress={() => router.push({ pathname: '/urunler/[id]', params: { id: product.id } })} />
        </View>
      </Screen>
    </>
  );
}
