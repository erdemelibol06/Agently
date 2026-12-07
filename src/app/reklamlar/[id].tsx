import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, IconButton, Screen, SegmentedControl, showActionMenu, SwitchRow, TextField } from '@/components';
import { AdCanvas, type AdFormat } from '@/features/ads/AdCanvas';
import {
  adProductInfos,
  addAdToReady,
  backgroundOptions,
  discardAdFile,
  generateAdImage,
  writeAdCopy,
  getAd,
  loadAdPrompts,
  saveAd,
} from '@/features/ads/adService';
import { loadProducts } from '@/features/products/productService';
import { CardGlyph } from '@/features/templates/glyphs';
import { useExporter } from '@/features/templates/ExportProvider';
import type { Brand } from '@/features/templates/PostCanvas';
import { loadBrand } from '@/features/templates/useBrand';
import { AD_ICONS, AD_LAYOUTS, adProblems, layoutInfo, cardFromProduct, FEATURE_SUGGESTIONS, LIMITS, MAX_CARDS, MAX_FEATURES, type AdCard, type AdDesign } from '@/lib/ads/ads';
import { mediaUri, pickExternalImage } from '@/lib/media';
import type { CardIcon } from '@/lib/templates/templates';
import { useTheme } from '@/theme';

type Slot = 'bg' | number;

const tomorrowAt10 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return d;
};

