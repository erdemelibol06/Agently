import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, EmptyState, IconButton, Screen, SegmentedControl, showActionMenu, DateField, useLayout } from '@/components';
import { getSetting, setSetting } from '@/db/repositories';
import { parseVoice, VOICE_LABELS, VOICE_SETTING, type VoiceChoice } from '@/lib/voiceover';
import { removePoolItem, setItemTemplate, setPoolDayStatus, setShareDate, setShareTime } from '@/db/poolRepository';
import { approve, ensureCardExtras, headlineOf, regenerateText } from '@/features/content/contentService';
import { useExporter } from '@/features/templates/ExportProvider';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { usePoolEngine, usePoolState } from '@/features/pool/PoolContext';
import { itemSourceLabel } from '@/features/pool/labels';
import { usePoolData, type PoolEntry } from '@/features/pool/usePoolData';
import { PostCanvas } from '@/features/templates/PostCanvas';
import { useBrand } from '@/features/templates/useBrand';
import { defaultTemplateFor, effectiveTemplate, groupOf, isEnabled, isTemplateId, allTemplates as allTemplateDefs, templateName } from '@/lib/templates/templates';
import { formatRange } from '@/lib/calendar/engine';
import { nextWaitingKey } from '@/lib/pool/sections';
import { deleteMedia, mediaUri } from '@/lib/media';
import { LoopingVideo } from '@/features/media/LoopingVideo';
import { MediaThumb } from '@/features/media/MediaThumb';
import { setDayEnabled } from '@/db/calendarRepository';
import { deletePoolText, getPosts } from '@/db/contentRepository';
import type { TextTone } from '@/lib/ai/tone';
import { quickTemplates } from '@/lib/templates/quick';
import { isGlossaryDay } from '@/features/calendar/occurrences';
import { moveProductContent, productOf, productSourceStatus, skipProductContent } from '@/features/products/productService';
import { keyOf, PRODUCTION_DAYS } from '@/lib/pool/plan';
import { isStoryDay } from '@/lib/weeklyStories';
import { ChannelPicker } from '@/features/social/ChannelPicker';
import { ALL_CHANNELS, anyChannel, serializeChannels, type Channels } from '@/lib/social/channels';
import { DEFAULT_POST_HOUR, formatTime, fromLocalStamp, parseTime, scheduleWithTime, shareDateNote } from '@/lib/schedule';
import { checkProductText, issueLabel } from '@/lib/products';
import { animateImage, isVideoRenderAvailable } from '@/features/video/videoService';
import { quickVideo } from '@/features/video/quickVideo';
import { has3dVideo } from '@/features/video/video3d';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

/** Görsel bulunamama sebebinin kullanıcıya açıklaması. */
function noImageText(note: string | null): string {
  if (note?.startsWith('no-match')) {
    const n = Number(note.split(':')[1] ?? 0);
    return `${n > 0 ? `${n} görsel denendi, hiçbiri konuyla yeterince ilgili bulunmadığı için elendi. ` : ''}Alakasız görsel yerine görselsiz bırakıldı. Yeniden deneyebilir ya da kendi görselinizi ekleyebilirsiniz.`;
  }
  if (note === 'no-brief') return 'Bu konu için görsel tarifi yazılamadı (metin hizmetine ulaşılamadı). Biraz sonra yeniden deneyin ya da kendi görselinizi ekleyin.';
  return 'Görsel hizmetlerinden yanıt alınamadı. Biraz sonra yeniden deneyin ya da kendi görselinizi ekleyin.';
}

