import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { isStoryDay } from '@/lib/weeklyStories';
import { AppText, Badge, Button, Card, Screen, SegmentedControl, TextField, NotFound, DateField, showActionMenu, useLayout } from '@/components';
import { getPost, updatePost, type Post } from '@/db/contentRepository';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { confirmShared } from '@/features/ready/confirmShared';
import { copyCaption, markShared, removePost, reschedule, saveAgendaTags, scheduleReminder, saveText as savePostText, sharePost } from '@/features/ready/postService';
import { shareStoriesDirect, confirmInstagramMirror, confirmScheduledFacebook, getMetaConfig, IG_STEP_LABELS, publishFacebookNow, publishInstagram, type FbResult, type IgResult, type IgStep } from '@/features/social/metaService';
import { countHashtags, type MetaConfig } from '@/lib/social/meta';
import { getSetting, getSocialAccounts, setSetting } from '@/db/repositories';
import { getLinkedInConnection, type Connection } from '@/features/social/accountsService';
import { LI_STEP_LABELS, publishLinkedIn, type LiResult, type LiStep } from '@/features/social/linkedinService';
import { parseOneTap, whereText, type OneTap } from '@/lib/social/reminder';
import { suggestAgendaTags } from '@/features/ready/agenda';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatLong } from '@/lib/calendar/engine';
import { MAX_AGENDA_TAGS, parseTagList, trimTagsToLimit } from '@/lib/hashtags';
import { mediaUri, saveToPhotos } from '@/lib/media';
import { fromLocalStamp } from '@/lib/schedule';
import { captionOf, contactLines, type CaptionContact } from '@/lib/caption';
import { feedHints, feedPreview } from '@/lib/ai/humanize';
import { getCaptionContact } from '@/features/content/captionContact';
import { HookPicker } from '@/features/hooks/HookPicker';
import { applyHook } from '@/lib/ai/hooks';
import { useTheme } from '@/theme';
import { useVideoPlayer, VideoView } from 'expo-video';
import { goBack } from '@/lib/goBack';
import { ChannelPicker } from '@/features/social/ChannelPicker';
import { channelsLabel, parseChannels, serializeChannels, type Channels } from '@/lib/social/channels';

const IG_HINT_KEY = 'ig_account_hint_off';

function liBadge(p: Post): { label: string; tone: 'success' | 'info' | 'danger' | 'neutral' } {
  if (p.liStatus === 'published') return { label: 'Yayınlandı', tone: 'success' };
  if (p.liStatus === 'error') return { label: 'Hata', tone: 'danger' };
  if (p.kind === 'video') return { label: 'Elle', tone: 'neutral' };
  return { label: 'Tek dokunuş', tone: 'info' };
}

type Outcome = { state: 'running' } | { state: 'ok'; url: string | null; note?: string } | { state: 'error'; message: string };
type ShareResults = { fb?: Outcome; ig?: Outcome; li?: Outcome };
type Target = 'fb' | 'ig' | 'li';

const fromFb = (r: FbResult): Outcome => (r.ok ? { state: 'ok', url: r.url, note: [r.already ? 'Daha önce paylaşılmıştı.' : '', r.storyError ?? ''].filter(Boolean).join(' ') || undefined } : { state: 'error', message: r.message });
const fromLi = (r: LiResult): Outcome => (r.ok ? { state: 'ok', url: r.url } : { state: 'error', message: r.message });
const fromIg = (r: IgResult): Outcome =>
  r.ok ? { state: 'ok', url: r.permalink, note: r.storyError ? `Hikâye paylaşılamadı: ${r.storyError}` : undefined } : { state: 'error', message: r.message };

function PostVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls playsInline />;
}

