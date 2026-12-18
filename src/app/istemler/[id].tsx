import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Icon, IconButton, Screen, TextField, NotFound } from '@/components';
import { builtinProduct, findProduct, loadProducts, PRODUCT_CONFIG, saveUserProduct } from '@/features/products/productService';
import { loadSceneTr, translateScenes } from '@/features/products/promptTranslate';
import { applyPromptGroups, looksTurkish, MAX_PROMPTS, promptGroups, promptProblems, samePrompts, type PromptGroups } from '@/lib/productPrompts';
import { topicsOf, type Product, type ProductTopic } from '@/lib/products';
import { useTheme } from '@/theme';

type GroupKey = 'general' | 'coverages' | 'hasar';

/** Hangi paylaşım konusunda hangi sahne listesi kullanılır (sade anlatım). */
const GROUP_TOPICS: Record<GroupKey, ProductTopic[]> = { general: ['nedir', 'kimler', 'ipucu'], coverages: ['kapsam', 'nedir', 'kimler', 'ipucu'], hasar: ['hasar'] };
const GROUP_TEXT: Record<GroupKey, { title: string; what: string; empty: string }> = {
  general: {
    title: 'Genel sahneler',
    what: 'Ürünü genel olarak anlatan fotoğraflar. İlk sahne (ana sahne) tanıtım paylaşımlarında teminat sahneleriyle birlikte kullanılır. Diğer sahneler yalnızca üründe en az 3 teminat sahnesi yoksa (ör. hayat, BES) devreye girer.',
    empty: 'Sahne yok. En az bir genel sahne gerekir.',
  },
  coverages: {
    title: 'Teminat sahneleri',
    what: 'Her teminat için bir fotoğraf: teminatın adı ve görselde ne olacağı. "Neleri kapsar?" paylaşımında sırayla kullanılır; tanıtım ve ipucu paylaşımlarında da ana sahneyle birlikte kullanılır. Böylece her görsel bir teminatı anlatır.',
    empty: 'Teminat sahnesi yok; bu konuda genel sahneler kullanılır.',
  },
  hasar: {
    title: 'Hasar anı sahneleri',
    what: 'Hasar anını ve sonrasını anlatan fotoğraflar (ör. kaza sonrası yardım çağırmak).',
    empty: 'Hasar anı sahnesi yok; bu konuda teminat sahneleri kullanılır.',
  },
};

interface SceneProps {
  index: number;
  scene: string;
  name?: string;
  tr?: string;
  showTr: boolean;
  main: boolean;
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  onDelete: () => void;
  onChange: (scene: string) => void;
  onName?: (name: string) => void;
}