/** Havuz'daki bir içerik günü: görsel alternatifleri, şablon, metin, paylaşım zamanı ve onay. */
export default function PoolDayScreen() {
  const t = useTheme();
  const db = useSQLiteContext();
  const router = useRouter();
  const engine = usePoolEngine();
  const es = usePoolState();
  const params = useLocalSearchParams<{ key: string }>();
  const { entries } = usePoolData();
  const { width } = useLayout();
  const { brand, prefs } = useBrand();
  const [activeKey, setKeyState] = useState<string>(params.key);
  const [index, setIndex] = useState(0);
  const carousel = useRef<ScrollViewInstance>(null);
  const exporter = useExporter();
  const [textBusy, setTextBusy] = useState(false);
  const [approving, setApproving] = useState(false);
  const [channels, setChannels] = useState<Channels>({ ...ALL_CHANNELS });
  const [usedTemplates, setUsedTemplates] = useState<(string | null)[]>([]);
  const [allTemplates, setAllTemplates] = useState(false);
  const [animating, setAnimating] = useState(false);
  const pendingIndex = useRef<number | null>(null);

  // Öne çıkan şablonlar için son onaylanan içeriklerde kullanılan şablonlar.
  useEffect(() => {
    getPosts(db)
      .then((ps) => setUsedTemplates(ps.slice(-60).map((p) => p.template)))
      .catch(() => {});
  }, [db]);

  useEffect(() => {
    if (params.key) setKeyState(params.key);
  }, [params.key]);

  /** Gün değişince (ürün içeriği başka güne taşınınca, sıradaki güne geçince) adres de güncellenir. */
  const setActiveKey = (k: string | null) => {
    if (!k) {
      goBack();
      return;
    }
    setKeyState(k);
    setChannels({ ...ALL_CHANNELS });
    router.setParams({ key: k });
  };

  const noImage = (e: PoolEntry) => e.items.length === 0 && e.done && !!e.imageNote && e.key !== es.currentKey;

  const active: PoolEntry | undefined = (entries ?? []).find((e) => e.key === activeKey);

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
  const goTo = (i: number) => {
    if (!active) return;
    const j = Math.min(active.items.length - 1, Math.max(0, i));
    setIndex(j);
    carousel.current?.scrollTo({ x: j * (cardW + gap), animated: true });
  };
  // Yeni animasyon eklenince ona geçilir.
  useEffect(() => {
    if (pendingIndex.current === null || !active) return;
    const i = active.items.findIndex((x) => x.id === pendingIndex.current);
    if (i < 0) return;
    pendingIndex.current = null;
    setIndex(i);
    setTimeout(() => carousel.current?.scrollTo({ x: i * (cardW + gap), animated: true }), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.items.length]);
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

  /** Seçilen görselden ücretsiz animasyon: alternatiflere video olarak eklenir. */
  const animate = async () => {
    if (!item || !active || item.kind === 'video') return;
    setAnimating(true);
    try {
      const id = await animateImage(db, active.occurrence, item.fileName, headline);
      pendingIndex.current = id;
      engine.touch();
    } catch (e) {
      Alert.alert('Animasyon yapılamadı', (e as Error).message);
    } finally {
      setAnimating(false);
    }
  };

  /** Video üret: ekran değiştirmeden ücretsiz yolla (3D sahne ya da senaryo + ücretsiz video) üretip alternatiflere ekler. */
  const [videoStatus, setVideoStatus] = useState<string | null>(null);
  /** 3D videonun seslendirmesi (kadın / erkek / sessiz); ayar olarak saklanır. */
  const [voice, setVoice] = useState<VoiceChoice>('kadin');
  useEffect(() => {
    getSetting(db, VOICE_SETTING)
      .then((v) => setVoice(parseVoice(v)))
      .catch(() => {});
  }, [db]);
  const chooseVoice = (v: VoiceChoice) => {
    setVoice(v);
    void setSetting(db, VOICE_SETTING, v);
  };
  const makeVideo = async () => {
    if (!active || videoStatus) return;
    setVideoStatus('Hazırlanıyor…');
    try {
      const note = await quickVideo(db, active.occurrence, setVideoStatus);
      if (note) Alert.alert('Video hazır', note);
      engine.touch();
    } catch (e) {
      Alert.alert('Video üretilemedi', (e as Error).message);
    } finally {
      setVideoStatus(null);
    }
  };
  /** Ayrıntılı video: senaryoyu görüp değiştirmek ya da ücretli model seçmek için. */
  const detailedVideo = () => {
    if (!active) return;
    const o = active.occurrence;
    router.push({ pathname: '/video', params: { id: o.dayId, start: o.start } });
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
    const vid = item.kind === 'video';
    if (!storyOnly && !anyChannel(vid ? { ...channels, fbStory: false, igStory: false } : channels)) {
      Alert.alert('Kanal seçilmedi', 'Facebook ya da Instagram için en az bir kutucuk işaretleyin.');
      return;
    }
    if (!active.text?.body) {
      const go = await new Promise<boolean>((resolve) =>
        Alert.alert('Metin yok', 'Bu içerik paylaşım metni olmadan onaylansın mı? Metni sonra Onaylandı bölümünde de yazabilirsiniz.', [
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
      const r = await approve(db, exporter, active.occurrence, item, active.items, storyOnly ? null : serializeChannels(vid ? { ...channels, fbStory: false, igStory: false } : channels));
      engine.touch();
      if (!r.ok) {
        Alert.alert('Onaylanamadı', r.message);
        return;
      }
      const next = nextWaitingKey(
        (entries ?? []).map((e) => ({ key: e.key, hasPost: !!e.post || e.key === active.key, itemCount: e.items.length })),
        active.key,
      );
      const nextName = next ? entries?.find((e) => e.key === next)?.occurrence.name : null;
      Alert.alert(
        'Onaylandı',
        `${active.occurrence.name} içeriği Onaylandı bölümüne eklendi. Paylaşım zamanı geldiğinde bildirim alacaksınız.`,
        next && nextName
          ? [
              { text: 'Listeye dön', style: 'cancel', onPress: () => goBack() },
              { text: `Sıradaki: ${nextName}`, onPress: () => setActiveKey(next) },
            ]
          : [{ text: 'Tamam', onPress: () => goBack() }],
      );
    } finally {
      setApproving(false);
    }
  };

  const rewrite = async (tone?: TextTone) => {
    if (!active) return;
    setTextBusy(true);
    try {
      const r = await regenerateText(db, active.occurrence, tone);
      engine.touch();
      if (!r.ok) Alert.alert('Metin yazılamadı', r.message);
    } finally {
      setTextBusy(false);
    }
  };

  /** "Metni yenile": aynı üslupla yeniden ya da bu seferlik daha kısa / samimi / resmî. Sözlük metni sabittir. */
  const rewriteMenu = () => {
    if (!active) return;
    if (!active.text?.body || isGlossaryDay(active.occurrence.dayId)) {
      rewrite();
      return;
    }
    showActionMenu('Metni yenile', [
      { label: 'Yeniden yaz', onPress: () => rewrite() },
      { label: 'Daha kısa', onPress: () => rewrite('kisa') },
      { label: 'Daha samimi', onPress: () => rewrite('samimi') },
      { label: 'Daha resmî', onPress: () => rewrite('resmi') },
    ], 'Seçtiğiniz üslup yalnızca bu metin için kullanılır; Metin tonu ayarı değişmez.');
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
      'Bu gün için içerik hazırlanmaz; alternatif görseller ve taslak metin silinir. Tekrar açmak için İçerik > Önemli günler.',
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

  // Paylaşım zamanı: ürün içeriklerinde tarih değişince içerik takvimde yeni güne taşınır; özel gün ve sözlükte
  // gün yerinde kalır, yalnızca hatırlatmanın geleceği gün (share_date) değişir.
  const shareDay = active ? (prod ? active.occurrence.start : (active.shareDate ?? active.occurrence.start)) : '';
  const shareAt = (() => {
    if (!active) return new Date();
    const [y, mo, d] = shareDay.split('-').map(Number);
    const tm = parseTime(active.shareTime) ?? { h: DEFAULT_POST_HOUR, m: 0 };
    return new Date(y, mo - 1, d, tm.h, tm.m);
  })();
  const plannedLabel = active ? fromLocalStamp(scheduleWithTime(shareDay, active.shareTime)) : null;
  const storyOnly = !!active && isStoryDay(active.occurrence.dayId);
  const dayNote = active && !prod ? shareDateNote(active.occurrence.start, active.occurrence.end, active.shareDate) : null;
  const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const windowEnd = new Date(today.getTime() + (PRODUCTION_DAYS - 1) * 86400_000);
  const occEnd = active ? new Date(`${active.occurrence.end}T00:00:00`) : windowEnd;
  const lastDay = occEnd > windowEnd ? occEnd : windowEnd;

  const changeShareDate = async (d: Date) => {
    if (!active) return;
    const o = active.occurrence;
    const to = toIso(d);
    if (!prod) {
      // Özel günün kendi tarih aralığındaki bir gün seçilirse ayrı kayıt tutulmaz (ilk gün değilse kaydedilir).
      await setShareDate(db, o.dayId, o.start, o.end, to === o.start ? null : to);
      engine.touch();
      return;
    }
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

  /** Günün kendi bilgileri (ürün, sözlük terimi ya da özel gün) için düzenleme ekranı. */
  const editDay = () => {
    if (!active) return;
    const o = active.occurrence;
    if (prod) router.push({ pathname: '/urunler/[id]', params: { id: prod.product.id } });
    else if (isGlossaryDay(o.dayId)) router.push({ pathname: '/sozluk/[id]', params: { id: o.dayId.slice('sozluk-'.length), start: o.start } });
    else router.push({ pathname: '/gun/[id]', params: { id: o.dayId, start: o.start, end: o.end, estimated: o.estimated ? '1' : '0' } });
  };

  /** Sağ üstteki ⋯ menüsü: sık kullanılmayan işlemler. */
  const moreMenu = () => {
    if (!active) return;
    showActionMenu(active.occurrence.name, [
      { label: 'Kendi görselini ya da videonu ekle', onPress: addExternal },
      { label: prod ? 'Ürün bilgilerini düzenle' : 'Gün bilgilerini düzenle', onPress: editDay },
      ...(isGlossaryDay(active.occurrence.dayId) ? [] : [{ label: prod ? 'İçeriği takvimden kaldır' : 'Günü kapat', destructive: true, onPress: closeDay }]),
    ]);
  };

  const templateChip = (id: string, name: string, on: boolean) => (
    <Pressable
      key={id}
      onPress={() => changeTemplate(id)}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`Şablon: ${name}`}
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
        {name}
      </AppText>
    </Pressable>
  );

  const templateChips = () => {
    if (!item || !prefs || item.kind === 'video' || !active) return null;
    const current = templateOf(item.template);
    const cat = active.occurrence.category;
    const { top, rest } = quickTemplates({
      enabled: allTemplateDefs().filter((tp) => isEnabled(prefs, tp.id)).map((tp) => tp.id),
      current,
      defaults: [defaultTemplateFor(prefs, cat)],
      used: usedTemplates,
      weights: prefs.weights,
    });
    const nameOf = templateName;
    return (
      <View style={{ gap: t.spacing.sm }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: t.spacing.xs, flexWrap: 'wrap' }}>
          {top.map((id) => templateChip(id, nameOf(id), id === current))}
          {rest.length > 0 && !allTemplates ? (
            <Pressable
              onPress={() => setAllTemplates(true)}
              accessibilityRole="button"
              style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <AppText variant="caption" color="primary" style={{ fontFamily: t.fonts.semibold }}>
                Diğer şablonlar · {rest.length}
              </AppText>
            </Pressable>
          ) : null}
        </View>
        {allTemplates && rest.length > 0 ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: t.spacing.xs, flexWrap: 'wrap' }}>
            {rest.map((id) => templateChip(id, nameOf(id), id === current))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen hasNativeHeader>
      {entries === null ? (
        <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.huge }} />
      ) : !active ? (
        <EmptyState
          icon="grid"
          title="Bu içerik havuzda değil"
          message="Gün kapatılmış, içerik kaldırılmış ya da tarihi geçmiş olabilir."
          action={<Button title="Havuz'a dön" variant="secondary" onPress={() => router.navigate('/havuz')} />}
        />
      ) : active.post ? (
        <View style={{ gap: t.spacing.lg }}>
          <AppText variant="title">{active.occurrence.name}</AppText>
          <Card style={{ gap: t.spacing.md }}>
            <AppText color="textSecondary">Bu içerik onaylandı ve Onaylandı bölümünde. Görseli, metni ve paylaşım zamanını oradan değiştirebilirsiniz.</AppText>
            <Button title="İçeriği aç" variant="secondary" onPress={() => router.replace({ pathname: '/hazir/[id]', params: { id: String(active.post!.id) } })} />
          </Card>
        </View>
      ) : (
        <View style={{ gap: t.spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.md }}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heading">{active.occurrence.name}</AppText>
              <AppText variant="caption" color="textSecondary">
                {formatRange(active.occurrence.start, active.occurrence.end)}
              </AppText>
            </View>
            {active.items.length > 0 ? <IconButton icon="refresh" label="Görselleri yenile" onPress={regenerate} /> : null}
            <IconButton icon="more" label="Diğer işlemler" onPress={moreMenu} />
          </View>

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
                <Button title={videoStatus ? 'Video hazırlanıyor…' : has3dVideo(active.occurrence) ? '3D video üret' : 'Video üret'} icon="play" variant="secondary" size="small" loading={!!videoStatus} disabled={!!videoStatus} onPress={makeVideo} />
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
                {generatingHere ? 'Görseller üretiliyor ve denetleniyor…' : es.currentKey ? 'Sırada: önce şu an üretilen gün bitecek, sonra bu günün görselleri hazırlanacak.' : 'Görseller hazırlanıyor…'}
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
                // Web'de (fare, dokunmatik yüzey) momentum olayı gelmez: kaydırma sırasında ortadaki görsel seçilir.
                onScroll={(ev) => {
                  const n = active.items.length;
                  const i = Math.min(n - 1, Math.max(0, Math.round(ev.nativeEvent.contentOffset.x / (cardW + gap))));
                  if (i !== index) setIndex(i);
                }}
                scrollEventThrottle={50}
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
                {active.items.length > 1 ? (
                  <IconButton icon="chevronLeft" label="Önceki alternatif" size={32} onPress={() => goTo(index - 1)} />
                ) : null}
                {active.items.map((it, i) => (
                  <Pressable key={it.id} onPress={() => goTo(i)} accessibilityLabel={`Alternatif ${i + 1}`} hitSlop={6}>
                    <View
                      style={{
                        width: i === index ? 18 : 8,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: i === index ? t.colors.primary : t.colors.borderStrong,
                      }}
                    />
                  </Pressable>
                ))}
                <AppText variant="caption" color="textSecondary" style={{ marginLeft: 6 }}>
                  Alternatif {index + 1} / {active.items.length}
                </AppText>
                {active.items.length > 1 ? (
                  <IconButton icon="chevronRight" label="Sonraki alternatif" size={32} onPress={() => goTo(index + 1)} />
                ) : null}
              </View>
              {item ? (
                <AppText variant="caption" color="textTertiary" align="center">
                  {itemSourceLabel(item)}
                </AppText>
              ) : null}
              {item?.kind === 'video' ? (
                <AppText variant="caption" color="textTertiary" align="center">
                  {item.providerName === 'Animasyon'
                    ? 'Animasyon logolu açılış ve iletişim bilgili kapanışla hazırlanır; olduğu gibi paylaşılır.'
                    : item.providerName === '3D video'
                      ? '3D video: kamera ürünün sahnesinde teminatları dolaşır; seçildiyse Türkçe seslendirmeli, logolu açılış ve iletişim kapanışıyla olduğu gibi paylaşılır.'
                    : 'Video olduğu gibi paylaşılır (şablon eklenmez).'}
                </AppText>
              ) : null}
              {templateChips()}
              <Card style={{ gap: t.spacing.sm }}>
                <AppText variant="label">Üret</AppText>
                <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
                  <Button title="Görsel üret" icon="refresh" variant="secondary" size="small" disabled={!!generatingHere} onPress={regenerate} />
                  <Button
                    title={animating ? 'Hazırlanıyor…' : 'Animasyon üret'}
                    icon="play"
                    variant="secondary"
                    size="small"
                    loading={animating}
                    disabled={!isVideoRenderAvailable() || !item || item.kind === 'video'}
                    onPress={animate}
                  />
                  <Button title={videoStatus ? 'Video hazırlanıyor…' : has3dVideo(active.occurrence) ? '3D video üret' : 'Video üret'} icon="play" variant="secondary" size="small" loading={!!videoStatus} disabled={!!videoStatus} onPress={makeVideo} />
                </View>
                {has3dVideo(active.occurrence) ? (
                  <SegmentedControl
                    accessibilityLabel="3D video seslendirmesi"
                    options={(Object.keys(VOICE_LABELS) as VoiceChoice[]).map((v) => ({ value: v, label: VOICE_LABELS[v] }))}
                    value={voice}
                    onChange={chooseVoice}
                  />
                ) : null}
                {videoStatus ? (
                  <AppText variant="caption" color="primary">
                    {videoStatus}
                  </AppText>
                ) : null}
                <AppText variant="caption" color="textTertiary">
                  Görsel: mevcut alternatiflerin yerine 3 yeni görsel. Animasyon: seçili görselden ücretsiz, yaklaşık 7 saniyelik hareketli Reels
                  {isVideoRenderAvailable() ? '' : " (iPhone uygulamasında ve web'de çalışır; Expo Go'da ve Android'de yok)"}. Video: {has3dVideo(active.occurrence) ? `ürünün 3D sahnesinde teminatları dolaşan, ${voice === 'kapali' ? 'yaklaşık 25' : 'yaklaşık 30-40'} saniyelik Reels${voice === 'kapali' ? '' : ', Türkçe seslendirmeli (Gemini anahtarıyla)'} (ücretsiz)` : 'senaryo yazılır, ücretsiz yolla video üretilir'}; beğenmezseniz yeniden üretin. Animasyon ve video alternatiflere eklenir.
                </AppText>
                <Button title="Ayrıntılı video (senaryo, ücretli modeller)" variant="ghost" size="small" onPress={detailedVideo} />
              </Card>
            </View>
          )}

          {storyOnly ? (
            <Card style={{ gap: t.spacing.xs }}>
              <AppText variant="label">Yalnızca hikâye</AppText>
              <AppText variant="caption" color="textSecondary">
                Bu içerik akışa gönderi olarak düşmez; hikâye (9:16) biçiminde Facebook ve Instagram hikâyesinde paylaşılır. Metin gerekmez. Ayar: Ayarlar › Haftalık hikâyeler.
              </AppText>
            </Card>
          ) : (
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
              <Button title={active.text?.body ? 'Metni yenile' : 'Metni yaz'} variant="secondary" size="small" icon="refresh" loading={textBusy} onPress={rewriteMenu} />
              <Button
                title="Düzenle"
                variant="secondary"
                size="small"
                onPress={() => router.push({ pathname: '/metin-duzenle', params: { id: active.occurrence.dayId, start: active.occurrence.start } })}
              />
            </View>
          </Card>
          )}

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

          <Card style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <AppText variant="label" style={{ flex: 1 }}>
                Paylaşım zamanı
              </AppText>
              <DateField
                value={shareAt}
                mode="date"
                minimumDate={today}
                maximumDate={lastDay}
                onChange={(d) => changeShareDate(d)}
              />
              <DateField
                value={shareAt}
                mode="time"
                minuteInterval={5}
                onChange={(d) => changeShareTime(d)}
              />
            </View>
            <AppText variant="caption" color="textSecondary">
              {plannedLabel && !Number.isNaN(plannedLabel.getTime())
                ? `Onaylayınca ${plannedLabel.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}, saat ${formatTime(plannedLabel.getHours(), plannedLabel.getMinutes())} için ${storyOnly ? 'hikâye paylaşımı planlanır.' : 'paylaşım hatırlatması kurulur.'}`
                : ''}
              {dayNote ? ` ${dayNote}` : ''}
            </AppText>
          </Card>

          {item && !storyOnly ? (
            <Card style={{ gap: t.spacing.sm }}>
              <AppText variant="label">Nerede paylaşılsın?</AppText>
              <ChannelPicker value={channels} onChange={setChannels} isVideo={item.kind === 'video'} />
            </Card>
          ) : null}

          {item ? (
            <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
              <Button title="Görseli sil" variant="secondary" onPress={remove} style={{ paddingHorizontal: t.spacing.lg }} />
              <Button title="Bunu seç ve onayla" flex loading={approving} disabled={banned.length > 0} onPress={approveItem} />
            </View>
          ) : null}

        </View>
      )}
      </Screen>
    </>
  );
}