export default function PostScreen() {
  const { id, publish, paylas } = useLocalSearchParams<{ id: string; publish?: string; paylas?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const { width: winW } = useLayout();
  const router = useRouter();
  const engine = usePoolEngine();
  const [post, setPost] = useState<Post | null>(null);
  const [missing, setMissing] = useState(false);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [format, setFormat] = useState<'post' | 'story'>('post');
  const [agenda, setAgenda] = useState('');
  const [agendaBusy, setAgendaBusy] = useState(false);
  const [meta, setMeta] = useState<MetaConfig | null>(null);
  const [igStep, setIgStep] = useState<IgStep | null>(null);
  const [results, setResults] = useState<ShareResults | null>(null);
  const [li, setLi] = useState<Connection | null>(null);
  const [liStep, setLiStep] = useState<LiStep | null>(null);
  const [handles, setHandles] = useState<{ x: string; tiktok: string; instagram: string }>({ x: '', tiktok: '', instagram: '' });
  const [igHintOff, setIgHintOff] = useState(false);
  const [contact, setContact] = useState<CaptionContact | null>(null);
  const autoStarted = useRef(false);
  const shareStarted = useRef(false);
  const autoShareRef = useRef<(() => void) | null>(null);

  const load = useCallback(async () => {
    getCaptionContact(db).then(setContact).catch(() => setContact(null));
    // Planlı Facebook gönderisi uygulama kapalıyken yayınlandıysa durumu ve saati Facebook'tan alınır.
    await confirmScheduledFacebook(db, Number(id)).catch(() => null);
    // GitHub aktarımı Instagram'da paylaştıysa sonuç kartında görünsün.
    await confirmInstagramMirror(db, Number(id)).catch(() => null);
    const [p, m, l, accounts] = await Promise.all([getPost(db, Number(id)), getMetaConfig(db), getLinkedInConnection(db), getSocialAccounts(db).catch(() => [])]);
    setPost(p);
    setMissing(!p);
    setMeta(m);
    setLi(l);
    const h = (k: string) => accounts.find((a) => a.platform === k)?.value ?? '';
    setHandles({ x: h('x'), tiktok: h('tiktok'), instagram: h('instagram') });
    setIgHintOff((await getSetting(db, IG_HINT_KEY).catch(() => null)) === '1');
    if (p) {
      setBody(p.body);
      setTags(p.hashtags);
      setAgenda(p.agendaTags);
    }
  }, [db, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  /** Bağlı hesaplarda (Facebook, Instagram, LinkedIn) hemen yayınlar; sonuç Paylaş düğmesinin altında gösterilir. */
  const runShare = useCallback(
    async (targets: Target[]) => {
      if (!post) return;
      setResults((r) => {
        const next: ShareResults = { ...(r ?? {}) };
        for (const k of targets) next[k] = { state: 'running' };
        return next;
      });
      const set = (k: Target, o: Outcome) => setResults((r) => ({ ...(r ?? {}), [k]: o }));
      // Ağ hatası gibi beklenmeyen bir hata "Paylaşılıyor"da takılı bırakmasın; hata olarak gösterilir.
      const fail = (k: Target) => (e: unknown) => set(k, { state: 'error', message: e instanceof Error ? e.message : String(e) });
      const jobs: Promise<void>[] = [];
      if (targets.includes('fb')) jobs.push(publishFacebookNow(db, post.id).then((r) => set('fb', fromFb(r)), fail('fb')));
      if (targets.includes('ig')) {
        if (post.kind === 'video') set('ig', { state: 'error', message: "Videolar Instagram'a otomatik gönderilemiyor. Aşağıdaki \"Elle paylaş\" ile Instagram'ı seçin." });
        else {
          setIgStep('upload');
          jobs.push(
            publishInstagram(db, post.id, setIgStep)
              .then((r) => set('ig', fromIg(r)), fail('ig'))
              .finally(() => setIgStep(null)),
          );
        }
      }
      if (targets.includes('li')) {
        if (post.kind === 'video') set('li', { state: 'error', message: "Videolar LinkedIn'e otomatik gönderilemiyor. \"Elle paylaş\" ile paylaşın." });
        else {
          setLiStep('upload');
          jobs.push(
            publishLinkedIn(db, post.id, setLiStep)
              .then((r) => set('li', fromLi(r)), fail('li'))
              .finally(() => setLiStep(null)),
          );
        }
      }
      await Promise.all(jobs);
      // Gönderisi kapalı kanalda hikâye işaretliyse hikâye doğrudan paylaşılır.
      const ch = parseChannels(post.channels);
      const directFb = ch.fbStory && !ch.fbFeed && !!meta?.pageId;
      const directIg = ch.igStory && !ch.igFeed && !!meta?.igId;
      if ((directFb || directIg) && post.kind !== 'video') {
        const r = await shareStoriesDirect(db, post.id, { fb: directFb, ig: directIg }).catch((e) => ({ fb: String(e), ig: String(e) }) as { fb?: string | true; ig?: string | true });
        const errs = [typeof r.fb === 'string' ? `Facebook hikâyesi: ${r.fb}` : null, typeof r.ig === 'string' ? `Instagram hikâyesi: ${r.ig}` : null].filter(Boolean);
        if (errs.length > 0) Alert.alert('Hikâye paylaşılamadı', errs.join('\n'));
      }
      const fresh = await getPost(db, post.id).catch(() => null);
      if (fresh && fresh.status !== 'shared' && (fresh.fbStatus === 'published' || fresh.igStatus === 'published' || fresh.liStatus === 'published')) await markShared(db, post.id, true).catch(() => {});
      engine.touch();
      await load().catch(() => {});
    },
    [db, post, load, engine, meta],
  );

  const publishLi = useCallback(async () => {
    setLiStep('upload');
    try {
      const r = await publishLinkedIn(db, Number(id), setLiStep);
      await load();
      if (!r.ok) {
        Alert.alert('LinkedIn paylaşımı yapılamadı', `${r.message}\n\nİsterseniz Paylaş düğmesiyle elle paylaşabilirsiniz.`);
        return;
      }
      engine.touch();
      Alert.alert("LinkedIn'de yayınlandı", 'Gönderi LinkedIn profilinizde yayında.', r.url ? [{ text: 'Tamam' }, { text: 'Gönderiyi aç', onPress: () => Linking.openURL(r.url!) }] : undefined);
    } catch (e) {
      Alert.alert('LinkedIn paylaşımı yapılamadı', (e as Error).message);
    } finally {
      setLiStep(null);
    }
  }, [db, id, load, engine]);

  // Bildirime dokununca (publish=ig,li) Instagram'da ve/veya LinkedIn'de kendiliğinden yayınlanır; bir kez, sırayla.
  useEffect(() => {
    const wanted = parseOneTap(publish);
    if (wanted.length === 0 || autoStarted.current || !post) return;
    if (wanted.includes('ig') && !meta) return; // Meta ayarı yüklenmeden başlama.
    autoStarted.current = true;
    if (post.kind === 'video') return;
    (async () => {
      if (wanted.includes('ig') && meta?.igId && post.igStatus !== 'published') await runShare(['ig']);
      if (wanted.includes('li') && li?.sub && post.liStatus !== 'published') await publishLi();
    })();
  }, [publish, post, meta, li, runShare, publishLi]);

  // Geçmiş paylaşımdan "Şimdi paylaş": ekran açılınca Paylaş onayı kendiliğinden gelir (bir kez).
  useEffect(() => {
    if (paylas !== '1' || shareStarted.current || !post || !meta) return;
    shareStarted.current = true;
    setTimeout(() => autoShareRef.current?.(), 400);
  }, [paylas, post, meta]);

  if (!post) return missing ? <NotFound message="Bu paylaşım bulunamadı. Silinmiş olabilir." /> : null;
  const at = fromLocalStamp(post.scheduledAt);
  const banned = findBannedPhrases(body);
  const isShared = post.status === 'shared';

  const saveText = async () => {
    if (banned.length > 0) {
      Alert.alert('Metni düzeltin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
      return;
    }
    await savePostText(db, post.id, body.trim(), parseTagList(tags).join(' '));
    setEditing(false);
    load();
  };

  const agendaDirty = parseTagList(agenda).join(' ') !== parseTagList(post.agendaTags).join(' ');

  const suggest = async () => {
    setAgendaBusy(true);
    try {
      const r = await suggestAgendaTags(db, post);
      if (!r.ok) Alert.alert('Öneri alınamadı', r.message);
      else setAgenda(r.tags.join(' '));
    } finally {
      setAgendaBusy(false);
    }
  };

  const saveAgenda = async () => {
    const list = parseTagList(agenda).slice(0, MAX_AGENDA_TAGS);
    const banned = findBannedPhrases(list.join(' '));
    if (banned.length > 0) {
      Alert.alert('Etiketi düzeltin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
      return;
    }
    await saveAgendaTags(db, post.id, list.join(' '));
    load();
  };

  const isCarousel = post.slides.length > 1 && post.kind !== 'video';
  const slideW = winW - t.sizes.screenPadding * 2;

  const share = async () => {
    if (agendaDirty) await saveAgenda();
    if (isCarousel && format === 'post') {
      // Karusel: sayfalar sırayla Fotoğraflar'a kaydedilir; Instagram'da çoklu seçimle paylaşılır.
      await copyCaption(db, { ...post, agendaTags: parseTagList(agenda).slice(0, MAX_AGENDA_TAGS).join(' ') });
      const r = await saveToPhotos(post.slides);
      if (r === 'denied') {
        Alert.alert('İzin gerekli', 'Sayfaları kaydetmek için Ayarlar > Agently > Fotoğraflar iznini açın. Metin panoya kopyalandı.');
        return;
      }
      Alert.alert(
        `${post.slides.length} sayfa Fotoğraflar'a kaydedildi`,
        "Metin panoya kopyalandı. Instagram'da + > Gönderi deyin, çoklu seçimle sayfaları sırayla (kapaktan başlayarak) seçin ve açıklamaya Yapıştır'ı seçin.",
        [{ text: 'Tamam', onPress: () => confirmShared(db, post, load) }],
      );
      return;
    }
    const r = await sharePost(db, { ...post, agendaTags: parseTagList(agenda).slice(0, MAX_AGENDA_TAGS).join(' ') }, format);
    if (r === 'unavailable') {
      Alert.alert('Paylaşım açılamadı', 'Metin panoya kopyalandı.');
      return;
    }
    confirmShared(db, post, load);
  };

  /**
   * Paylaş: Instagram'ın paylaşım ekranı her zaman telefonda o an açık olan hesabı getirir; uygulamalar hesabı
   * seçemez. Ayarlarda Instagram kullanıcı adı varsa doğru hesabın nasıl seçileceği önce hatırlatılır.
   */
  const sharePrimary = () => {
    if (!handles.instagram || igHintOff) {
      share();
      return;
    }
    Alert.alert(
      `Instagram'da ${handles.instagram} seçili olsun`,
      `Instagram, telefonda o an açık olan hesapla paylaşır. Açılan Instagram ekranının üstünde "${handles.instagram.replace(/^@/, '')} olarak paylaşılıyor" yazdığını kontrol edin; başka bir hesap yazıyorsa sağ üstteki dişliye dokunup ${handles.instagram} hesabını seçin.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Bir daha gösterme', onPress: async () => (setIgHintOff(true), await setSetting(db, IG_HINT_KEY, '1').catch(() => {}), share()) },
        { text: 'Paylaş', style: 'default', onPress: share },
      ],
    );
  };

  /** X ve TikTok: ücretsiz paylaşım API'si olmadığı için tıklayarak (iOS paylaşım sayfası) paylaşılır. */
  const shareTo = (title: string, pick: string, extra: string) =>
    Alert.alert(title, `Metin panoya kopyalanır ve paylaşım sayfası açılır. ${pick} seçin, metin alanına dokunup Yapıştır deyin. ${extra}`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Devam', onPress: share },
    ]);

  const remove = () => {
    Alert.alert('İçerik silinsin mi?', 'Görsel ve metin silinir, bildirimi kaldırılır. Gün yaklaşıyorsa yeni görseller yeniden üretilebilir.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await removePost(db, post.id);
          engine.touch();
          goBack();
        },
      },
    ]);
  };

  const ch = parseChannels(post.channels);
  const autoTargets: Target[] = [];
  if (meta?.pageId && ch.fbFeed) autoTargets.push('fb');
  if (meta?.igId && ch.igFeed) autoTargets.push('ig');
  if (li?.sub) autoTargets.push('li');
  const hasDirect = !!((ch.fbStory && !ch.fbFeed && meta?.pageId) || (ch.igStory && !ch.igFeed && meta?.igId));
  const changeChannels = async (c: Channels) => {
    await updatePost(db, post.id, { channels: serializeChannels(c) });
    const fresh = await getPost(db, post.id);
    if (fresh) await scheduleReminder(db, fresh).catch(() => {});
    engine.touch();
    await load();
  };
  const sharing = !!results && Object.values(results).some((o) => o?.state === 'running');

  const outcomeOf = (k: Target): Outcome | null => {
    if (results?.[k]) return results[k]!;
    // Daha önce uygulamadan paylaşıldıysa sonuç kalıcı gösterilir; paylaşılmadan hiçbir durum gösterilmez.
    const due = at.getTime() <= Date.now();
    // Facebook'ta planlanan gönderi saati gelince Facebook tarafından yayınlanmıştır (yeniden gönderilmez).
    if (k === 'fb' && (post.fbStatus === 'published' || (post.fbStatus === 'scheduled' && due))) return { state: 'ok', url: post.fbPostId ? `https://www.facebook.com/${post.fbPostId}` : null };
    if (k === 'ig' && post.igStatus === 'published') return { state: 'ok', url: post.igPermalink };
    if (k === 'li' && post.liStatus === 'published') return { state: 'ok', url: post.liUrl };
    // Paylaşım saati geçtiyse (otomatik deneme yapıldıysa) hata da gösterilir.
    if (due) {
      if (k === 'fb' && post.fbStatus === 'error' && post.fbError) return { state: 'error', message: post.fbError };
      if (k === 'ig' && post.igStatus === 'error' && post.igError) return { state: 'error', message: post.igError };
      if (k === 'li' && post.liStatus === 'error' && post.liError) return { state: 'error', message: post.liError };
    }
    return null;
  };
  // Her hesapta yayınlanma zamanı; eski kayıtlarda planlanan saat / paylaşım zamanı kullanılır.
  const atOf = (k: Target): string | null => {
    const iso = k === 'fb' ? post.fbAt ?? (post.fbStatus === 'scheduled' || post.fbStatus === 'published' ? at.toISOString() : null) : k === 'ig' ? post.igAt ?? post.sharedAt : post.liAt ?? post.sharedAt;
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const labelOf = (k: Target) => (k === 'fb' ? `Facebook · ${meta?.pageName ?? ''}` : k === 'ig' ? `Instagram · @${meta?.igUsername ?? ''}` : `LinkedIn · ${li?.name ?? ''}`);
  const shown = autoTargets
    .map((key) => ({ key, label: labelOf(key), o: outcomeOf(key) }))
    .filter((x): x is { key: Target; label: string; o: Outcome } => x.o !== null);

  const autoShare = () => {
    const todo = autoTargets.filter((k) => outcomeOf(k)?.state !== 'ok');
    if (todo.length === 0) {
      if (!isShared && ((ch.fbStory && !ch.fbFeed && meta?.pageId) || (ch.igStory && !ch.igFeed && meta?.igId))) {
        Alert.alert('Hikâye şimdi paylaşılsın mı?', `${channelsLabel(ch)} için hikâye hemen yayınlanır.`, [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Paylaş', onPress: () => runShare([]).catch(() => {}) },
        ]);
        return;
      }
      Alert.alert('Zaten paylaşıldı', 'Bu içerik bağlı hesaplarınızda yayında. Başka bir yerde paylaşmak için "Elle paylaş"ı kullanın.');
      return;
    }
    const names = todo.map((k) => (k === 'fb' ? `Facebook (${meta?.pageName ?? 'Sayfa'})` : k === 'ig' ? `Instagram (@${meta?.igUsername ?? ''})` : `LinkedIn (${li?.name ?? ''})`));
    const where = names.length > 1 ? `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}` : names[0];
    Alert.alert('Şimdi paylaşılsın mı?', `Görsel ve metin hemen ${where} hesaplarında yayınlanır.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Paylaş',
        onPress: async () => {
          if (agendaDirty) await saveAgenda();
          await runShare(todo);
        },
      },
    ]);
  };

  // Instagram hashtag sınırı: her paylaşımdan önce denetlenir; fazlaysa uyarılır.
  const igMax = meta?.igId ? meta.igMaxTags : null;
  const agendaNow = parseTagList(agenda).slice(0, MAX_AGENDA_TAGS).join(' ');
  const tagCount = countHashtags(captionOf({ ...post, agendaTags: agendaNow }));
  const overIg = igMax !== null && tagCount > igMax && !isShared;
  const trimTags = async () => {
    if (igMax === null) return;
    await savePostText(db, post.id, post.body, trimTagsToLimit({ ...post, agendaTags: agendaNow }, igMax));
    await saveAgendaTags(db, post.id, '');
    await load();
  };
  const tagCheck = (go: () => void) => () => {
    if (!overIg || igMax === null) {
      go();
      return;
    }
    showActionMenu(
      'Hashtag sayısı fazla',
      [
        { label: 'Düzenle', onPress: () => setEditing(true) },
        { label: `İlk ${igMax} kalsın`, onPress: () => trimTags().catch(() => {}) },
        { label: 'Böyle paylaş', onPress: go },
      ],
      `Instagram gönderi başına en fazla ${igMax} hashtag kabul ediyor; bu içerikte ${tagCount} var.\n\nBöyle paylaşılırsa Instagram metninden sondaki ${tagCount - igMax} hashtag çıkarılır; Facebook ve LinkedIn'de hepsi kalır.`,
    );
  };

  // Hikâye günlerinde akışa otomatik paylaşım yok.
  autoShareRef.current = isStoryDay(post.dayId) ? null : tagCheck(autoTargets.length > 0 || hasDirect ? autoShare : sharePrimary);

  // Yalnızca hikâye (haftalık "Mutlu haftalar" / "Hayırlı cumalar"): akışa paylaşılmaz; hikâyeyi sunucu paylaşır.
  if (isStoryDay(post.dayId)) {
    const storyDone = [post.fbStatus === 'published' ? 'Facebook' : null, post.igStatus === 'published' ? 'Instagram' : null].filter(Boolean).join(' ve ');
    const storyErr = [post.fbStatus === 'error' ? post.fbError : null, post.igStatus === 'error' ? post.igError : null].filter(Boolean).join(' ');
    return (
      <Screen title={post.name} subtitle={formatLong(post.occStart)} hasNativeHeader headerRight={isShared ? <Badge label="Paylaşıldı" tone="success" /> : <Badge label="Yalnızca hikâye" />}>
        <View style={{ gap: t.spacing.lg }}>
          <Image
            source={{ uri: mediaUri(post.storyFile ?? post.fileName) }}
            style={{ width: '70%', alignSelf: 'center', aspectRatio: post.storyFile ? 9 / 16 : 4 / 5, borderRadius: t.radius.lg, backgroundColor: t.colors.surfaceMuted }}
            contentFit="cover"
          />
          {!isShared ? (
            <Card style={{ gap: t.spacing.sm }}>
              <AppText variant="label">Paylaşım zamanı</AppText>
              <DateField
                value={at}
                mode="datetime"
                minuteInterval={5}
                onChange={async (d) => {
                  await reschedule(db, post.id, d);
                  load();
                }}
              />
              <AppText variant="caption" color="textSecondary">
                Bu saatte sunucu, hikâyeyi Facebook ve Instagram hikâyesinde kendisi paylaşır (uygulama kapalıyken de). Akışa gönderi düşmez.
              </AppText>
            </Card>
          ) : (
            <Card>
              <AppText variant="body">{storyDone ? `${storyDone} hikâyesinde paylaşıldı.` : 'Paylaşıldı olarak işaretlendi.'}</AppText>
            </Card>
          )}
          {storyErr ? (
            <Card>
              <AppText variant="caption" color="danger">
                {storyErr}
              </AppText>
            </Card>
          ) : null}
          <Button
            title="Elle hikâye olarak paylaş"
            icon="share"
            variant={isShared ? 'secondary' : 'primary'}
            onPress={async () => {
              const r = await sharePost(db, post, 'story');
              if (r !== 'unavailable') confirmShared(db, post, load);
            }}
          />
          {isShared ? (
            <Button title="Paylaşılmadı olarak işaretle" variant="ghost" onPress={async () => { await markShared(db, post.id, false); load(); }} />
          ) : (
            <Button title="Paylaşıldı olarak işaretle" variant="ghost" icon="check" onPress={async () => { await markShared(db, post.id, true); load(); }} />
          )}
          <Button title="Sil" variant="danger" icon="trash" onPress={remove} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen title={post.name} subtitle={formatLong(post.occStart)} hasNativeHeader headerRight={isShared ? <Badge label="Paylaşıldı" tone="success" /> : undefined}>
      <View style={{ gap: t.spacing.lg }}>
        {post.storyFile ? (
          <SegmentedControl
            options={[
              { value: 'post', label: 'Gönderi (4:5)' },
              { value: 'story', label: 'Hikâye (9:16)' },
            ]}
            value={format}
            onChange={setFormat}
            accessibilityLabel="Paylaşım biçimi"
          />
        ) : null}
        {post.kind === 'video' ? (
          <View style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: t.radius.lg, overflow: 'hidden', backgroundColor: '#000' }}>
            <PostVideo uri={mediaUri(post.fileName)} />
          </View>
        ) : format === 'story' && post.storyFile ? (
          <Image source={{ uri: mediaUri(post.storyFile) }} style={{ width: '70%', alignSelf: 'center', aspectRatio: 9 / 16, borderRadius: t.radius.lg, backgroundColor: t.colors.surfaceMuted }} contentFit="cover" />
        ) : isCarousel ? (
          <View style={{ gap: t.spacing.xs }}>
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ borderRadius: t.radius.lg }}>
              {post.slides.map((s) => (
                <Image key={s} source={{ uri: mediaUri(s) }} style={{ width: slideW, aspectRatio: 4 / 5, backgroundColor: t.colors.surfaceMuted }} contentFit="cover" />
              ))}
            </ScrollView>
            <AppText variant="caption" color="textTertiary" align="center">
              Karusel · {post.slides.length} sayfa · kaydırarak bakın
            </AppText>
          </View>
        ) : (
          <Image source={{ uri: mediaUri(post.fileName) }} style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: t.radius.lg, backgroundColor: t.colors.surfaceMuted }} contentFit="cover" />
        )}

        {!isShared ? (
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Paylaşım zamanı (bildirim)</AppText>
            <DateField
              value={at}
              mode="datetime"
              minuteInterval={5}
              onChange={async (d) => {
                await reschedule(db, post.id, d);
                load();
              }}
            />
            <AppText variant="caption" color="textSecondary">
              {(() => {
                const list: OneTap[] = [];
                if (meta?.igId && meta.autoInstagram) list.push('ig');
                if (li?.sub && li.auto !== false) list.push('li');
                return list.length > 0 && post.kind !== 'video' ? `Bu saatte bildirim gelir; dokununca ${whereText(list)} yayınlanır.` : 'Bu saatte telefonunuza bildirim gelir; dokununca bu ekran açılır.';
              })()}
              {meta?.autoFacebook ? " Facebook'ta bu saatte kendiliğinden yayınlanır." : ''}
            </AppText>
          </Card>
        ) : null}

        {li?.sub && li.auto !== false ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="label">Otomatik paylaşım</AppText>
            {li?.sub ? (
              <View style={{ gap: t.spacing.xs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.md }}>
                  <AppText variant="callout" style={{ flex: 1 }}>
                    LinkedIn · {li.name}
                  </AppText>
                  <Badge {...liBadge(post)} />
                </View>
                {liStep ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                    <ActivityIndicator color={t.colors.primary} />
                    <AppText variant="caption" color="textSecondary">
                      {LI_STEP_LABELS[liStep]}…
                    </AppText>
                  </View>
                ) : post.kind === 'video' ? (
                  <AppText variant="caption" color="textSecondary">
                    Videolar LinkedIn'de elle paylaşılır (Paylaş düğmesi).
                  </AppText>
                ) : post.liStatus === 'published' ? (
                  post.liUrl ? (
                    <Button title="Gönderiyi aç" variant="ghost" size="small" icon="external" style={{ alignSelf: 'flex-start' }} onPress={() => Linking.openURL(post.liUrl!)} />
                  ) : null
                ) : (
                  <>
                    {post.liStatus === 'error' && post.liError ? (
                      <AppText variant="caption" color="danger">
                        {post.liError}
                      </AppText>
                    ) : (
                      <AppText variant="caption" color="textSecondary">
                        Paylaşım saatinde gelen bildirime dokunduğunuzda yayınlanır.
                      </AppText>
                    )}
                    <Button
                      title="LinkedIn'de şimdi yayınla"
                      size="small"
                      icon="share"
                      style={{ alignSelf: 'flex-start' }}
                      onPress={() =>
                        Alert.alert("LinkedIn'de şimdi yayınlansın mı?", 'Görsel ve metin hemen LinkedIn profilinizde paylaşılır.', [
                          { text: 'Vazgeç', style: 'cancel' },
                          { text: 'Yayınla', onPress: publishLi },
                        ])
                      }
                    />
                  </>
                )}
              </View>
            ) : null}
          </Card>
        ) : null}

        {overIg ? (
          <Card style={{ gap: t.spacing.sm, backgroundColor: t.colors.warningSoft }}>
            <AppText variant="bodyStrong">{`${tagCount} hashtag var; Instagram en fazla ${igMax} kabul ediyor`}</AppText>
            <AppText variant="caption">
              Düzenlemezseniz Instagram metninden sondaki {tagCount - (igMax ?? 0)} hashtag çıkarılır; Facebook ve LinkedIn'de hepsi kalır.
            </AppText>
            <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
              <Button title="Hashtagleri düzenle" size="small" variant="secondary" onPress={() => setEditing(true)} />
              <Button title={`İlk ${igMax} kalsın`} size="small" variant="secondary" onPress={() => trimTags().catch(() => {})} />
            </View>
          </Card>
        ) : null}

        <Card style={{ gap: t.spacing.md }}>
          {editing ? (
            <>
              <TextField label="Paylaşım metni" value={body} onChangeText={setBody} multiline error={banned.length > 0 ? `Kullanılmaması gereken ifade: ${banned.join(', ')}` : null} />
              <TextField label="Hashtagler" value={tags} onChangeText={setTags} multiline autoCapitalize="none" autoCorrect={false} />
              <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
                <Button title="Vazgeç" variant="secondary" onPress={() => { setBody(post.body); setTags(post.hashtags); setEditing(false); }} />
                <Button title="Kaydet" flex onPress={saveText} />
              </View>
            </>
          ) : (
            <>
              <AppText variant="callout">{post.body || 'Metin yok.'}</AppText>
              {contactLines(contact, post.body) ? (
                <AppText variant="caption" color="textSecondary">
                  {contactLines(contact, post.body)}
                </AppText>
              ) : null}
              {post.hashtags ? (
                <AppText variant="caption" color="primary" style={{ fontFamily: t.fonts.medium }}>
                  {captionOf(post).slice(post.body.trim().length).trim()}
                </AppText>
              ) : null}
              {tagCount > 0 ? (
                <AppText variant="caption" color={overIg ? 'warning' : 'textTertiary'}>
                  {`${tagCount} hashtag${igMax !== null ? ` · Instagram sınırı ${igMax}` : ''}`}
                </AppText>
              ) : null}
              {post.body.trim() ? (
                <View style={{ gap: 4, backgroundColor: t.colors.surfaceMuted, borderRadius: t.radius.md, padding: t.spacing.md }}>
                  <AppText variant="overline" color="textSecondary">
                    Akışta görünen kısım
                  </AppText>
                  <AppText variant="caption">
                    {feedPreview(post.body).text}
                    {feedPreview(post.body).cut ? <AppText variant="caption" color="textTertiary">{' … devamı'}</AppText> : null}
                  </AppText>
                  {feedHints(post.body).map((h) => (
                    <AppText key={h} variant="caption" color="warning">
                      {h}
                    </AppText>
                  ))}
                  {!isShared ? (
                    <HookPicker
                      mode="post"
                      src={{ topic: post.name, body: post.body }}
                      current={feedPreview(post.body).text}
                      onPick={async (h) => {
                        await savePostText(db, post.id, applyHook(post.body, h), post.hashtags);
                        await load();
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
              <Button title="Metni düzenle" variant="secondary" size="small" onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
            </>
          )}
        </Card>

        {!isShared ? (
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Gündem etiketleri</AppText>
            <AppText variant="caption" color="textSecondary">
              Paylaşımdan bir gün önce o günün gündemine göre {MAX_AGENDA_TAGS > 1 ? `${MAX_AGENDA_TAGS} etikete kadar` : 'bir etiket'} ekleyin (hava, maç, tatil…). Öneriler yapay zekâdandır; güncel olup olmadığını kontrol edin.
            </AppText>
            <TextField label="Etiketler" value={agenda} onChangeText={setAgenda} autoCapitalize="none" autoCorrect={false} placeholder="ör. KarYağışı MilliMaç" />
            <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
              <Button title="Öner" variant="secondary" icon="sparkle" loading={agendaBusy} onPress={suggest} />
              <Button title={!agendaDirty && post.agendaTags ? 'Onaylandı' : 'Etiketleri onayla'} flex disabled={!agendaDirty} onPress={saveAgenda} />
            </View>
          </Card>
        ) : null}

        {!isShared ? (
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Nerede paylaşılsın?</AppText>
            <ChannelPicker value={ch} onChange={(c) => changeChannels(c).catch(() => {})} isVideo={post.kind === 'video'} disabled={sharing} />
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          <Button
            title={copied ? 'Kopyalandı' : 'Kopyala'}
            variant="secondary"
            icon={copied ? 'check' : undefined}
            onPress={async () => {
              await copyCaption(db, { ...post, agendaTags: parseTagList(agenda).slice(0, MAX_AGENDA_TAGS).join(' ') });
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          />
          <Button title="Paylaş" icon="share" flex loading={sharing} disabled={sharing} onPress={tagCheck(autoTargets.length > 0 || hasDirect ? autoShare : sharePrimary)} />
        </View>
        {shown.length > 0 ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="label">Paylaşım sonucu</AppText>
            {shown.map(({ key, label, o }) => (
              <View key={key} style={{ gap: t.spacing.xs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.md }}>
                  <AppText variant="callout" style={{ flex: 1 }}>
                    {label}
                  </AppText>
                  <Badge
                    label={o.state === 'ok' ? 'Paylaşıldı' : o.state === 'error' ? 'Hata verdi' : 'Paylaşılıyor'}
                    tone={o.state === 'ok' ? 'success' : o.state === 'error' ? 'danger' : 'info'}
                  />
                </View>
                {o.state === 'running' ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                    <ActivityIndicator color={t.colors.primary} />
                    <AppText variant="caption" color="textSecondary">
                      {key === 'ig' && igStep ? `${IG_STEP_LABELS[igStep]}…` : 'Gönderiliyor…'}
                    </AppText>
                  </View>
                ) : o.state === 'error' ? (
                  <>
                    <AppText variant="caption" color="danger">
                      {o.message}
                    </AppText>
                    {!(key === 'ig' && post.kind === 'video') ? (
                      <Button title="Yeniden dene" variant="secondary" size="small" icon="refresh" style={{ alignSelf: 'flex-start' }} disabled={sharing} onPress={() => runShare([key])} />
                    ) : null}
                  </>
                ) : (
                  <>
                    {atOf(key) ? (
                      <AppText variant="caption" color="textSecondary">
                        {atOf(key)}
                      </AppText>
                    ) : null}
                    {o.note ? (
                      <AppText variant="caption" color="textSecondary">
                        {o.note}
                      </AppText>
                    ) : null}
                    {o.url ? (
                      <Button title="Gönderiyi aç" variant="ghost" size="small" icon="external" style={{ alignSelf: 'flex-start' }} onPress={() => Linking.openURL(o.url!)} />
                    ) : null}
                  </>
                )}
              </View>
            ))}
          </Card>
        ) : null}
        {autoTargets.length > 0 ? <Button title="Elle paylaş (paylaşım menüsü)" variant="ghost" icon="share" onPress={tagCheck(sharePrimary)} /> : null}
        {handles.x || handles.tiktok ? (
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            {handles.x ? <Button title="X'te paylaş" variant="secondary" flex onPress={() => shareTo("X'te paylaş", "X'i", 'X metni 280 karakterle sınırlar; gerekirse kısaltın.')} /> : null}
            {handles.tiktok ? <Button title="TikTok'ta paylaş" variant="secondary" flex onPress={() => shareTo("TikTok'ta paylaş", "TikTok'u", "TikTok listede yoksa Görüntüyü Kaydet'e basıp TikTok'ta + > Yükle ile seçin.")} /> : null}
          </View>
        ) : null}
        <AppText variant="caption" color="textSecondary">
          {autoTargets.length > 0
            ? `Paylaş'a basınca bağlı tüm hesaplarınızda (${autoTargets.map((k) => (k === 'fb' ? 'Facebook' : k === 'ig' ? 'Instagram' : 'LinkedIn')).join(', ')}) hemen yayınlanır; sonuç düğmenin altında görünür.${post.kind === 'video' ? ' Videolar yalnızca Facebook\'a otomatik gider; diğerleri için Elle paylaş\'ı kullanın.' : ''} X ve TikTok'un ücretsiz paylaşım bağlantısı olmadığı için onlarda Elle paylaş kullanılır.`
            : post.kind === 'video'
            ? "Paylaş'a basınca metin ve etiketler panoya kopyalanır, paylaşım menüsü videoyla açılır. Instagram'ı (Reels) ya da Facebook'u seçin, açıklama kutusuna Yapıştır'ı seçin."
            : isCarousel && format === 'post'
              ? "Paylaş'a basınca metin panoya kopyalanır ve karuselin tüm sayfaları sırayla Fotoğraflar'a kaydedilir. Instagram'da çoklu seçimle paylaşın."
              : "Paylaş'a basınca metin ve etiketler panoya kopyalanır, paylaşım menüsü görselle açılır. Instagram ya da Facebook'u seçin, açıklama kutusuna basılı tutup Yapıştır'ı seçin. Menüdeki “Görüntüyü Kaydet” ile görseli Fotoğraflar'a da kaydedebilirsiniz."}
        </AppText>

        {isShared ? (
          <Button title="Paylaşılmadı olarak işaretle" variant="ghost" onPress={async () => { await markShared(db, post.id, false); load(); }} />
        ) : (
          <Button title="Paylaşıldı olarak işaretle" variant="ghost" icon="check" onPress={async () => { await markShared(db, post.id, true); load(); }} />
        )}
        <Button title="Sil" variant="danger" icon="trash" onPress={remove} />
      </View>
    </Screen>
  );
}

export { AppErrorBoundary as ErrorBoundary } from '@/features/web/AppErrorBoundary';