/** Reklam düzenleyici: canlı önizleme, görseller, yazılar, Türkçe görsel istemleri ve paylaşıma ekleme. */
export default function AdEditorScreen() {
  const { id: rawId, yeni } = useLocalSearchParams<{ id: string; yeni?: string }>();
  const id = Number(rawId);
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const exporter = useExporter();
  const { width } = useWindowDimensions();
  const [design, setDesign] = useState<AdDesign | null | undefined>(undefined);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [bgOptions, setBgOptions] = useState<{ name: string; tr: string }[]>([]);
  const [customScenes, setCustomScenes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [at, setAt] = useState(tomorrowAt10);
  const [format, setFormat] = useState<AdFormat>('post');
  const [undo, setUndo] = useState<AdDesign | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const autoWritten = useRef(false);
  const latest = useRef<AdDesign | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      await loadProducts(db);
      const [ad, b, bg, prompts] = await Promise.all([getAd(db, id), loadBrand(db), backgroundOptions(db), loadAdPrompts(db)]);
      setBrand(b);
      setBgOptions(bg);
      setCustomScenes(prompts.products);
      latest.current = ad?.design ?? null;
      setDesign(ad?.design ?? null);
    })();
  }, [db, id]);

  // Her değişiklik kısa bir gecikmeyle kaydedilir; ekrandan çıkarken bekleyen kayıt yazılır.
  const persist = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (latest.current) saveAd(db, id, latest.current).catch(() => {});
  }, [db, id]);
  useEffect(() => () => persist(), [persist]);

  const update = (fn: (d: AdDesign) => AdDesign) => {
    setDesign((cur) => {
      if (!cur) return cur;
      const next = fn(cur);
      latest.current = next;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(persist, 600);
      return next;
    });
  };
  /** Görseldeki yazıları yapay zekâyla yazar (kart başlıkları ve görseller değişmez). */
  const writeCopy = useCallback(
    async (silent = false) => {
      const cur = latest.current;
      if (!cur) return;
      setBusy('copy');
      setCopyNote(null);
      try {
        const r = await writeAdCopy(db, cur);
        if (r.ok) {
          const before = latest.current ?? cur;
          setUndo(before);
          // Yazarken yapılan görsel/şablon değişiklikleri korunur; yalnızca yazılar değişir.
          const merged: AdDesign = { ...before, overline: r.design.overline, headline: r.design.headline, ctaTitle: r.design.ctaTitle, ctaText: r.design.ctaText, features: r.design.features, cards: before.cards.map((c, i) => ({ ...c, text: r.design.cards[i]?.text ?? c.text })) };
          latest.current = merged;
          setDesign(merged);
          saveAd(db, id, merged).catch(() => {});
          setCopyNote(`Metinler yazıldı (${r.providerName}). Beğenmezseniz yeniden yazdırın ya da geri alın.`);
        } else if (!silent) setCopyNote(r.message);
      } finally {
        setBusy(null);
      }
    },
    [db, id],
  );

  // Yeni reklamda metinler bir kez kendiliğinden yazılır (metin hizmeti yoksa hazır metinler kalır).
  useEffect(() => {
    if (yeni === '1' && design && !autoWritten.current) {
      autoWritten.current = true;
      writeCopy(true);
    }
  }, [yeni, design, writeCopy]);

  const setCard = (i: number, patch: Partial<AdCard>) => update((d) => ({ ...d, cards: d.cards.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  if (design === undefined || !brand) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.background }}>
        <ActivityIndicator color={t.colors.primary} />
      </View>
    );
  }
  if (design === null) {
    return (
      <Screen hasNativeHeader>
        <EmptyState icon="image" title="Reklam bulunamadı" message="Reklamlar listesine dönün." />
      </Screen>
    );
  }

  const imageOf = (slot: Slot) => (slot === 'bg' ? design.backgroundImage : design.cards[slot]?.image ?? null);
  const setImage = (slot: Slot, file: string | null) => {
    const old = imageOf(slot);
    if (slot === 'bg') update((d) => ({ ...d, backgroundImage: file }));
    else setCard(slot, { image: file });
    if (old && old !== file) discardAdFile(db, id, old).catch(() => {});
  };
  const sceneOf = (slot: Slot, d: AdDesign = design) => (slot === 'bg' ? d.background : d.cards[slot]?.scene ?? '');
  const slotName = (slot: Slot) => (slot === 'bg' ? 'Arka plan' : `${design.cards[slot]?.title || `${slot + 1}. kart`} görseli`);

  const generate = async (slot: Slot): Promise<boolean> => {
    const r = await generateAdImage(db, sceneOf(slot, latest.current ?? design), slot === 'bg' ? 'background' : 'card');
    if (!r.ok) {
      setNotice(r.message);
      return false;
    }
    setImage(slot, r.fileName);
    return true;
  };

  const generateOne = async (slot: Slot) => {
    setBusy(String(slot));
    setNotice(null);
    try {
      await generate(slot);
    } finally {
      setBusy(null);
    }
  };

  const generateAll = async () => {
    const slots: Slot[] = ['bg', ...(layout.cardImages ? design.cards.map((_, i) => i) : [])];
    setBusy('all');
    setNotice(null);
    try {
      for (let i = 0; i < slots.length; i++) {
        setProgress(`${slotName(slots[i])} çiziliyor… (${i + 1}/${slots.length})`);
        if (!(await generate(slots[i]))) break;
      }
    } finally {
      setProgress(null);
      setBusy(null);
    }
  };

  const pick = async (slot: Slot) => {
    const r = await pickExternalImage();
    if (r.status === 'ok') setImage(slot, r.fileNames[0]);
    else if (r.status === 'denied') Alert.alert('Fotoğraflara erişim yok', 'Ayarlar > Agently > Fotoğraflar bölümünden izin verin.');
  };

  const products = adProductInfos();
  const chooseProduct = (onPick: (card: AdCard) => void) =>
    showActionMenu(
      'Ürün seçin',
      products.map((p) => ({ label: p.short, onPress: () => onPick(cardFromProduct(p, customScenes)) })),
    );

  const changeProduct = (i: number) =>
    chooseProduct((card) => {
      const old = design.cards[i]?.image ?? null;
      setCard(i, card);
      if (old) discardAdFile(db, id, old).catch(() => {});
    });
  const addCard = () => chooseProduct((card) => update((d) => ({ ...d, cards: [...d.cards, card].slice(0, MAX_CARDS) })));
  const removeCard = (i: number) => {
    const old = design.cards[i]?.image ?? null;
    update((d) => ({ ...d, cards: d.cards.filter((_, j) => j !== i) }));
    if (old) discardAdFile(db, id, old).catch(() => {});
  };
  const addFeature = () => {
    const used = new Set(design.features.map((f) => f.label));
    showActionMenu('Öne çıkan ekleyin', [
      ...FEATURE_SUGGESTIONS.filter((f) => !used.has(f.label)).map((f) => ({ label: f.label, onPress: () => update((d) => ({ ...d, features: [...d.features, { ...f }].slice(0, MAX_FEATURES) })) })),
      { label: 'Boş satır (kendim yazacağım)', onPress: () => update((d) => ({ ...d, features: [...d.features, { icon: 'star' as CardIcon, label: '' }].slice(0, MAX_FEATURES) })) },
    ]);
  };

  const problems = adProblems(design);
  const layout = layoutInfo(design.layout);
  const previewW = width - t.spacing.lg * 2;

  const share = async () => {
    persist();
    setBusy('share');
    setNotice(null);
    try {
      const postId = await addAdToReady(db, exporter, id, design, brand, at);
      router.push({ pathname: '/hazir/[id]', params: { id: String(postId) } });
    } catch (e) {
      setNotice(`Paylaşıma eklenemedi: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  const anyImage = !!design.backgroundImage || design.cards.some((c) => c.image);

  const ImageRow = ({ slot }: { slot: Slot }) => {
    const file = imageOf(slot);
    const loading = busy === String(slot) || (busy === 'all' && progress?.startsWith(slotName(slot)));
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md }}>
        <View style={{ width: 56, height: 70, borderRadius: t.radius.sm, overflow: 'hidden', backgroundColor: t.colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
          {loading ? (
            <ActivityIndicator color={t.colors.primary} />
          ) : file ? (
            <Image source={{ uri: mediaUri(file) }} style={{ width: 56, height: 70 }} contentFit="cover" />
          ) : (
            <AppText variant="caption" color="textSecondary">
              Yok
            </AppText>
          )}
        </View>
        <View style={{ flex: 1, gap: t.spacing.xs }}>
          <AppText variant="label">{slotName(slot)}</AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.xs, flexWrap: 'wrap' }}>
            <Button title={file ? 'Yenile' : 'Oluştur'} size="small" variant="secondary" icon="refresh" disabled={!!busy} onPress={() => generateOne(slot)} />
            <Button title="Galeriden" size="small" variant="ghost" disabled={!!busy} onPress={() => pick(slot)} />
            {file ? <Button title="Kaldır" size="small" variant="ghost" disabled={!!busy} onPress={() => setImage(slot, null)} /> : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen title="Reklam" subtitle="Değişiklikler kendiliğinden kaydedilir" hasNativeHeader>
        <View style={{ gap: t.spacing.xl }}>
          <SegmentedControl
            accessibilityLabel="Önizleme boyutu"
            options={[
              { value: 'post', label: 'Gönderi 4:5' },
              { value: 'story', label: 'Hikâye 9:16' },
            ]}
            value={format}
            onChange={setFormat}
          />
          <View style={{ alignSelf: 'center', borderRadius: t.radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: t.colors.border }}>
            {/* Hikâye önizlemesi ekrana sığsın diye daha dar çizilir. */}
            <AdCanvas width={format === 'story' ? Math.min(previewW - 2, 300) : previewW - 2} design={design} brand={brand} format={format} />
          </View>
          {format === 'story' ? (
            <AppText variant="caption" color="textSecondary" align="center">
              Hikâyede üstte ve altta Instagram'ın profil ve yanıt alanları için boşluk bırakılır.
            </AppText>
          ) : null}

          {/* Şablon */}
          <View style={{ gap: t.spacing.sm }}>
            <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              Şablon
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.md, paddingVertical: 2 }}>
              {AD_LAYOUTS.map((l) => {
                const on = l.id === design.layout;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => update((d) => ({ ...d, layout: l.id }))}
                    accessibilityRole="button"
                    accessibilityLabel={`Şablon: ${l.name}. ${l.description}`}
                    accessibilityState={{ selected: on }}
                    style={{ width: 120, gap: t.spacing.xs }}
                  >
                    <View style={{ borderRadius: t.radius.md, overflow: 'hidden', borderWidth: on ? 3 : 1, borderColor: on ? t.colors.primary : t.colors.border }}>
                      <AdCanvas width={on ? 114 : 118} design={{ ...design, layout: l.id }} brand={brand} />
                    </View>
                    <AppText variant="label" align="center" style={{ color: on ? t.colors.primary : t.colors.text }}>
                      {l.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
            <AppText variant="caption" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
              {layout.description}.{!layout.cardImages ? ' Bu şablonda kart görselleri kullanılmaz.' : ''}{!layout.features ? ' Öne çıkanlar gösterilmez.' : ''}
            </AppText>
          </View>

          {problems.length ? (
            <Card style={{ gap: t.spacing.xs, borderColor: t.colors.danger, borderWidth: 1 }}>
              {problems.map((p) => (
                <AppText key={p} variant="caption" style={{ color: t.colors.danger }}>
                  • {p}
                </AppText>
              ))}
            </Card>
          ) : null}

          {/* Metinler (yapay zekâ) */}
          <Section title="Metinler" note="Başlık, kart açıklamaları, öne çıkanlar ve çağrı yapay zekâyla yazılır; ürün adları ve görseller değişmez. Yasaklı ifadeler (garanti, en ucuz…) denetlenir.">
            <TextField
              label="Reklamın konusu (isteğe bağlı)"
              hint="Ör. yaz dönemi kasko, deprem haftası, yeni şube açılışı, okul dönemi ferdi kaza."
              value={design.brief}
              onChangeText={(v) => update((d) => ({ ...d, brief: v }))}
              maxLength={120}
            />
            <Button title="Metinleri yapay zekâ ile yaz" icon="sparkle" loading={busy === 'copy'} disabled={!!busy && busy !== 'copy'} onPress={() => writeCopy(false)} />
            {copyNote ? (
              <AppText variant="caption" color="textSecondary">
                {copyNote}
              </AppText>
            ) : null}
            {undo ? (
              <Button
                title="Önceki metinlere dön"
                size="small"
                variant="ghost"
                onPress={() => {
                  const prev = undo;
                  update((d) => ({ ...d, overline: prev.overline, headline: prev.headline, ctaTitle: prev.ctaTitle, ctaText: prev.ctaText, features: prev.features, cards: d.cards.map((c, i) => ({ ...c, text: prev.cards[i]?.text ?? c.text })) }));
                  setUndo(null);
                  setCopyNote(null);
                }}
                style={{ alignSelf: 'flex-start' }}
              />
            ) : null}
          </Section>

          {/* Görseller */}
          <Section title="Görseller" note="Arka plan ve kart görsellerini yapay zekâ çizer; görsellerde yazı olmaz, yazıları uygulama basar. Görsel istemlerini aşağıda Türkçe düzenleyebilirsiniz.">
            <Button title={anyImage ? 'Tüm görselleri yeniden oluştur' : 'Görselleri oluştur'} icon="sparkle" loading={busy === 'all'} disabled={!!busy && busy !== 'all'} onPress={generateAll} />
            {progress ? (
              <AppText variant="caption" color="textSecondary" align="center">
                {progress}
              </AppText>
            ) : null}
            {notice ? (
              <AppText variant="caption" style={{ color: t.colors.danger }}>
                {notice}
              </AppText>
            ) : null}
            <ImageRow slot="bg" />
            {layout.cardImages
              ? design.cards.map((_, i) => <ImageRow key={i} slot={i} />)
              : null}
          </Section>

          {/* Başlık */}
          <Section title="Başlık">
            <TextField label="Üst yazı" value={design.overline} onChangeText={(v) => update((d) => ({ ...d, overline: v }))} placeholder="Hayatın her anında" maxLength={LIMITS.overline} />
            <TextField label="Ana başlık" value={design.headline} onChangeText={(v) => update((d) => ({ ...d, headline: v }))} placeholder="Güvenceniz bizimle" maxLength={LIMITS.headline} />
          </Section>

          {/* Ürün kartları */}
          <Section title={`Ürün kartları (${design.cards.length}/${MAX_CARDS})`}>
            {design.cards.map((c, i) => (
              <Card key={i} style={{ gap: t.spacing.md, backgroundColor: t.colors.surfaceMuted }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                  <AppText variant="label" style={{ flex: 1 }}>
                    {i + 1}. kart
                  </AppText>
                  <Button title="Ürünü değiştir" size="small" variant="ghost" onPress={() => changeProduct(i)} />
                  <IconButton icon="trash" tone="danger" label="Kartı sil" onPress={() => removeCard(i)} />
                </View>
                <TextField label="Başlık" value={c.title} onChangeText={(v) => setCard(i, { title: v })} maxLength={LIMITS.cardTitle} />
                <TextField label="Açıklama" value={c.text} onChangeText={(v) => setCard(i, { text: v })} multiline maxLength={LIMITS.cardText} />
                <IconPicker value={c.icon} onChange={(icon) => setCard(i, { icon })} />
                <TextField
                  label="Görsel istemi"
                  hint="Kart görselinde ne olsun? Türkçe yazın; uygulama görsel modeline en doğru şekilde aktarır. Değiştirince görseli yenileyin."
                  value={c.scene}
                  onChangeText={(v) => setCard(i, { scene: v })}
                  multiline
                />
              </Card>
            ))}
            {design.cards.length < MAX_CARDS ? <Button title="Kart ekle" variant="secondary" icon="plus" onPress={addCard} /> : null}
          </Section>

          {/* Öne çıkanlar */}
          {layout.features ? (
          <Section title={`Öne çıkanlar (${design.features.length}/${MAX_FEATURES})`} note="Kartların altındaki simgeli kısa satırlar.">
            {design.features.map((f, i) => (
              <View key={i} style={{ gap: t.spacing.sm }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <TextField
                      label={`${i + 1}. satır`}
                      value={f.label}
                      onChangeText={(v) => update((d) => ({ ...d, features: d.features.map((x, j) => (j === i ? { ...x, label: v } : x)) }))}
                      maxLength={LIMITS.feature}
                    />
                  </View>
                  <IconButton icon="trash" tone="danger" label="Satırı sil" onPress={() => update((d) => ({ ...d, features: d.features.filter((_, j) => j !== i) }))} />
                </View>
                <IconPicker value={f.icon} onChange={(icon) => update((d) => ({ ...d, features: d.features.map((x, j) => (j === i ? { ...x, icon } : x)) }))} />
              </View>
            ))}
            {design.features.length < MAX_FEATURES ? <Button title="Satır ekle" variant="secondary" icon="plus" onPress={addFeature} /> : null}
          </Section>
          ) : null}

          {/* Çağrı */}
          <Section title="Çağrı düğmesi">
            <TextField label="Başlık" value={design.ctaTitle} onChangeText={(v) => update((d) => ({ ...d, ctaTitle: v }))} placeholder="Hemen teklif alın" maxLength={LIMITS.ctaTitle} />
            <TextField label="Alt yazı" value={design.ctaText} onChangeText={(v) => update((d) => ({ ...d, ctaText: v }))} multiline maxLength={LIMITS.ctaText} />
            <SwitchRow
              title="Telefon ve web adresini göster"
              subtitle={[brand.phone, brand.website].filter(Boolean).join(' · ') || 'Ayarlar > Acentem bölümünde telefon ve web adresi yok.'}
              value={design.showContact}
              onValueChange={(v) => update((d) => ({ ...d, showContact: v }))}
              last
            />
          </Section>

          {/* Arka plan istemi */}
          <Section title="Arka plan istemi" note="Hazır bir seçeneğe dokunun ya da kendiniz yazın (ör. şehrinizin manzarası). Değiştirince arka planı yenileyin.">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
              {bgOptions.map((b) => {
                const on = b.tr.trim() === design.background.trim();
                return (
                  <Pressable
                    key={b.name}
                    onPress={() => update((d) => ({ ...d, background: b.tr }))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={{
                      paddingHorizontal: t.spacing.md,
                      paddingVertical: t.spacing.sm,
                      borderRadius: t.radius.pill,
                      borderWidth: 1,
                      borderColor: on ? t.colors.primary : t.colors.borderStrong,
                      backgroundColor: on ? t.colors.primary : 'transparent',
                    }}
                  >
                    <AppText variant="label" style={{ color: on ? t.colors.onPrimary : t.colors.text }}>
                      {b.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
            <TextField label="Arka planda ne olsun?" value={design.background} onChangeText={(v) => update((d) => ({ ...d, background: v }))} multiline />
          </Section>

          {/* Paylaşım */}
          <Section title="Paylaşıma hazırla" note="Görsel 1080×1350 olarak kaydedilir, paylaşım metni ve hashtagler yazılır, Paylaşıma hazır listesine eklenir. Facebook bağlıysa o saatte kendiliğinden yayınlanır.">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.md }}>
              <AppText variant="label">Paylaşım zamanı</AppText>
              {Platform.OS === 'ios' ? (
                <DateTimePicker
                  value={at}
                  mode="datetime"
                  display="compact"
                  locale="tr-TR"
                  minimumDate={new Date()}
                  accentColor={t.colors.primary}
                  themeVariant={t.scheme}
                  onChange={(_, d) => d && setAt(d)}
                />
              ) : (
                <AppText variant="callout" color="textSecondary">
                  {at.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                </AppText>
              )}
            </View>
            <SwitchRow
              title="Hikâye (9:16) sürümünü de hazırla"
              subtitle="Instagram hikâyesi için 1080×1920 görsel; Paylaşıma hazır ekranında hikâyede paylaşabilirsiniz."
              value={design.withStory}
              onValueChange={(v) => update((d) => ({ ...d, withStory: v }))}
              last
            />
            <Button title="Paylaşıma ekle" icon="check" loading={busy === 'share'} disabled={!!busy || problems.length > 0} onPress={share} />
          </Section>
        </View>
      </Screen>
    </>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.sm }}>
      <AppText variant="overline" color="textSecondary" style={{ paddingHorizontal: t.spacing.xs }}>
        {title}
      </AppText>
      <Card style={{ gap: t.spacing.md }}>
        {note ? (
          <AppText variant="caption" color="textSecondary">
            {note}
          </AppText>
        ) : null}
        {children}
      </Card>
    </View>
  );
}

function IconPicker({ value, onChange }: { value: CardIcon; onChange: (icon: CardIcon) => void }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.xs }}>
      {AD_ICONS.map((ic) => {
        const on = ic.id === value;
        return (
          <Pressable
            key={ic.id}
            onPress={() => onChange(ic.id)}
            accessibilityRole="button"
            accessibilityLabel={`Simge: ${ic.label}`}
            accessibilityState={{ selected: on }}
            style={{
              width: 44,
              height: 44,
              borderRadius: t.radius.sm + 2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? t.colors.primary : t.colors.surface,
              borderWidth: 1,
              borderColor: on ? t.colors.primary : t.colors.border,
            }}
          >
            <CardGlyph icon={ic.id} size={24} color={on ? t.colors.onPrimary : t.colors.text} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
