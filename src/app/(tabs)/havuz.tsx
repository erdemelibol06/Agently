import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, IconButton, Screen } from '@/components';
import { getUncheckedItems, removePoolItem, setItemTemplate, setPoolDayStatus, setShareTime } from '@/db/poolRepository';
import { auditExistingImages } from '@/features/pool/audit';
import { approve, ensureCardExtras, headlineOf, regenerateText } from '@/features/content/contentService';
import { useExporter } from '@/features/templates/ExportProvider';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { usePoolEngine, usePoolState } from '@/features/pool/PoolContext';
import { chipLabel, itemSourceLabel } from '@/features/pool/labels';
import { usePoolData, type PoolEntry } from '@/features/pool/usePoolData';
import { PostCanvas } from '@/features/templates/PostCanvas';
import { useBrand } from '@/features/templates/useBrand';
import { defaultTemplateFor, effectiveTemplate, groupOf, isEnabled, isTemplateId, TEMPLATES } from '@/lib/templates/templates';
import { formatRange, monthShort, parseIso } from '@/lib/calendar/engine';
import { deleteMedia, mediaUri } from '@/lib/media';
import { LoopingVideo } from '@/features/media/LoopingVideo';
import { MediaThumb } from '@/features/media/MediaThumb';
import { setDayEnabled } from '@/db/calendarRepository';
import { deletePoolText } from '@/db/contentRepository';
import { isGlossaryDay } from '@/features/calendar/occurrences';
import { moveProductContent, productOf, productSourceStatus, skipProductContent } from '@/features/products/productService';
import { keyOf, PRODUCTION_DAYS } from '@/lib/pool/plan';
import { DEFAULT_POST_HOUR, formatTime, fromLocalStamp, parseTime, scheduleWithTime } from '@/lib/schedule';
import { checkProductText, issueLabel } from '@/lib/products';
import { useTheme } from '@/theme';

/** Görsel bulunamama sebebinin kullanıcıya açıklaması. */
function noImageText(note: string | null): string {
  if (note?.startsWith('no-match')) {
    const n = Number(note.split(':')[1] ?? 0);
    return `${n > 0 ? `${n} görsel denendi, hiçbiri konuyla yeterince ilgili bulunmadığı için elendi. ` : ''}Alakasız görsel yerine görselsiz bırakıldı. Yeniden deneyebilir ya da kendi görselinizi ekleyebilirsiniz.`;
  }
  if (note === 'no-brief') return 'Bu konu için görsel tarifi yazılamadı (metin hizmetine ulaşılamadı). Biraz sonra yeniden deneyin ya da kendi görselinizi ekleyin.';
  return 'Görsel hizmetlerinden yanıt alınamadı. Biraz sonra yeniden deneyin ya da kendi görselinizi ekleyin.';
}

