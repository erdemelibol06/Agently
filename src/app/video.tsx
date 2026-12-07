import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, TextField } from '@/components';
import { activeTerms, findOccurrence, glossaryOccurrence, loadOccurrences, loadTerms } from '@/features/calendar/occurrences';
import { MediaThumb } from '@/features/media/MediaThumb';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { loadProducts, planProductContent, PRODUCT_CONFIG, productDayOccurrence } from '@/features/products/productService';
import { listPastPosts, type PastPost } from '@/features/social/historyService';
import { getTrends, prepareFromTrend, type StoredTrend } from '@/features/trends/trendService';
import { addVideoToDay, createTopicDay, isVideoRenderAvailable, makeAiVideo, writeVideoScript, type MadeVideo, type VideoMakeStep } from '@/features/video/videoService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatRange, todayIso, type Occurrence } from '@/lib/calendar/engine';
import type { GlossaryTerm } from '@/lib/glossary';
import { deleteMedia, makeVideoThumb, pickVideo } from '@/lib/media';
import { productOccurrence, topicsOf, topicTitle, type Product, type ProductTopic } from '@/lib/products';
import { defaultTone } from '@/lib/trends';
import { scriptAsText, type VideoScript } from '@/lib/video';
import { useTheme } from '@/theme';

const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Source = 'takvim' | 'urun' | 'sozluk' | 'gundem' | 'gecmis' | 'konu';
const SOURCES: { value: Source; label: string }[] = [
  { value: 'takvim', label: 'Takvim' },
  { value: 'urun', label: 'Sigorta ürünleri' },
  { value: 'sozluk', label: 'Sözlük' },
  { value: 'gundem', label: 'Gündem' },
  { value: 'gecmis', label: 'Geçmiş paylaşımlar' },
  { value: 'konu', label: 'Kendi konum' },
];

/** Seçilen konu: senaryo için geçici gün bilgisi; "güne ekle"de kalıcı içerik oluşturulur. */
interface Draft {
  key: string;
  label: string;
  occ: Occurrence;
  /** Yalnızca video için açılan konu (Havuz'da ayrıca görsel üretilmez). */
  onlyVideo: boolean;
  persist: () => Promise<Occurrence | null>;
}

const temp = (name: string, description: string, date: string, solemn = false): Occurrence => ({
  dayId: 'taslak',
  name,
  category: 'ozel',
  description,
  start: date,
  end: date,
  estimated: false,
  ...(solemn ? { tone: 'solemn' as const } : {}),
});

const firstLine = (s: string) => {
  const l = s.split('\n').find((x) => x.trim()) ?? '';
  return l.length > 60 ? `${l.slice(0, 60).trim()}…` : l;
};

/**
 * Konuya göre video: senaryo (yapay zekâ), ardından ücretsiz görsel modelleriyle sahne görselleri üretilip
 * 9:16 videoya dönüştürülür (TestFlight sürümünde) ya da hazır video seçilir; video, metin ve hashtaglerle Havuz'a gider.
 */