/** Tek sahne: okurken sade kart, düzenlerken yazı alanı. */
function SceneItem({ index, scene, name, tr, showTr, main, editing, onEdit, onDone, onDelete, onChange, onName }: SceneProps) {
  const t = useTheme();
  const label = name !== undefined ? name.trim() || `${index + 1}. teminat` : `${index + 1}. sahne`;
  if (editing) {
    return (
      <View style={{ gap: t.spacing.sm, padding: t.spacing.md, borderRadius: t.radius.md, borderWidth: 1, borderColor: t.colors.primary }}>
        {onName ? <TextField label="Teminatın adı" value={name ?? ''} placeholder="ör. Cam kırılması" onChangeText={onName} /> : null}
        <TextField
          label={name !== undefined ? 'Görselde ne olsun?' : main ? `${index + 1}. sahne (en çok kullanılan)` : `${index + 1}. sahne`}
          multiline
          value={scene}
          placeholder="ör. bir aile arkadan görünüyor, yağmurlu bir akşam evlerinin önünde duruyor"
          onChangeText={onChange}
          autoFocus={!scene}
        />
        <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
          <Button title="Tamam" size="small" onPress={onDone} />
          <Button title="Sil" size="small" variant="ghost" icon="trash" onPress={onDelete} />
        </View>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onEdit}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${tr ?? scene}. Düzenlemek için dokunun`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: t.spacing.md,
        padding: t.spacing.md,
        borderRadius: t.radius.md,
        backgroundColor: t.colors.surfaceMuted,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm, flexWrap: 'wrap' }}>
          <AppText variant="caption" style={{ fontFamily: t.fonts.semibold }}>
            {label}
          </AppText>
          {main ? <Badge label="En çok kullanılan" tone="info" /> : null}
        </View>
        {showTr && tr ? (
          <>
            <AppText variant="callout">{tr}</AppText>
            <AppText variant="caption" color="textTertiary" numberOfLines={2}>
              {scene}
            </AppText>
          </>
        ) : (
          <AppText variant="callout" numberOfLines={4}>
            {scene || '(boş)'}
          </AppText>
        )}
      </View>
      <Icon name="palette" size={18} color={t.colors.textTertiary} strokeWidth={2} />
    </Pressable>
  );
}

/** Bir sigorta ürününün görsel istemleri: hangi paylaşımda hangi sahneler, sade kartlarla. */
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
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<GroupKey>>(() => new Set(['general']));
  const [tr, setTr] = useState<Record<string, string>>({});
  const [showTr, setShowTr] = useState(false);
  const [trBusy, setTrBusy] = useState(false);
  const [showTips, setShowTips] = useState(false);

  useEffect(() => {
    loadProducts(db).then(() => {
      const p = findProduct(id) ?? null;
      setProduct(p);
      setDraft(p ? promptGroups(p) : null);
      setLoaded(true);
    });
    loadSceneTr(db).then(setTr);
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

  const topics = topicsOf(product);
  const topicTitle = (k: ProductTopic) => (PRODUCT_CONFIG.topics[k] ?? k).replace('{short}', product.short);
  const allScenes = [...draft.general, ...draft.hasar, ...draft.coverages.map((c) => c.scene)];
  const needsTr = allScenes.some((s) => s.trim() && !looksTurkish(s));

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
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  const toggleTr = async () => {
    if (showTr) return setShowTr(false);
    setTrBusy(true);
    try {
      setTr(await translateScenes(db, allScenes));
      setShowTr(true);
    } catch (e) {
      Alert.alert('Türkçesi gösterilemedi', (e as Error).message);
    } finally {
      setTrBusy(false);
    }
  };

  const resetToBuiltin = () =>
    Alert.alert('Hazır sahnelere dönülsün mü?', 'Bu ürün için eklediğiniz ya da değiştirdiğiniz sahneler silinir; ürün bilgileri değişmez.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Hazırlara dön', onPress: () => builtin && save(promptGroups(builtin)) },
    ]);

  const toggleOpen = (k: GroupKey) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const groupCard = (key: GroupKey) => {
    const info = GROUP_TEXT[key];
    const used = GROUP_TOPICS[key].filter((k) => topics.includes(k));
    if (used.length === 0 && key !== 'general') return null;
    const count = key === 'coverages' ? draft.coverages.length : draft[key].length;
    const isOpen = open.has(key);
    const setList = (next: string[]) => setDraft({ ...draft, [key]: next });
    const cov = draft.coverages;
    const setCov = (next: PromptGroups['coverages']) => setDraft({ ...draft, coverages: next });
    const add = () => {
      if (key === 'coverages') setCov([...cov, { name: '', scene: '' }]);
      else setList([...draft[key], '']);
      setEditing(`${key}:${count}`);
      setOpen((prev) => new Set([...prev, key]));
    };
    return (
      <Card key={key} style={{ gap: t.spacing.md }}>
        <Pressable
          onPress={() => toggleOpen(key)}
          accessibilityRole="button"
          accessibilityState={{ expanded: isOpen }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="heading">{info.title}</AppText>
            <AppText variant="caption" color="textSecondary">
              {count} sahne · Kullanıldığı paylaşımlar: {used.map(topicTitle).join(', ') || 'diğer konular'}
            </AppText>
          </View>
          <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} size={20} color={t.colors.textTertiary} strokeWidth={2} />
        </Pressable>
        {isOpen ? (
          <>
            <AppText variant="caption" color="textSecondary">
              {info.what}
            </AppText>
            {count === 0 ? (
              <AppText variant="caption" color="textTertiary">
                {info.empty}
              </AppText>
            ) : null}
            {key === 'coverages'
              ? cov.map((c, i) => (
                  <SceneItem
                    key={`c${i}`}
                    index={i}
                    scene={c.scene}
                    name={c.name}
                    tr={tr[c.scene.trim()]}
                    showTr={showTr}
                    main={false}
                    editing={editing === `coverages:${i}`}
                    onEdit={() => setEditing(`coverages:${i}`)}
                    onDone={() => setEditing(null)}
                    onDelete={() => (setCov(cov.filter((_, j) => j !== i)), setEditing(null))}
                    onChange={(scene) => setCov(cov.map((x, j) => (j === i ? { ...x, scene } : x)))}
                    onName={(name) => setCov(cov.map((x, j) => (j === i ? { ...x, name } : x)))}
                  />
                ))
              : draft[key].map((s, i) => (
                  <SceneItem
                    key={`${key}${i}`}
                    index={i}
                    scene={s}
                    tr={tr[s.trim()]}
                    showTr={showTr}
                    main={key === 'general' && i === 0}
                    editing={editing === `${key}:${i}`}
                    onEdit={() => setEditing(`${key}:${i}`)}
                    onDone={() => setEditing(null)}
                    onDelete={() => (setList(draft[key].filter((_, j) => j !== i)), setEditing(null))}
                    onChange={(text) => setList(draft[key].map((x, j) => (j === i ? text : x)))}
                  />
                ))}
            {count < MAX_PROMPTS ? (
              <Button title={key === 'coverages' ? 'Teminat sahnesi ekle' : 'Sahne ekle'} icon="plus" size="small" variant="ghost" onPress={add} />
            ) : null}
          </>
        ) : null}
      </Card>
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen
        title={product.name}
        subtitle="Görsel istemleri: yapay zekâ bu ürün için ne çizsin?"
        hasNativeHeader
        footer={dirty ? <Button title="Kaydet" loading={saving} onPress={() => save(draft)} /> : undefined}
      >
        <View style={{ gap: t.spacing.lg }}>
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Nasıl çalışır?</AppText>
            <AppText variant="callout" color="textSecondary">
              Bu ürün için paylaşım hazırlanırken yapay zekâ bir fotoğraf çizer. Neyi çizeceğini aşağıdaki sahne tariflerinden seçer; paylaşımın konusuna göre farklı liste kullanılır:
            </AppText>
            {(['general', 'coverages', 'hasar'] as GroupKey[]).map((k) => {
              const used = GROUP_TOPICS[k].filter((x) => topics.includes(x));
              if (used.length === 0) return null;
              return (
                <View key={k} style={{ flexDirection: 'row', gap: t.spacing.sm, alignItems: 'flex-start' }}>
                  <AppText variant="callout" style={{ flex: 1 }}>
                    {used.map(topicTitle).join(' · ')}
                  </AppText>
                  <Icon name="chevronRight" size={16} color={t.colors.textTertiary} strokeWidth={2} />
                  <AppText variant="callout" style={{ flex: 1, fontFamily: t.fonts.semibold }}>
                    {GROUP_TEXT[k].title}
                  </AppText>
                </View>
              );
            })}
            <AppText variant="caption" color="textTertiary">
              Her paylaşım için 3 farklı görsel üretilir; her biri listeden farklı bir sahne kullanır. Sahneye dokunarak değiştirebilir, silebilir ya da yeni sahne ekleyebilirsiniz.
            </AppText>
          </Card>

          <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
            {needsTr ? (
              <Button title={showTr ? 'İngilizcesini göster' : 'Türkçesini göster'} icon="refresh" size="small" variant="secondary" loading={trBusy} onPress={toggleTr} />
            ) : null}
            <Button title={showTips ? 'İpuçlarını gizle' : 'İyi sahne nasıl yazılır?'} icon="info" size="small" variant="secondary" onPress={() => setShowTips((v) => !v)} />
          </View>

          {showTips ? (
            <Card style={{ gap: t.spacing.xs }}>
              <AppText variant="label">İyi sahne nasıl yazılır?</AppText>
              <AppText variant="callout" color="textSecondary">
                • Kim? İnsanları arkadan ya da uzaktan anlatın (yüz göstermeyin).{'\n'}• Nerede? Mekânı yazın: ev, yol, işyeri, tarla…{'\n'}• Ne oluyor? Tek bir an anlatın.{'\n'}• Müşteri bilgisi, marka, logo ve plaka yazmayın.
              </AppText>
              <AppText variant="caption" color="textTertiary">
                Örnek: “bir aile arkadan görünüyor, yağmurlu bir akşam evlerinin önünde şemsiyeyle duruyor”. Türkçe yazabilirsiniz; İngilizce yazarsanız sonuç biraz daha isabetli olur. Gerçekçi fotoğraf, ışık ve yazısız görsel kuralları kendiliğinden eklenir.
              </AppText>
            </Card>
          ) : null}

          {groupCard('general')}
          {groupCard('coverages')}
          {groupCard('hasar')}

          {errors.length > 0 ? (
            <View style={{ gap: 2 }}>
              {errors.map((e) => (
                <AppText key={e} variant="caption" color="danger">
                  {e}
                </AppText>
              ))}
            </View>
          ) : null}

          {dirty ? (
            <AppText variant="caption" color="warning">
              Kaydedilmemiş değişiklik var. Alttaki “Kaydet” ile kaydedin.
            </AppText>
          ) : null}
          {differsFromBuiltin && !dirty ? <Button title="Hazır sahnelere dön" variant="secondary" onPress={resetToBuiltin} /> : null}
          {dirty ? <Button title="Değişiklikleri geri al" variant="ghost" onPress={() => original && (setDraft(original), setErrors([]), setEditing(null))} /> : null}
          <Button title="Ürün bilgilerini aç" variant="ghost" onPress={() => router.push({ pathname: '/urunler/[id]', params: { id: product.id } })} />
        </View>
      </Screen>
    </>
  );
}