export default function PoolScreen() {
  const t = useTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const engine = usePoolEngine();
  const es = usePoolState();
  const params = useLocalSearchParams<{ key?: string }>();
  const { entries } = usePoolData();
  const { width } = useWindowDimensions();
  const { brand, prefs } = useBrand();
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const carousel = useRef<ScrollViewInstance>(null);

  // Havuzda gösterilecek günler: görseli olanlar ve şu an üretilen.
  const visible = useMemo(
    // Seçili gün, görselleri yenilenirken (henüz görseli yokken) de ekranda kalır; başka bir güne atlanmaz.
    () => (entries ?? []).filter((e) => !e.post && (e.items.length > 0 || e.key === es.currentKey || e.key === activeKey || (e.done && !!e.imageNote))),
    [entries, es.currentKey, activeKey],
  );
  const waiting = visible.filter((e) => e.items.length > 0).length;
  const noImage = (e: PoolEntry) => e.items.length === 0 && e.done && !!e.imageNote && e.key !== es.currentKey;
  const exporter = useExporter();
  const [textBusy, setTextBusy] = useState(false);
  const [approving, setApproving] = useState(false);
  const [unchecked, setUnchecked] = useState(0);
  const [audit, setAudit] = useState<string | null>(null);

  useEffect(() => {
    getUncheckedItems(db).then((l) => setUnchecked(l.length)).catch(() => setUnchecked(0));
  }, [db, entries]);

  /** Önceki sürümden kalan görselleri denetler; ilgisiz olanlar silinip yeniden üretilir. */
  const runAudit = async () => {
    setAudit('Denetleniyor…');
    try {
      const r = await auditExistingImages(db, (done, total) => setAudit(`Denetleniyor… ${done}/${total}`));
      engine.touch();
      setUnchecked((await getUncheckedItems(db)).length);
      if (r.stopped) Alert.alert('Denetim tamamlanamadı', r.stopped);
      else {
        Alert.alert(
          'Denetim tamamlandı',
          r.removed > 0
            ? `${r.checked} görsel denetlendi, konuyla ilgisiz bulunan ${r.removed} görsel silindi. Yerlerine denetlenmiş yeni görseller üretilecek.`
            : `${r.checked} görsel denetlendi; hepsi konuyla uyumlu.`,
        );
        if (r.removed > 0) engine.start();
      }
    } finally {
      setAudit(null);
    }
  };

  useEffect(() => {
    if (params.key) setActiveKey(params.key);
  }, [params.key]);

  const active: PoolEntry | undefined = visible.find((e) => e.key === activeKey) ?? visible[0];

  // Gün değişince ya da görsel sayısı azalınca ilk alternatife dön.
  useEffect(() => {
    setIndex(0);
    carousel.current?.scrollTo({ x: 0, animated: false });
  }, [active?.key]);
  useEffect(() => {
    if (active && index >= active.items.length) setIndex(Math.max(0, active.items.length - 1));
  }, [active, index]);

  const pad = t.sizes.screenPadding;
  const cardW = Math.round(width * 0.64);
  const gap = 12;
  const side = (width - cardW) / 2;
  const item = active?.items[index];
  const headline = active ? headlineOf(active.occurrence, active.text) : { title: '', subtitle: '' };
  const banned = findBannedPhrases(active?.text?.body ?? '');
  const prod = active ? productOf(active.occurrence.dayId) : null;
  const issues = prod && active?.text?.body ? checkProductText(active.text.body, prod.product) : [];
  const [sourceAlerts, setSourceAlerts] = useState<{ url: string; title: string }[]>([]);
  useEffect(() => {
    if (!prod) {
      setSourceAlerts([]);
      return;
    }
    productSourceStatus(db, [prod.product]).then((m) => setSourceAlerts(m.get(prod.product.id)?.alerts ?? []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, prod?.product.id]);
  const seed = active ? `${active.occurrence.dayId}|${active.occurrence.start}` : undefined;
  const templateOf = (tpl: string | null) => (prefs ? effectiveTemplate(tpl, prefs, active?.occurrence.category, seed) : 'gradyan');

  const changeTemplate = async (id: string) => {
    if (!item || !active) return;
    await setItemTemplate(db, item.id, prefs && id === defaultTemplateFor(prefs, active.occurrence.category, seed) ? null : id);
    engine.touch();
    // Bilgi kartı şablonları soru, cevap ve maddelere ihtiyaç duyar; yoksa yazılır.
    if (isTemplateId(id) && groupOf(id) === 'bilgi') {
      await ensureCardExtras(db, active.occurrence);
      engine.touch();
    }
  };

  const remove = () => {
    if (!item) return;
    Alert.alert('Görsel kaldırılsın mı?', 'Bu görsel silinir ve bir daha gösterilmez. Yerine mümkünse başka bir modelle yeni bir görsel üretilir.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          if (active) setActiveKey(active.key);
          deleteMedia(await removePoolItem(db, item.id));
          if (active) {
            const o = active.occurrence;
            await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'pending', avoidProvider: item.providerId });
            engine.touch();
            engine.start(active.key);
          } else engine.touch();
        },
      },
    ]);
  };

  const approveItem = async () => {
    if (!item || !active) return;
    if (!active.text?.body) {
      const go = await new Promise<boolean>((resolve) =>
        Alert.alert('Metin yok', 'Bu içerik paylaşım metni olmadan onaylansın mı? Metni sonra Hazır bölümünde de yazabilirsiniz.', [
          { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Onayla', onPress: () => resolve(true) },
        ]),
      );
      if (!go) return;
    }
    if (issues.length > 0) {
      const go = await new Promise<boolean>((resolve) =>
        Alert.alert('Kaynak kontrolü', `Metinde kaynakta olmayan ifadeler var:\n${issues.map(issueLabel).join('\n')}\n\nYine de onaylansın mı?`, [
          { text: 'Vazgeç', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Onayla', onPress: () => resolve(true) },
        ]),
      );
      if (!go) return;
    }
    setApproving(true);
    try {
      const r = await approve(db, exporter, active.occurrence, item, active.items);
      engine.touch();
      if (!r.ok) {
        Alert.alert('Onaylanamadı', r.message);
        return;
      }
      Alert.alert('Paylaşıma hazır', `${active.occurrence.name} içeriği Hazır bölümüne eklendi. Paylaşım zamanı geldiğinde bildirim alacaksınız.`, [
        { text: 'Havuzda kal', style: 'cancel' },
        { text: "Hazır'a git", onPress: () => router.navigate('/hazir') },
      ]);
    } finally {
      setApproving(false);
    }
  };

  const rewrite = async () => {
    if (!active) return;
    setTextBusy(true);
    try {
      const r = await regenerateText(db, active.occurrence);
      engine.touch();
      if (!r.ok) Alert.alert('Metin yazılamadı', r.message);
    } finally {
      setTextBusy(false);
    }
  };

  const regenerate = () => {
    if (!active) return;
    Alert.alert('Yeni alternatifler üretilsin mi?', `${active.occurrence.name} için mevcut görseller silinir ve 3 yeni alternatif üretilir.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Yenile',
        onPress: async () => {
          setActiveKey(active.key);
          for (const i of active.items) deleteMedia(await removePoolItem(db, i.id));
          const o = active.occurrence;
          await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'pending' });
          engine.touch();
          engine.start(active.key);
        },
      },
    ]);
  };

  /** Günü takvimden kapatır: alternatifleri ve taslak metni silinir, bir daha üretilmez. */
  const closeDay = () => {
    if (!active) return;
    const o = active.occurrence;
    if (prod) {
      Alert.alert('İçerik kaldırılsın mı?', 'Bu ürün içeriği takvimden çıkarılır; görselleri ve taslak metni silinir.', [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Kaldır',
          style: 'destructive',
          onPress: async () => {
            await skipProductContent(db, o.dayId, o.start);
            for (const i of active.items) deleteMedia(await removePoolItem(db, i.id));
            await deletePoolText(db, o.dayId, o.start);
            setActiveKey(null);
            engine.touch();
          },
        },
      ]);
      return;
    }
    Alert.alert(
      `${o.name} kapatılsın mı?`,
      'Bu gün için içerik hazırlanmaz; alternatif görseller ve taslak metin silinir. Tekrar açmak için Ayarlar > Önemli günler.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Günü kapat',
          style: 'destructive',
          onPress: async () => {
            await setDayEnabled(db, o.dayId, false);
            for (const i of active.items) deleteMedia(await removePoolItem(db, i.id));
            await deletePoolText(db, o.dayId, o.start);
            setActiveKey(null);
            engine.touch();
          },
        },
      ],
    );
  };

  const addExternal = () => {
    if (!active) return;
    const o = active.occurrence;
    router.push({ pathname: '/disaridan-gorsel', params: { id: o.dayId, start: o.start } });
  };

  const generatingHere = active && es.currentKey === active.key;

  /** Uygun görsel bulunamayan günde üretimi baştan dener (farklı sahne ve modellerle). */
  const retryImages = async () => {
    if (!active) return;
    setActiveKey(active.key);
    const o = active.occurrence;
    await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'pending' });
    engine.touch();
    engine.start(active.key);
  };

  // Paylaşım zamanı: ürün içeriklerinde tarih de değişir (içerik takvimde yeni güne taşınır), diğer günlerde yalnızca saat.
  const shareAt = (() => {
    if (!active) return new Date();
    const [y, mo, d] = active.occurrence.start.split('-').map(Number);
    const tm = parseTime(active.shareTime) ?? { h: DEFAULT_POST_HOUR, m: 0 };
    return new Date(y, mo - 1, d, tm.h, tm.m);
  })();
  const plannedLabel = active ? fromLocalStamp(scheduleWithTime(active.occurrence.start, active.shareTime)) : null;
  const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const lastDay = new Date(today.getTime() + (PRODUCTION_DAYS - 1) * 86400_000);

  const changeShareDate = async (d: Date) => {
    if (!active || !prod) return;
    const o = active.occurrence;
    const to = toIso(d);
    if (to === o.start) return;
    const r = await moveProductContent(db, o.dayId, o.start, to);
    if (r === 'exists') {
      Alert.alert('Bu gün dolu', 'Aynı konu o gün için zaten planlı. Başka bir gün seçin.');
      return;
    }
    setActiveKey(keyOf(o.dayId, to));
    engine.touch();
  };

  const changeShareTime = async (d: Date) => {
    if (!active) return;
    const o = active.occurrence;
    await setShareTime(db, o.dayId, o.start, o.end, formatTime(d.getHours(), d.getMinutes()));
    engine.touch();
  };

  return (
    <Screen
      title="İçerik Havuzu"
      subtitle={entries === null ? 'Yükleniyor…' : waiting > 0 ? `${waiting} gün seçim bekliyor` : 'Konuyla uyumu denetlenmiş görseller'}
      hasTabBar
      headerRight={active && active.items.length > 0 ? <IconButton icon="refresh" label="Görselleri yenile" onPress={regenerate} /> : undefined}
    >
      {entries === null ? (
        <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.huge }} />
      ) : !active ? (
        <EmptyState
          icon="grid"
          title="Havuz şimdilik boş"
          message="Takvim'deki “Görselleri hazırla” düğmesiyle önümüzdeki 30 günün özel günleri için görseller üretilir. Her görsel konuyla uyumu denetlenerek eklenir."
          action={<Button title="Takvim'e git" variant="secondary" onPress={() => router.navigate('/')} />}
        />
      ) : (
        <View style={{ gap: t.spacing.lg }}>
          {unchecked > 0 ? (
            <Card style={{ gap: t.spacing.sm, backgroundColor: t.colors.warningSoft }}>
              <AppText variant="label">Denetlenmemiş görseller</AppText>
              <AppText variant="caption" color="text">
                Havuzda önceki sürümden kalan {unchecked} görsel konuyla uyumu açısından denetlenmedi. Denetleyince ilgisiz olanlar silinir ve yerlerine denetlenmiş yenileri üretilir.
              </AppText>
              <Button title={audit ?? 'Şimdi denetle'} size="small" loading={!!audit} onPress={runAudit} />
            </Card>
          ) : null}
          {waiting >= 2 ? (
            <Button title={`Toplu hazırla · ${waiting} gün`} icon="check" variant="secondary" onPress={() => router.push('/toplu-hazirla')} />
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -pad }}
            contentContainerStyle={{ paddingHorizontal: pad, gap: t.spacing.sm }}
          >
            {visible.map((e) => {
              const on = e.key === active.key;
              const label = chipLabel(`${parseIso(e.occurrence.start).day} ${monthShort(e.occurrence.start)}`, e.occurrence.name);
              return (
                <Pressable
                  key={e.key}
                  onPress={() => setActiveKey(e.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => ({
                    height: 34,
                    paddingHorizontal: 14,
                    borderRadius: 17,
                    justifyContent: 'center',
                    backgroundColor: on ? t.colors.text : t.colors.surface,
                    borderWidth: on ? 0 : 1,
                    borderColor: t.colors.border,
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  <AppText variant="label" style={{ color: on ? t.colors.background : t.colors.textSecondary }}>
                    {e.selected ? `✓ ${label}` : label}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md }}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heading">{active.occurrence.name}</AppText>
              <AppText variant="caption" color="textSecondary">
                {formatRange(active.occurrence.start, active.occurrence.end)}
              </AppText>
            </View>
            {!isGlossaryDay(active.occurrence.dayId) ? <Button title={prod ? 'İçeriği kaldır' : 'Günü kapat'} variant="ghost" size="small" onPress={closeDay} /> : null}
          </View>

          <Card style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <AppText variant="label" style={{ flex: 1 }}>
                Paylaşım zamanı
              </AppText>
              {prod ? (
                <DateTimePicker
                  value={shareAt}
                  mode="date"
                  display="compact"
                  locale="tr-TR"
                  accentColor={t.colors.primary}
                  themeVariant={t.scheme}
                  minimumDate={today}
                  maximumDate={lastDay}
                  onChange={(_, d) => d && changeShareDate(d)}
                />
              ) : null}
              <DateTimePicker
                value={shareAt}
                mode="time"
                display="compact"
                locale="tr-TR"
                accentColor={t.colors.primary}
                themeVariant={t.scheme}
                minuteInterval={5}
                onChange={(_, d) => d && changeShareTime(d)}
              />
            </View>
            <AppText variant="caption" color="textSecondary">
              {plannedLabel && !Number.isNaN(plannedLabel.getTime())
                ? `Onaylayınca ${plannedLabel.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} ${formatTime(plannedLabel.getHours(), plannedLabel.getMinutes())}'da paylaşım hatırlatması gelir.`
                : ''}
            </AppText>
          </Card>

          {noImage(active) ? (
            <Card style={{ gap: t.spacing.md, alignItems: 'center', paddingVertical: t.spacing.xl }}>
              <AppText variant="heading" align="center">
                Konuya uygun görsel bulunamadı
              </AppText>
              <AppText variant="callout" color="textSecondary" align="center">
                {noImageText(active.imageNote)}
              </AppText>
              <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
                <Button title="Yeniden dene" icon="refresh" size="small" onPress={retryImages} />
                <Button title="Kendi görselimi ekle" icon="image" variant="secondary" size="small" onPress={addExternal} />
              </View>
            </Card>
          ) : active.items.length === 0 ? (
            <View
              style={{
                alignSelf: 'center',
                width: cardW,
                aspectRatio: 4 / 5,
                borderRadius: t.radius.lg,
                backgroundColor: t.colors.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
                gap: t.spacing.sm,
              }}
            >
              <ActivityIndicator color={t.colors.textSecondary} />
              <AppText variant="caption" color="textSecondary" align="center" style={{ paddingHorizontal: t.spacing.lg }}>
                {generatingHere ? 'Görseller üretiliyor ve denetleniyor…' : es.currentKey ? 'Sırada: önce şu an üretilen gün bitecek, sonra bu günün görselleri hazırlanacak.' : 'Görseller hazırlanacak…'}
              </AppText>
            </View>
          ) : (
            <View style={{ gap: t.spacing.sm }}>
              <ScrollView
                ref={carousel}
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={cardW + gap}
                decelerationRate="fast"
                style={{ marginHorizontal: -pad }}
                contentContainerStyle={{ paddingHorizontal: side, gap }}
                onMomentumScrollEnd={(ev) => setIndex(Math.round(ev.nativeEvent.contentOffset.x / (cardW + gap)))}
              >
                {active.items.map((it, i) => (
                  <Pressable
                    key={it.id}
                    onPress={() => {
                      setIndex(i);
                      carousel.current?.scrollTo({ x: i * (cardW + gap), animated: true });
                    }}
                    accessibilityLabel={`Alternatif ${i + 1}`}
                    style={{
                      width: cardW,
                      aspectRatio: 4 / 5,
                      borderRadius: t.radius.lg,
                      overflow: 'hidden',
                      backgroundColor: t.colors.surfaceMuted,
                      borderWidth: i === index ? 3 : 0,
                      borderColor: t.colors.primary,
                      opacity: i === index ? 1 : 0.6,
                    }}
                  >
                    {it.kind === 'video' ? (
                      i === index ? (
                        <LoopingVideo uri={mediaUri(it.fileName)} style={{ flex: 1 }} />
                      ) : (
                        <MediaThumb fileName={it.fileName} kind="video" thumbFile={it.thumbFile} style={{ width: cardW, height: (cardW * 5) / 4 }} />
                      )
                    ) : brand && prefs ? (
                      <PostCanvas
                        width={cardW - (i === index ? 6 : 0)}
                        imageUri={mediaUri(it.fileName)}
                        template={templateOf(it.template)}
                        prefs={prefs}
                        brand={brand}
                        headline={headline}
                      />
                    ) : (
                      <Image source={{ uri: mediaUri(it.fileName) }} style={{ flex: 1 }} contentFit="cover" transition={200} />
                    )}
                  </Pressable>
                ))}
                {generatingHere ? (
                  <View
                    style={{
                      width: cardW,
                      aspectRatio: 4 / 5,
                      borderRadius: t.radius.lg,
                      backgroundColor: t.colors.surfaceMuted,
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: t.spacing.sm,
                    }}
                  >
                    <ActivityIndicator color={t.colors.textSecondary} />
                    <AppText variant="caption" color="textSecondary">
                      Üretiliyor…
                    </AppText>
                  </View>
                ) : null}
              </ScrollView>

              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 }}>
                {active.items.map((it, i) => (
                  <View
                    key={it.id}
                    style={{
                      width: i === index ? 18 : 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: i === index ? t.colors.primary : t.colors.borderStrong,
                    }}
                  />
                ))}
                <AppText variant="caption" color="textSecondary" style={{ marginLeft: 6 }}>
                  Alternatif {index + 1} / {active.items.length}
                </AppText>
              </View>
              {item ? (
                <AppText variant="caption" color="textTertiary" align="center">
                  {itemSourceLabel(item)}
                </AppText>
              ) : null}
              {item?.kind === 'video' ? (
                <AppText variant="caption" color="textTertiary" align="center">
                  Hazır video şablonsuz, olduğu gibi paylaşılır.
                </AppText>
              ) : null}
              {item && prefs && item.kind !== 'video' ? (
                <View style={{ flexDirection: 'row', justifyContent: 'center', gap: t.spacing.xs, flexWrap: 'wrap' }}>
                  {TEMPLATES.filter((tp) => isEnabled(prefs, tp.id) || templateOf(item.template) === tp.id).map((tp) => {
                    const on = templateOf(item.template) === tp.id;
                    return (
                      <Pressable
                        key={tp.id}
                        onPress={() => changeTemplate(tp.id)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={`Şablon: ${tp.name}`}
                        style={{
                          height: 30,
                          paddingHorizontal: 12,
                          borderRadius: 15,
                          justifyContent: 'center',
                          backgroundColor: on ? t.colors.infoSoft : 'transparent',
                          borderWidth: 1,
                          borderColor: on ? t.colors.primary : t.colors.border,
                        }}
                      >
                        <AppText variant="caption" color={on ? 'primary' : 'textSecondary'}>
                          {tp.name}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          )}

          <Card style={{ gap: t.spacing.md }}>
            {active.text?.body ? (
              <>
                <AppText variant="callout">{active.text.body}</AppText>
                {active.text.hashtags ? (
                  <AppText variant="caption" color="primary" style={{ fontFamily: t.fonts.medium }}>
                    {active.text.hashtags}
                  </AppText>
                ) : null}
                {banned.length > 0 ? (
                  <AppText variant="caption" color="danger">
                    Metinde kullanılmaması gereken ifade var: {banned.join(', ')}. Onaylamadan önce düzenleyin ya da yenileyin.
                  </AppText>
                ) : null}
              </>
            ) : (
              <AppText variant="callout" color="textSecondary">
                {generatingHere ? 'Paylaşım metni görsellerden sonra yazılacak.' : 'Paylaşım metni henüz yazılmadı.'}
              </AppText>
            )}
            <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
              <Button title={active.text?.body ? 'Metni Yenile' : 'Metni yaz'} variant="secondary" size="small" icon="refresh" loading={textBusy} onPress={rewrite} />
              <Button
                title="Düzenle"
                variant="secondary"
                size="small"
                onPress={() => router.push({ pathname: '/metin-duzenle', params: { id: active.occurrence.dayId, start: active.occurrence.start } })}
              />
            </View>
          </Card>

          {/* Kaynak kontrolü yalnızca bir sorun ya da yeni mevzuat varsa görünür. */}
          {prod && (issues.length > 0 || sourceAlerts.length > 0) ? (
            <Card style={{ gap: t.spacing.sm }}>
              <AppText variant="label">Kaynak kontrolü</AppText>
              <AppText variant="caption" color="textSecondary">
                Metin yalnızca bilgi tabanındaki bilgilerle ({prod.product.source}) yazılır; paylaşım metninde kaynak yazmaz.
              </AppText>
              {!active.text?.body ? null : issues.length === 0 ? (
                <AppText variant="caption" color="success">
                  ✓ Kaynakta olmayan rakam ya da kesin vaat bulunmadı.
                </AppText>
              ) : (
                issues.map((i) => (
                  <AppText key={i.text} variant="caption" color="danger">
                    {issueLabel(i)}
                  </AppText>
                ))
              )}
              {sourceAlerts.length > 0 ? (
                <View style={{ gap: 4 }}>
                  <AppText variant="caption" color="warning">
                    Kaynak güncellemesinde bu ürünle ilgili yeni mevzuat var. Paylaşmadan önce bilgileri kontrol edin:
                  </AppText>
                  {sourceAlerts.slice(0, 3).map((a) => (
                    <AppText key={a.url} variant="caption" color="primary" onPress={() => Linking.openURL(a.url)}>
                      {a.title}
                    </AppText>
                  ))}
                </View>
              ) : null}
            </Card>
          ) : null}

          {item ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
              <Button title="Görseli sil" variant="secondary" onPress={remove} style={{ paddingHorizontal: t.spacing.lg }} />
              <Button title="Bunu seç ve onayla" flex loading={approving} disabled={banned.length > 0} onPress={approveItem} />
            </View>
          ) : null}

          <Button title="Kendi görselini ya da videonu ekle" variant="ghost" icon="image" onPress={addExternal} />
        </View>
      )}
    </Screen>
  );
}
