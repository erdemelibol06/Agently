import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, EmptyState, Icon, IconButton, Screen, SwitchRow, TextField, type BadgeTone } from '@/components';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { breakingOf, getPushToken, getTrendPrefs, getTrends, newsScenes, prepareFromTrend, refreshTrends, saveTrendPrefs, setTrendStatus, suggestAngles, type StoredTrend } from '@/features/trends/trendService';
import { keyOf } from '@/lib/pool/plan';
import { findOccurrence } from '@/features/calendar/occurrences';
import { quickVideo } from '@/features/video/quickVideo';
import { ANGLE_TONE_LABELS, angleTrendTone, type TrendAngle } from '@/lib/trendAngles';
import { BREAKING_HOURS, BREAKING_SOURCES, DEFAULT_TREND_PREFS, defaultTone, isExpiredPop, POP_EXPIRE_HOURS, TOPIC_LABELS, TOPIC_ORDER, topicHint, trafficLabel, trendSections, kindGroups, type BreakingSource, type TrendPrefs, type TrendTone, type TrendTopic } from '@/lib/trends';
import { SectorTrends } from '@/features/social/SectorTrends';
import { trendHashtag } from '@/lib/hashtags';
import { useTheme } from '@/theme';

const TONES: { value: TrendTone; label: string }[] = [
  { value: 'kutlama', label: 'Tebrik' },
  { value: 'bilgi', label: 'Bilgi' },
  { value: 'duyuru', label: 'Duyuru' },
  { value: 'gecmis', label: 'Geçmiş olsun' },
  { value: 'taziye', label: 'Başsağlığı' },
];
const SOURCE_ORDER: BreakingSource[] = ['trt', 'aa', 'ntv', 'google'];

/** Kartın rozeti: en önemli ilgi alanı. */
function badgeOf(tr: StoredTrend, city: string): { label: string; tone: BadgeTone } {
  if (tr.kind === 'tatil') return { label: tr.local ? `${city} · Tatil` : 'Okul tatili', tone: 'warning' };
  if (tr.kind === 'sehit') return { label: 'Şehit', tone: 'danger' };
  if (tr.feed === 'sondakika') return { label: 'Son dakika', tone: 'danger' };
  if (tr.kind === 'afet') return { label: tr.local ? `${city} · Hava/afet` : 'Hava / afet', tone: 'warning' };
  if (tr.local) return { label: city, tone: 'success' };
  if (tr.kind === 'spor') return { label: 'Spor', tone: 'info' };
  if (tr.kind === 'kultur') return { label: 'Popüler kültür', tone: 'info' };
  if (tr.kind === 'trafik') return { label: 'Trafik', tone: 'warning' };
  if (tr.kind === 'ekonomi') return { label: 'Ekonomi', tone: 'info' };
  if (tr.kind === 'sigorta') return { label: 'Sigorta', tone: 'success' };
  return { label: 'Ülke geneli', tone: 'neutral' };
}