export default function VideoScreen() {
  const params = useLocalSearchParams<{ id?: string; start?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [source, setSource] = useState<Source>('takvim');
  const [days, setDays] = useState<Occurrence[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [terms, setTerms] = useState<GlossaryTerm[]>([]);
  const [trends, setTrends] = useState<StoredTrend[]>([]);
  const [past, setPast] = useState<PastPost[]>([]);
  const [product, setProduct] = useState<Product | null>(null);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [topic, setTopic] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(new Date());
  const [script, setScript] = useState<VideoScript | null>(null);
  const [scriptBy, setScriptBy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [making, setMaking] = useState<VideoMakeStep | null>(null);
  const [made, setMade] = useState<MadeVideo | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showPrompts, setShowPrompts] = useState(false);
  const canRender = isVideoRenderAvailable();

  useFocusEffect(
    useCallback(() => {
      (async () => {
        setDays(await loadOccurrences(db, todayIso(), 90));
        if (params.id && params.start) {
          const o = await findOccurrence(db, params.id, params.start);
          if (o) setDraft({ key: `${o.dayId}@${o.start}`, label: o.name, occ: o, onlyVideo: false, persist: async () => o });
        }
        setProducts((await loadProducts(db)).filter((e) => !e.hidden).map((e) => e.product));
        await loadTerms(db);
        setTerms(activeTerms());
        setTrends((await getTrends(db)).filter((x) => !x.sensitive && x.status !== 'dismissed'));
        setPast((await listPastPosts(db)).filter((p) => p.body.trim()));
      })().catch(() => {});
    }, [db, params.id, params.start]),
  );

  const iso = toIso(date);

  const choose = (d: Draft) => {
    setDraft(d);
    setScript(null);
    setNotice(null);
    if (made) {
      deleteMedia([made.fileName, made.thumbFile ?? ''].filter(Boolean));
      setMade(null);
    }
  };

  const pickDay = (o: Occurrence) => choose({ key: `${o.dayId}@${o.start}`, label: `${o.name} · ${formatRange(o.start, o.end)}`, occ: o, onlyVideo: false, persist: async () => o });

  const pickProduct = (p: Product, tp: ProductTopic) =>
    choose({
      key: `urun:${p.id}.${tp}`,
      label: topicTitle(PRODUCT_CONFIG, p, tp),
      occ: productOccurrence(PRODUCT_CONFIG, p, tp, iso),
      onlyVideo: true,
      persist: async () => productDayOccurrence(await planProductContent(db, p.id, tp, iso), iso),
    });

  const pickTerm = (term: GlossaryTerm) =>
    choose({
      key: `sozluk:${term.id}`,
      label: `${term.term} nedir?`,
      occ: glossaryOccurrence(term, iso),
      onlyVideo: true,
      persist: () => createTopicDay(db, `${term.term} nedir?`, iso, `Sigorta Sözlüğü: ${term.term}. ${term.explanation}`),
    });

  const pickTrend = (tr: StoredTrend) =>
    choose({
      key: `gundem:${tr.id}`,
      label: tr.title,
      occ: temp(tr.title, tr.newsTitle || tr.title, todayIso(), tr.kind === 'sehit'),
      onlyVideo: true,
      persist: async () => {
        const r = await prepareFromTrend(db, tr, tr.title, defaultTone(tr.kind));
        return findOccurrence(db, r.dayId, r.start);
      },
    });

  const pickPast = (p: PastPost) => {
    const name = firstLine(p.body) || 'Geçmiş paylaşım';
    const desc = `Daha önce paylaştığımız şu içeriği kısa videoyla yeniden anlat (tarih, fiyat, kampanya bilgisini taşıma): ${p.body.slice(0, 500)}`;
    choose({ key: `gecmis:${p.id}`, label: name, occ: temp(name, desc, iso), onlyVideo: true, persist: () => createTopicDay(db, name, iso, desc) });
  };

  const write = async () => {
    let d = draft;
    if (source === 'konu') {
      if (!topic.trim()) {
        Alert.alert('Konu yazın', 'Videonun konusunu yazın (ör. “Kışın araç bakımı”).');
        return;
      }
      const banned = findBannedPhrases(`${topic} ${note}`);
      if (banned.length) {
        Alert.alert('İfadeyi değiştirin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
        return;
      }
      const name = topic.trim();
      const desc = note.trim() || `Video konusu: ${name}`;
      d = { key: `konu:${name}`, label: name, occ: temp(name, desc, iso), onlyVideo: true, persist: () => createTopicDay(db, name, iso, note) };
      choose(d);
    }
    if (!d) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = await writeVideoScript(db, d.occ);
      setScript(r.script);
      setScriptBy(r.providerName);
      setNotice(r.notice);
    } catch (e) {
      Alert.alert('Senaryo yazılamadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (key: string, text: string) => {
    await Clipboard.setStringAsync(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  const makeVideo = async () => {
    if (!script) return;
    setMaking({ phase: 'image', index: 1, total: script.shots.length });
    try {
      if (made) deleteMedia([made.fileName, made.thumbFile ?? ''].filter(Boolean));
      setMade(await makeAiVideo(db, script, setMaking));
    } catch (e) {
      Alert.alert('Video oluşturulamadı', (e as Error).message);
    } finally {
      setMaking(null);
    }
  };

  /** Videoyu (oluşturulan ya da telefondan seçilen) konunun gününe ekler. */
  const addToDay = async (fileName: string, thumbFile: string | null) => {
    if (!draft) return;
    const occ = await draft.persist();
    if (!occ) throw new Error('İçerik takvime eklenemedi. Yeniden deneyin.');
    const key = await addVideoToDay(db, occ, fileName, thumbFile, draft.onlyVideo);
    engine.touch();
    setMade(null);
    router.push({ pathname: '/havuz/[key]', params: { key } });
  };

  const addMade = async () => {
    if (!made) return;
    setAdding(true);
    try {
      await addToDay(made.fileName, made.thumbFile);
    } catch (e) {
      Alert.alert('Eklenemedi', (e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const addPicked = async () => {
    if (!draft) return;
    setAdding(true);
    try {
      const res = await pickVideo('vid');
      if (res.status === 'denied') {
        Alert.alert('İzin gerekli', 'Video eklemek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
        return;
      }
      if (res.status !== 'ok') return;
      await addToDay(res.fileName, await makeVideoThumb(res.fileName));
    } catch (e) {
      Alert.alert('Eklenemedi', (e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const q = search.trim().toLocaleLowerCase('tr-TR');
  const has = (s: string) => !q || s.toLocaleLowerCase('tr-TR').includes(q);
  const lists = useMemo(
    () => ({
      takvim: days.filter((o) => has(o.name)),
      urun: products.filter((p) => has(`${p.name} ${p.short}`)),
      sozluk: terms.filter((x) => has(x.term)),
      gundem: trends.filter((x) => has(x.title)),
      gecmis: past.filter((x) => has(x.body)),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [days, products, terms, trends, past, q],
  );

  const row = (key: string, title: string, sub: string, onPress: () => void) => {
    const on = draft?.key === key;
    return (
      <Pressable
        key={key}
        onPress={onPress}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        style={{ padding: t.spacing.md, borderRadius: t.radius.md, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border, backgroundColor: on ? t.colors.infoSoft : 'transparent' }}
      >
        <AppText variant="bodyStrong" color={on ? 'primary' : 'text'} numberOfLines={2}>
          {title}
        </AppText>
        {sub ? (
          <AppText variant="caption" color="textSecondary" numberOfLines={1}>
            {sub}
          </AppText>
        ) : null}
      </Pressable>
    );
  };

  const limited = <T,>(list: T[]) => (showAll ? list : list.slice(0, 8));
  const moreButton = (n: number) =>
    n > 8 ? <Button title={showAll ? 'Daha az göster' : `Tümü (${n})`} variant="ghost" size="small" onPress={() => setShowAll((v) => !v)} /> : null;
  const empty = (text: string) => (
    <AppText variant="caption" color="textSecondary">
      {text}
    </AppText>
  );

  const datePicker = (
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
        onChange={(_, d) => {
          if (!d) return;
          setDate(d);
          // Tarih seçilen konuya da işlensin (ürün ve sözlük içerikleri bu güne planlanır).
          setDraft(null);
          setScript(null);
        }}
      />
    </View>
  );

  const sourceBody = () => {
    switch (source) {
      case 'takvim':
        return (
          <>
            {limited(lists.takvim).map((o) => row(`${o.dayId}@${o.start}`, o.name, formatRange(o.start, o.end), () => pickDay(o)))}
            {moreButton(lists.takvim.length)}
          </>
        );
      case 'urun':
        return (
          <>
            {datePicker}
            {limited(lists.urun).map((p) => (
              <View key={p.id} style={{ gap: t.spacing.xs }}>
                {row(`p:${p.id}`, p.name, p.tagline, () => setProduct(product?.id === p.id ? null : p))}
                {product?.id === p.id ? (
                  <View style={{ gap: t.spacing.xs, paddingLeft: t.spacing.md }}>
                    {topicsOf(p).map((tp) => row(`urun:${p.id}.${tp}`, topicTitle(PRODUCT_CONFIG, p, tp), '', () => pickProduct(p, tp)))}
                  </View>
                ) : null}
              </View>
            ))}
            {moreButton(lists.urun.length)}
          </>
        );
      case 'sozluk':
        return (
          <>
            {datePicker}
            {limited(lists.sozluk).map((x) => row(`sozluk:${x.id}`, x.term, x.explanation, () => pickTerm(x)))}
            {moreButton(lists.sozluk.length)}
          </>
        );
      case 'gundem':
        return lists.gundem.length === 0 ? (
          empty('Gündemde konu yok. İçerik > Gündem ekranında yenileyin.')
        ) : (
          <>
            <AppText variant="caption" color="textSecondary">
              Gündem videoları bugün için hazırlanır.
            </AppText>
            {limited(lists.gundem).map((x) => row(`gundem:${x.id}`, x.title, x.newsSource || x.newsTitle, () => pickTrend(x)))}
            {moreButton(lists.gundem.length)}
          </>
        );
      case 'gecmis':
        return lists.gecmis.length === 0 ? (
          empty('Geçmiş paylaşım yok. İçerik > Geçmiş paylaşımlar ekranından getirin.')
        ) : (
          <>
            {datePicker}
            {limited(lists.gecmis).map((x) => row(`gecmis:${x.id}`, firstLine(x.body) || 'Paylaşım', `${x.platform === 'instagram' ? 'Instagram' : 'Facebook'} · ${x.createdAt.slice(0, 10)}`, () => pickPast(x)))}
            {moreButton(lists.gecmis.length)}
          </>
        );
      case 'konu':
        return (
          <>
            <TextField label="Konu" value={topic} onChangeText={setTopic} placeholder="ör. Kışın araç bakımı ve kasko" />
            <TextField label="Ayrıntı (isteğe bağlı)" value={note} onChangeText={setNote} multiline placeholder="Videoda vurgulanmasını istediğiniz noktalar" />
            {datePicker}
          </>
        );
    }
  };

  const makingText = making ? (making.phase === 'image' ? `Sahne görseli üretiliyor (${making.index}/${making.total})…` : 'Video oluşturuluyor…') : '';

  return (
    <Screen title="Video hazırla" subtitle="Konu seçin, yapay zekâ senaryoyu yazsın ve videoyu oluştursun" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">1. Konuyu seçin</AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
            {SOURCES.map((s) => {
              const on = source === s.value;
              return (
                <Pressable
                  key={s.value}
                  onPress={() => {
                    setSource(s.value);
                    setSearch('');
                    setShowAll(false);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  style={{ paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border, backgroundColor: on ? t.colors.primary : t.colors.surface }}
                >
                  <AppText variant="callout" style={{ color: on ? t.colors.onPrimary : t.colors.text }}>
                    {s.label}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
          {source !== 'konu' ? <TextField label="Ara" value={search} onChangeText={setSearch} placeholder="Konu, ürün ya da terim adı" /> : null}
          <View style={{ gap: t.spacing.xs }}>{sourceBody()}</View>
          {draft && source !== 'konu' ? (
            <AppText variant="caption" color="primary">
              Seçilen: {draft.label}
            </AppText>
          ) : null}
          <Button title={script ? 'Senaryoyu yeniden yaz' : 'Senaryo yaz'} icon="sparkle" loading={busy} disabled={source !== 'konu' && !draft} onPress={write} />
        </Card>

        {busy && !script ? <ActivityIndicator color={t.colors.textSecondary} /> : null}

        {script ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">2. Senaryo</AppText>
            <AppText variant="caption" color="textSecondary">
              {scriptBy ? `Senaryo yapay zekâ ile yazıldı: ${scriptBy}.` : ''}
            </AppText>
            {!scriptBy ? (
              <View style={{ padding: t.spacing.md, borderRadius: t.radius.md, backgroundColor: t.colors.warningSoft, gap: t.spacing.xs }}>
                <AppText variant="bodyStrong" color="warning">
                  Yapay zekâ senaryo yazamadı; hazır kalıp gösteriliyor.
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {notice ? `${notice} ` : ''}Ayarlar {'>'} Yapay zekâ bölümünden metin hizmetlerini kontrol edip "Senaryoyu yeniden yaz"a basın.
                </AppText>
              </View>
            ) : null}
            <View style={{ gap: 4 }}>
              <AppText variant="label">Açılış yazısı</AppText>
              <AppText variant="callout">{script.hook}</AppText>
            </View>
            {script.shots.map((s, i) => (
              <View key={i} style={{ gap: t.spacing.xs, paddingTop: t.spacing.sm, borderTopWidth: 1, borderTopColor: t.colors.border }}>
                <AppText variant="label">Sahne {i + 1}</AppText>
                <AppText variant="callout">Ekran yazısı: {s.text}</AppText>
                {showPrompts ? (
                  <>
                    <AppText variant="caption" color="textSecondary" numberOfLines={4}>
                      {s.prompt}
                    </AppText>
                    <Button
                      title={copied === `s${i}` ? 'Kopyalandı' : 'İstemi kopyala'}
                      icon={copied === `s${i}` ? 'check' : undefined}
                      variant="secondary"
                      size="small"
                      onPress={() => copy(`s${i}`, s.prompt)}
                      style={{ alignSelf: 'flex-start' }}
                    />
                  </>
                ) : null}
              </View>
            ))}
            <View style={{ gap: 4, paddingTop: t.spacing.sm, borderTopWidth: 1, borderTopColor: t.colors.border }}>
              <AppText variant="label">Kapanış yazısı</AppText>
              <AppText variant="callout">{script.cta}</AppText>
            </View>
            <Button
              title={showPrompts ? 'Video istemlerini gizle' : 'Başka bir araçta üretmek için video istemleri'}
              variant="ghost"
              size="small"
              onPress={() => setShowPrompts((v) => !v)}
            />
            {showPrompts ? (
              <Button title={copied === 'all' ? 'Kopyalandı' : 'Tüm senaryoyu kopyala'} icon={copied === 'all' ? 'check' : undefined} variant="secondary" onPress={() => copy('all', scriptAsText(script))} />
            ) : null}
          </Card>
        ) : null}

        {script ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">3. Videoyu oluşturun</AppText>
            {canRender ? (
              <>
                <AppText variant="caption" color="textSecondary">
                  Her sahne için ücretsiz görsel modelleriyle dikey görsel üretilir; yavaş yakınlaşma efekti ve ekran yazılarıyla yaklaşık {3 + script.shots.length * 4 + 3.5} saniyelik 9:16 video hazırlanır. Kapanışta acente adınız yazar.
                </AppText>
                {made ? (
                  <View style={{ flexDirection: 'row', gap: t.spacing.md, alignItems: 'center' }}>
                    <MediaThumb fileName={made.fileName} kind="video" thumbFile={made.thumbFile} style={{ width: 90, height: 160, borderRadius: t.radius.sm, backgroundColor: t.colors.surfaceMuted }} />
                    <View style={{ flex: 1, gap: t.spacing.xs }}>
                      <AppText variant="bodyStrong">Video hazır · {Math.round(made.seconds)} sn</AppText>
                      <AppText variant="caption" color="textSecondary">
                        Görseller: {made.providers.join(', ')}
                      </AppText>
                    </View>
                  </View>
                ) : null}
                {making ? (
                  <View style={{ flexDirection: 'row', gap: t.spacing.sm, alignItems: 'center' }}>
                    <ActivityIndicator color={t.colors.textSecondary} />
                    <AppText variant="caption" color="textSecondary">
                      {makingText}
                    </AppText>
                  </View>
                ) : null}
                {made ? (
                  <>
                    <Button title="Videoyu güne ekle" icon="play" loading={adding} onPress={addMade} />
                    <Button title="Yeniden oluştur" variant="secondary" icon="refresh" disabled={!!making} onPress={makeVideo} />
                  </>
                ) : (
                  <Button title="Yapay zekâ ile video oluştur" icon="sparkle" loading={!!making} onPress={makeVideo} />
                )}
              </>
            ) : (
              <AppText variant="caption" color="textSecondary">
                Videoyu uygulamada oluşturma, uygulamanın TestFlight sürümünde çalışır (Expo Go'da yok). Bu sürümde "Başka bir araçta üretmek için video istemleri" ile CapCut, Canva ya da Meta AI'da üretip aşağıdan ekleyebilirsiniz.
              </AppText>
            )}
          </Card>
        ) : null}

        {draft || source === 'konu' ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">Hazır videonuzu ekleyin</AppText>
            <AppText variant="caption" color="textSecondary">
              Telefonunuzdaki bir videoyu seçin: {draft ? draft.label : 'konu'} için paylaşım metni ve hashtagler hazırlanır, video Havuz'da onayınızı bekler.
            </AppText>
            <Button title="Videoyu seç ve güne ekle" icon="play" variant={made ? 'secondary' : 'primary'} loading={adding} disabled={!draft} onPress={addPicked} />
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