/** "14:32" (bugün) ya da "7 Ara 14:32" */
function clock(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} ${time}`;
}

/** "2 saat önce" */
function ago(iso: string | undefined): string {
  if (!iso) return '';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(min) || min < 0) return '';
  if (min < 60) return `${Math.max(1, min)} dk önce`;
  if (min < 24 * 60) return `${Math.round(min / 60)} saat önce`;
  return `${Math.round(min / 1440)} gün önce`;
}

/**
 * Kişisel gündem: ülke geneli, acentenin şehri, şehit haberleri, okul/kar tatili, hava/afet ve spor; önem sırasına göre.
 * Tek dokunuşla görsel ve metin hazırlanıp Havuz'a eklenir.
 */
export default function TrendsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { fikir } = useLocalSearchParams<{ fikir?: string }>();
  const engine = usePoolEngine();
  const [list, setList] = useState<StoredTrend[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [headline, setHeadline] = useState('');
  const [tone, setTone] = useState<TrendTone>('bilgi');
  const [showHidden, setShowHidden] = useState(false);
  const [tokenMsg, setTokenMsg] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<TrendPrefs>(DEFAULT_TREND_PREFS);
  const [cityDraft, setCityDraft] = useState(DEFAULT_TREND_PREFS.city);
  const [editPrefs, setEditPrefs] = useState(false);
  const [filter, setFilter] = useState<TrendTopic | 'all'>('all');
  /** Açık bölümler: konu ("sehir") ve alt başlık ("sehir/spor"). Varsayılan: hepsi kapalı. */
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [scenes, setScenes] = useState<string[]>([]);
  const [sceneBusy, setSceneBusy] = useState(false);
  const [sceneAi, setSceneAi] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [angles, setAngles] = useState<TrendAngle[] | null>(null);
  const [angleBusy, setAngleBusy] = useState(false);
  const [angleNotice, setAngleNotice] = useState<string | null>(null);
  const [angle, setAngle] = useState<TrendAngle | null>(null);
  const [reelsBusy, setReelsBusy] = useState(false);
  const fikirDone = React.useRef<string | null>(null);

  const load = useCallback(async () => {
    const p = await getTrendPrefs(db);
    setPrefs(p);
    setList(await getTrends(db, p));
  }, [db]);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await refreshTrends(db);
      if (!r.ok) setError(r.message);
      else if (r.warning) setError(r.warning);
    } catch (e) {
      setError((e as Error).message);
    }
    // Yenileme başarısız olsa da kayıtlı liste gösterilir (yükleniyor göstergesinde takılı kalmasın).
    await load().catch(() => setList((l) => l ?? []));
    setBusy(false);
  }, [db, load]);

  useEffect(() => {
    getTrendPrefs(db).then((p) => setCityDraft(p.city));
  }, [db]);

  const savePrefs = async (next: TrendPrefs, refetch = false) => {
    setPrefs(next);
    await saveTrendPrefs(db, next);
    if (filter !== 'all' && !next.topics.includes(filter)) setFilter('all');
    if (refetch) await refresh();
    else await load();
  };

  const toggleTopic = (k: TrendTopic, on: boolean) => {
    const topics = on ? [...prefs.topics, k] : prefs.topics.filter((x) => x !== k);
    savePrefs({ ...prefs, topics }, on);
  };

  const saveCity = () => {
    const city = cityDraft.trim();
    if (!city || city === prefs.city) return;
    savePrefs({ ...prefs, city }, true);
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  /** Habere uygun görsel istemleri (sahneler) yapay zekâya yazdırılır; olmazsa hazır sahneler gelir. */
  const writeScenes = async (tr: StoredTrend, tn: TrendTone) => {
    setSceneBusy(true);
    try {
      const r = await newsScenes(db, tr, tn);
      setScenes(r.scenes);
      setSceneAi(r.ai);
    } finally {
      setSceneBusy(false);
    }
  };

  /** Popüler kültür: konuyu sigortaya bağlayan 3 fikir (esprili, bilgilendirici, ciddi). */
  const writeAngles = async (tr: StoredTrend) => {
    setAngleBusy(true);
    setAngle(null);
    try {
      const r = await suggestAngles(db, tr);
      setAngles(r.angles);
      setAngleNotice(r.ai ? null : `Yapay zekâya ulaşılamadı${r.notice ? ` (${r.notice})` : ''}; hazır fikirler gösteriliyor.`);
    } finally {
      setAngleBusy(false);
    }
  };

  const pickAngle = (tr: StoredTrend, a: TrendAngle) => {
    const tn = angleTrendTone(a);
    setAngle(a);
    setHeadline(a.title);
    setTone(tn);
    setScenes([]);
    writeScenes(tr, tn);
  };

  const startPrepare = (tr: StoredTrend) => {
    const tn = defaultTone(tr.kind);
    setOpen(tr.id);
    setHeadline(tr.title);
    setTone(tn);
    setScenes([]);
    setAngle(null);
    setAngles(null);
    if (tr.kind === 'kultur') writeAngles(tr);
    else writeScenes(tr, tn);
  };

  // "Bugün gündemde X" bildiriminden gelince o konunun fikirleri açılır (bir kez).
  useEffect(() => {
    if (!fikir || !list || fikirDone.current === fikir) return;
    const tr = list.find((x) => x.id === fikir);
    if (!tr) return;
    fikirDone.current = fikir;
    setFilter('all');
    startPrepare(tr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fikir, list]);

  /** Seçilen fikirle Reels: içerik bugüne eklenir, ekran değiştirmeden ücretsiz video üretilir, sonra Havuz'da açılır. */
  const [reelsStatus, setReelsStatus] = useState<string | null>(null);
  const prepareReels = async (tr: StoredTrend) => {
    setReelsBusy(true);
    try {
      const { dayId, start } = await prepareFromTrend(db, tr, headline, tone, scenes, angle ?? undefined);
      const o = await findOccurrence(db, dayId, start);
      if (!o) throw new Error('İçerik oluşturulamadı.');
      const note = await quickVideo(db, o, setReelsStatus);
      if (note) Alert.alert('Video hazır', note);
      setOpen(null);
      load();
      router.push({ pathname: '/havuz/[key]', params: { key: keyOf(dayId, start) } });
    } catch (e) {
      Alert.alert('Video üretilemedi', (e as Error).message);
    } finally {
      setReelsBusy(false);
      setReelsStatus(null);
    }
  };

  const prepare = async (tr: StoredTrend) => {
    setPreparing(true);
    try {
      const { dayId, start } = await prepareFromTrend(db, tr, headline, tone, scenes, angle ?? undefined);
      const key = keyOf(dayId, start);
      engine.touch();
      await engine.start(key);
      setOpen(null);
      load();
      router.push({ pathname: '/havuz/[key]', params: { key } });
    } catch (e) {
      Alert.alert('Hazırlanamadı', (e as Error).message);
    } finally {
      setPreparing(false);
    }
  };

  const copyToken = async () => {
    const r = await getPushToken();
    if (!r.ok) {
      setTokenMsg(r.message);
      return;
    }
    await Clipboard.setStringAsync(r.token);
    setTokenMsg('Kimlik kopyalandı. GitHub\'da EXPO_PUSH_TOKENS gizli değerine yapıştırın (GUNDEM.md, 3. adım).');
  };

  const matches = (x: StoredTrend) => filter === 'all' || x.topics.includes(filter);
  const recentBreaking = new Set(breakingOf(list ?? []).map((x) => x.id));
  // Süresi geçmiş (yalnızca son dakika olan) haberler listeden düşer.
  const stale = (x: StoredTrend) => x.topics.length === 1 && x.topics[0] === 'sondakika' && !recentBreaking.has(x.id);
  const expired = (x: StoredTrend) => isExpiredPop(x);
  const visible = (list ?? []).filter((x) => !x.sensitive && x.status !== 'dismissed' && matches(x) && !stale(x) && !expired(x));
  const countOf = (k: TrendTopic) => (list ?? []).filter((x) => !x.sensitive && x.status !== 'dismissed' && !expired(x) && x.topics.includes(k)).length;
  const topicLabel = (k: TrendTopic) => (k === 'sehir' ? prefs.city : TOPIC_LABELS[k]);
  const chips: (TrendTopic | 'all')[] = ['all', ...TOPIC_ORDER.filter((k) => prefs.topics.includes(k))];
  const hidden = (list ?? []).filter((x) => x.sensitive || x.status === 'dismissed' || expired(x));
  const showable = (x: StoredTrend) => !x.sensitive && x.status !== 'dismissed';
  const breaking = breakingOf(list ?? []).filter(showable);
  // Bölümler: "Tümü"nde her haber yalnızca ilk konusunda; son dakikada en yeni önce.
  const sections = trendSections(filter === 'all' ? TOPIC_ORDER.filter((k) => prefs.topics.includes(k)) : [filter], breaking, visible, filter === 'all').map((sec) => {
    const groups = kindGroups(sec.items);
    // Az haberli ya da tek türlü bölümde alt başlık yok.
    return { ...sec, groups: groups.length > 1 && sec.items.length > 3 ? groups : null };
  });
  const sectionKeys = sections.flatMap((sec) => [sec.topic, ...(sec.groups ?? []).map((g) => `${sec.topic}/${g.kind}`)]);
  const allOpen = sectionKeys.length > 0 && sectionKeys.every((k) => expanded.has(k));
  const toggleKey = (k: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const openKey = sections.map((sec) => sec.topic).join('|');

  // Tek konu seçilince o bölüm açılır.
  useEffect(() => {
    if (filter !== 'all') setExpanded((prev) => new Set([...prev, filter]));
  }, [filter]);

  // Açılan haber (ör. bildirimden) kapalı bir bölümdeyse bölümü ve alt başlığı açılır.
  useEffect(() => {
    if (!open) return;
    const sec = sections.find((x) => x.items.some((y) => y.id === open));
    if (!sec) return;
    const g = sec.groups?.find((x) => x.items.some((y) => y.id === open));
    setExpanded((prev) => new Set([...prev, sec.topic, ...(g ? [`${sec.topic}/${g.kind}`] : [])]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, openKey]);

  const sectionHeader = (k: string, label: string, count: number, sub: boolean) => {
    const on = expanded.has(k);
    return (
      <Pressable
        key={`h:${k}`}
        onPress={() => toggleKey(k)}
        accessibilityRole="button"
        accessibilityState={{ expanded: on }}
        accessibilityLabel={`${label}, ${count} haber, ${on ? 'kapat' : 'aç'}`}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: t.spacing.sm,
          paddingVertical: sub ? t.spacing.sm : t.spacing.md,
          paddingHorizontal: t.spacing.md,
          borderRadius: t.radius.md,
          backgroundColor: sub ? t.colors.surfaceMuted : t.colors.surface,
          borderWidth: sub ? 0 : 1,
          borderColor: t.colors.border,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        {k === 'sondakika' ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.colors.danger }} /> : null}
        <AppText variant={sub ? 'callout' : 'heading'} style={{ flex: 1, fontFamily: sub ? t.fonts.medium : undefined }}>
          {label}
        </AppText>
        <AppText variant="callout" color="textSecondary">
          {count}
        </AppText>
        <Icon name={on ? 'chevronUp' : 'chevronDown'} size={18} color={t.colors.textTertiary} strokeWidth={2} />
      </Pressable>
    );
  };

  const renderTrend = (tr: StoredTrend) => {
    const badge = badgeOf(tr, prefs.city);
    return (
    <Card key={tr.id} style={{ gap: t.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
        <AppText variant="heading" style={{ flex: 1 }} numberOfLines={2}>
          {tr.title}
        </AppText>
        {tr.status === 'used' ? <Badge label="Hazırlandı" tone="success" /> : <Badge label={badge.label} tone={badge.tone} />}
      </View>
      {tr.newsTitle ? (
        <AppText variant="callout" color="textSecondary">
          {tr.newsTitle}
          {tr.newsSource ? ` · ${tr.newsSource}` : ''}
        </AppText>
      ) : null}
      <AppText variant="caption" color="textTertiary">
        {[tr.traffic > 0 ? trafficLabel(tr.traffic) : '', !tr.newsTitle && tr.newsSource ? tr.newsSource : '', tr.feed === 'sondakika' ? clock(tr.publishedAt ?? tr.firstSeen) : '', ago(tr.publishedAt), tr.sensitive ? 'Hassas konu (siyaset, ölüm, suç…)' : '', isExpiredPop(tr) ? `${POP_EXPIRE_HOURS} saati geçti, arşivlendi` : '']
          .filter(Boolean)
          .join(' · ')}
      </AppText>
      {tr.link ? (
        <Pressable onPress={() => Linking.openURL(tr.link!).catch(() => {})} accessibilityRole="link" hitSlop={8}>
          <AppText variant="caption" color="primary">
            Haberi aç
          </AppText>
        </Pressable>
      ) : null}

      {open === tr.id && tr.kind === 'kultur' ? (
        <View style={{ gap: t.spacing.sm, marginTop: t.spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
            <AppText variant="label" style={{ flex: 1 }}>
              Paylaşım fikri seçin
            </AppText>
            {angleBusy ? <ActivityIndicator color={t.colors.textSecondary} /> : <Button title="Yeni fikirler" variant="ghost" size="small" icon="refresh" onPress={() => writeAngles(tr)} />}
          </View>
          {angleBusy && !angles ? (
            <AppText variant="caption" color="textSecondary">
              Konuyu sigortaya bağlayan 3 fikir yazılıyor…
            </AppText>
          ) : null}
          {angleNotice ? (
            <AppText variant="caption" color="warning">
              {angleNotice}
            </AppText>
          ) : null}
          {(angles ?? []).map((a, i) => {
            const on = angle === a;
            return (
              <Pressable
                key={`${a.tone}-${i}`}
                onPress={() => pickAngle(tr, a)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={{ gap: 4, padding: t.spacing.md, borderRadius: t.radius.md, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border, backgroundColor: on ? t.colors.infoSoft : 'transparent' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                  <Badge label={ANGLE_TONE_LABELS[a.tone]} tone={a.tone === 'esprili' ? 'success' : a.tone === 'ciddi' ? 'neutral' : 'info'} />
                  {a.product ? (
                    <AppText variant="caption" color="textSecondary">
                      {a.product}
                    </AppText>
                  ) : null}
                </View>
                <AppText variant="bodyStrong">{a.title}</AppText>
                <AppText variant="callout" color="textSecondary">
                  {a.idea}
                </AppText>
                {a.hook ? <AppText variant="caption">{`İlk cümle: “${a.hook}”`}</AppText> : null}
              </Pressable>
            );
          })}
          <AppText variant="caption" color="textTertiary">
            {`Oyunun/filmin adı yalnızca metinde geçer; logo, karakter ve ekran görüntüsü kullanılmaz. Kullanılmayan öneri ${POP_EXPIRE_HOURS} saat sonra arşive düşer.`}
          </AppText>
          {!angle ? <Button title="Vazgeç" variant="secondary" size="small" onPress={() => setOpen(null)} style={{ alignSelf: 'flex-start' }} /> : null}
        </View>
      ) : null}
      {open === tr.id && (tr.kind !== 'kultur' || angle) ? (
        <View style={{ gap: t.spacing.md, marginTop: t.spacing.xs }}>
          <TextField label="Görsel başlığı" value={headline} onChangeText={setHeadline} placeholder="ör. Tebrikler Fenerbahçe" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
            {TONES.map((o) => {
              const on = tone === o.value;
              return (
                <Pressable
                  key={o.value}
                  onPress={() => {
                    if (o.value === tone) return;
                    setTone(o.value);
                    writeScenes(tr, o.value);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={{ paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border, backgroundColor: on ? t.colors.infoSoft : 'transparent' }}
                >
                  <AppText variant="callout" color={on ? 'primary' : 'text'}>
                    {o.label}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ gap: t.spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
              <AppText variant="label" style={{ flex: 1 }}>
                Görsel istemleri (habere göre)
              </AppText>
              {sceneBusy ? <ActivityIndicator color={t.colors.textSecondary} /> : <Button title="Yeniden yaz" variant="ghost" size="small" icon="refresh" onPress={() => writeScenes(tr, tone)} />}
            </View>
            <AppText variant="caption" color="textSecondary">
              {sceneBusy
                ? 'Habere uygun görsel istemleri hazırlanıyor…'
                : sceneAi
                  ? 'Yapay zekâ bu habere özel 3 sahne yazdı. Görseller bu sahnelerle üretilir; isterseniz düzenleyin (İngilizce yazılır, görsel modeline gider).'
                  : 'Yapay zekâya ulaşılamadı; haberin konusuna uygun hazır sahneler kullanılacak. İsterseniz düzenleyin.'}
            </AppText>
            {scenes.map((sc, i) => (
              <TextField
                key={i}
                label={`Görsel ${i + 1}`}
                value={sc}
                multiline
                onChangeText={(x) => setScenes((list) => list.map((y, j) => (j === i ? x : y)))}
              />
            ))}
          </View>
          <AppText variant="caption" color="textSecondary">
            Bugün için bir içerik oluşturulur; 3 görsel ve paylaşım metni Havuz'da hazırlanır. Görsellerde yazı, logo, hasar ya da yaralı görüntüsü olmaz. Kulüp arması, logo ve gerçek kişi kullanılmaz.
            {tone === 'taziye' ? ' Başsağlığı paylaşımı ağırbaşlı olur; satış dili, ürün adı ve emoji içermez, şehidin adı yazılmaz.' : ''}
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            <Button title="Vazgeç" variant="secondary" onPress={() => setOpen(null)} />
            <Button title={tr.kind === 'kultur' ? 'Gönderi hazırla' : 'Hazırla'} icon="sparkle" flex loading={preparing} disabled={sceneBusy || reelsBusy} onPress={() => prepare(tr)} />
          </View>
          {tr.kind === 'kultur' ? (
            <>
              <Button title="Reels hazırla (otomatik video)" icon="play" variant="secondary" loading={reelsBusy} disabled={sceneBusy || preparing} onPress={() => prepareReels(tr)} />
              <AppText variant="caption" color="textSecondary">
                {reelsStatus ?? 'Reels: seçtiğiniz fikirle senaryo yazılır ve video ücretsiz yolla bu ekranda üretilir; bitince Havuz\'da açılır. Ücretli modeller yalnızca İçerik › Video hazırla ekranında, ücret sorularak kullanılır.'}
              </AppText>
            </>
          ) : null}
        </View>
      ) : open === tr.id ? null : (
        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          {tr.status !== 'dismissed' ? (
            <Button title="Gizle" variant="secondary" size="small" onPress={async () => { await setTrendStatus(db, tr.id, 'dismissed'); load(); }} />
          ) : (
            <Button title="Geri al" variant="secondary" size="small" onPress={async () => { await setTrendStatus(db, tr.id, 'new'); load(); }} />
          )}
          <Button
            title={tr.status === 'used' ? 'Yeniden hazırla' : 'İçerik hazırla'}
            size="small"
            icon="sparkle"
            flex
            onPress={() =>
              tr.sensitive
                ? Alert.alert('Hassas konu', 'Bu konu siyaset, ölüm ya da suç içerebilir. Kurumsal hesapta paylaşmanız önerilmez. Yine de hazırlansın mı?', [
                    { text: 'Vazgeç', style: 'cancel' },
                    { text: 'Hazırla', onPress: () => startPrepare(tr) },
                  ])
                : startPrepare(tr)
            }
          />
        </View>
      )}
    </Card>
    );
  };

  return (
    <Screen title="Gündem" subtitle={`Size özel: son dakika, ${prefs.city}, şehit haberleri, okul/kar tatili, trafik, ekonomi`} hasNativeHeader headerRight={<IconButton icon="refresh" label="Yenile" onPress={refresh} />}>
      <View style={{ gap: t.spacing.lg }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
          {chips.map((k) => {
            const on = filter === k;
            const n = k === 'all' ? null : k === 'sondakika' ? breaking.length : countOf(k);
            return (
              <Pressable
                key={k}
                onPress={() => setFilter(k)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={{ paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border, backgroundColor: on ? t.colors.primary : t.colors.surface }}
              >
                <AppText variant="callout" style={{ color: on ? t.colors.onPrimary : t.colors.text }}>
                  {k === 'all' ? 'Tümü' : `${topicLabel(k)}${n ? ` (${n})` : ''}`}
                </AppText>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => setEditPrefs((v) => !v)}
            accessibilityRole="button"
            style={{ paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, borderWidth: 1, borderColor: t.colors.border }}
          >
            <AppText variant="callout" color="primary">
              {editPrefs ? 'Kapat' : 'Konularım'}
            </AppText>
          </Pressable>
        </ScrollView>

        {editPrefs ? (
          <Card padded={false}>
            <View style={{ padding: t.spacing.lg, gap: t.spacing.sm }}>
              <AppText variant="heading">Beni ilgilendiren konular</AppText>
              <AppText variant="caption" color="textSecondary">
                Açtığınız konular Google gündem listesi, Google Haberler ve seçtiğiniz haber sitesinin son dakika akışından derlenir, en önemlisi üstte gösterilir: son dakika, şehrinizdeki okul/kar tatili, şehit haberleri, şehrinizdeki hava/afet ve trafik uyarıları, şehrinizle ilgili haberler, sigorta ve ekonomi haberleri, sonra ülke geneli. Siyaset, ölüm ve suç haberleri ayrı tutulur.
              </AppText>
              <TextField label="Şehriniz" value={cityDraft} onChangeText={setCityDraft} onBlur={saveCity} onSubmitEditing={saveCity} returnKeyType="done" placeholder="ör. Ankara" />
              {prefs.topics.includes('sondakika') ? (
                <View style={{ gap: t.spacing.xs }}>
                  <AppText variant="label">Son dakika kaynağı</AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm }}>
                    {SOURCE_ORDER.map((k) => {
                      const on = prefs.breakingSource === k;
                      return (
                        <Pressable
                          key={k}
                          onPress={() => !on && savePrefs({ ...prefs, breakingSource: k }, true)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          style={{ paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm, borderRadius: t.radius.pill, borderWidth: 1, borderColor: on ? t.colors.primary : t.colors.border, backgroundColor: on ? t.colors.infoSoft : 'transparent' }}
                        >
                          <AppText variant="callout" color={on ? 'primary' : 'text'}>
                            {BREAKING_SOURCES[k].name}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                  <AppText variant="caption" color="textSecondary">
                    Son {BREAKING_HOURS} saatin haberleri gösterilir. Siteye ulaşılamazsa Google Haberler kullanılır.
                  </AppText>
                </View>
              ) : null}
            </View>
            {TOPIC_ORDER.map((k, i) => (
              <SwitchRow
                key={k}
                title={topicLabel(k)}
                subtitle={topicHint(k, prefs.city, BREAKING_SOURCES[prefs.breakingSource].name, BREAKING_HOURS)}
                value={prefs.topics.includes(k)}
                onValueChange={(v) => toggleTopic(k, v)}
                last={i === TOPIC_ORDER.length - 1}
              />
            ))}
          </Card>
        ) : null}

        {error ? (
          <AppText variant="callout" color="danger">
            {error}
          </AppText>
        ) : null}
        {list === null || (busy && list.length === 0) ? (
          <ActivityIndicator color={t.colors.textSecondary} style={{ marginTop: t.spacing.huge }} />
        ) : (
          <>
            {sections.length === 0 ? (
              <EmptyState
                icon="sparkle"
                title={filter === 'all' ? 'Şu an öne çıkan konu yok' : `${topicLabel(filter)}: şu an haber yok`}
                message={`Biraz sonra yenileyin. Kaynak: Google Türkiye gündem listesi, Google Haberler${prefs.topics.includes('sondakika') ? ` ve ${BREAKING_SOURCES[prefs.breakingSource].name}` : ''}.`}
              />
            ) : (
              <View style={{ gap: t.spacing.sm }}>
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                  <Button
                    title={allOpen ? 'Tümünü kapat' : 'Tümünü aç'}
                    icon={allOpen ? 'chevronUp' : 'chevronDown'}
                    variant="ghost"
                    size="small"
                    onPress={() => setExpanded(allOpen ? new Set() : new Set(sectionKeys))}
                  />
                </View>
                {sections.map((sec) => (
                  <View key={sec.topic} style={{ gap: t.spacing.sm }}>
                    {sectionHeader(sec.topic, topicLabel(sec.topic), sec.items.length, false)}
                    {expanded.has(sec.topic) ? (
                      sec.groups ? (
                        <View style={{ gap: t.spacing.sm, paddingLeft: t.spacing.sm }}>
                          {sec.groups.map((g) => {
                            const k = `${sec.topic}/${g.kind}`;
                            return (
                              <View key={k} style={{ gap: t.spacing.sm }}>
                                {sectionHeader(k, g.label, g.items.length, true)}
                                {expanded.has(k) ? g.items.map(renderTrend) : null}
                              </View>
                            );
                          })}
                        </View>
                      ) : (
                        sec.items.map(renderTrend)
                      )
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {hidden.length > 0 ? (
          <Button
            title={showHidden ? 'Gizlenen, hassas ve süresi geçen konuları kapat' : `Gizlenen, hassas ve süresi geçen konular (${hidden.length})`}
            variant="ghost"
            onPress={() => setShowHidden((v) => !v)}
          />
        ) : null}
        {showHidden ? hidden.map(renderTrend) : null}

        <SectorTrends
          extraTag={(() => {
            const pop = (list ?? []).find((x) => x.kind === 'kultur' && !x.sensitive && !isExpiredPop(x));
            return pop ? trendHashtag(pop.title) : null;
          })()}
          onPrepared={async (dayId, start) => {
            const key = keyOf(dayId, start);
            engine.touch();
            await engine.start(key);
            router.push({ pathname: '/havuz/[key]', params: { key } });
          }}
        />

        {/* Gündem bildirimleri telefona (Expo) gider; web'de bu kurulum yapılamaz. */}
        {Platform.OS !== 'web' ? (
        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="heading">Otomatik bildirim</AppText>
          <AppText variant="caption" color="textSecondary">
            GitHub üzerindeki ücretsiz görev saatte bir kontrol eder ve telefonunuza bildirim gönderir: şehrinizde okul/kar tatili (sabah 06.00'dan itibaren), şehit haberi, şehrinizde hava/afet uyarısı (her biri günde en fazla bir kez), ülke genelinde çok aranan yeni konular ve popüler kültür gündemi ("Bugün gündemde X"; dokununca 3 paylaşım fikri açılır). Gece 23.00–08.00 arası bildirim gönderilmez. Siyaset, ölüm ve suç haberleri bildirilmez. Görev Ankara'ya göre ayarlıdır; başka şehir için GitHub'da GUNDEM_SEHIR değişkenini değiştirin (GUNDEM.md).
          </AppText>
          <Button title="Bildirim kimliğini kopyala" variant="secondary" icon="key" onPress={copyToken} />
          {tokenMsg ? (
            <AppText variant="caption" color="textSecondary">
              {tokenMsg}
            </AppText>
          ) : null}
        </Card>
        ) : null}
      </View>
    </Screen>
  );
}
