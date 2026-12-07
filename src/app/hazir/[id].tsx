import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen, SegmentedControl, TextField } from '@/components';
import { getPost, type Post } from '@/db/contentRepository';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { confirmShared } from '@/features/ready/confirmShared';
import { copyCaption, markShared, removePost, reschedule, saveAgendaTags, saveText as savePostText, sharePost } from '@/features/ready/postService';
import { getMetaConfig, IG_STEP_LABELS, publishInstagram, syncFacebook, type IgStep } from '@/features/social/metaService';
import type { MetaConfig } from '@/lib/social/meta';
import { getSetting, getSocialAccounts, setSetting } from '@/db/repositories';
import { getLinkedInConnection, type Connection } from '@/features/social/accountsService';
import { LI_STEP_LABELS, publishLinkedIn, type LiStep } from '@/features/social/linkedinService';
import { parseOneTap, whereText, type OneTap } from '@/lib/social/reminder';
import { suggestAgendaTags } from '@/features/ready/agenda';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatLong } from '@/lib/calendar/engine';
import { MAX_AGENDA_TAGS, parseTagList } from '@/lib/hashtags';
import { mediaUri, saveToPhotos } from '@/lib/media';
import { fromLocalStamp } from '@/lib/schedule';
import { captionOf } from '@/lib/caption';
import { useTheme } from '@/theme';
import { useVideoPlayer, VideoView } from 'expo-video';

function fbBadge(p: Post, at: Date): { label: string; tone: 'success' | 'info' | 'danger' | 'neutral' } {
  if (p.fbStatus === 'published' || (p.fbStatus === 'scheduled' && at.getTime() <= Date.now())) return { label: 'Yayınlandı', tone: 'success' };
  if (p.fbStatus === 'scheduled') return { label: 'Planlandı', tone: 'info' };
  if (p.fbStatus === 'error') return { label: 'Hata', tone: 'danger' };
  return { label: 'Bekliyor', tone: 'neutral' };
}

function igBadge(p: Post): { label: string; tone: 'success' | 'info' | 'danger' | 'neutral' } {
  if (p.igStatus === 'published') return { label: 'Yayınlandı', tone: 'success' };
  if (p.igStatus === 'error') return { label: 'Hata', tone: 'danger' };
  if (p.kind === 'video') return { label: 'Elle', tone: 'neutral' };
  return { label: 'Tek dokunuş', tone: 'info' };
}

const IG_HINT_KEY = 'ig_account_hint_off';

function liBadge(p: Post): { label: string; tone: 'success' | 'info' | 'danger' | 'neutral' } {
  if (p.liStatus === 'published') return { label: 'Yayınlandı', tone: 'success' };
  if (p.liStatus === 'error') return { label: 'Hata', tone: 'danger' };
  if (p.kind === 'video') return { label: 'Elle', tone: 'neutral' };
  return { label: 'Tek dokunuş', tone: 'info' };
}

function PostVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />;
}

export default function PostScreen() {
  const { id, publish } = useLocalSearchParams<{ id: string; publish?: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const { width: winW } = useWindowDimensions();
  const router = useRouter();
  const engine = usePoolEngine();
  const [post, setPost] = useState<Post | null>(null);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [format, setFormat] = useState<'post' | 'story'>('post');
  const [agenda, setAgenda] = useState('');
  const [agendaBusy, setAgendaBusy] = useState(false);
  const [meta, setMeta] = useState<MetaConfig | null>(null);
  const [igStep, setIgStep] = useState<IgStep | null>(null);
  const [fbBusy, setFbBusy] = useState(false);
  const [li, setLi] = useState<Connection | null>(null);
  const [liStep, setLiStep] = useState<LiStep | null>(null);
  const [handles, setHandles] = useState<{ x: string; tiktok: string; instagram: string }>({ x: '', tiktok: '', instagram: '' });
  const [igHintOff, setIgHintOff] = useState(false);
  const autoStarted = useRef(false);

  const load = useCallback(async () => {
    const [p, m, l, accounts] = await Promise.all([getPost(db, Number(id)), getMetaConfig(db), getLinkedInConnection(db), getSocialAccounts(db).catch(() => [])]);
    setPost(p);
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

  const publishIg = useCallback(async () => {
    setIgStep('upload');
    try {
      const r = await publishInstagram(db, Number(id), setIgStep);
      await load();
      if (!r.ok) {
        Alert.alert('Instagram paylaşımı yapılamadı', `${r.message}\n\nİsterseniz Paylaş düğmesiyle elle paylaşabilirsiniz.`);
        return;
      }
      engine.touch();
      Alert.alert(
        "Instagram'da yayınlandı",
        r.storyError ? `Gönderi yayınlandı; hikâye paylaşılamadı: ${r.storyError}` : 'Gönderi Instagram hesabınızda yayında.',
        r.permalink ? [{ text: 'Tamam' }, { text: 'Gönderiyi aç', onPress: () => Linking.openURL(r.permalink!) }] : undefined,
      );
    } finally {
      setIgStep(null);
    }
  }, [db, id, load, engine]);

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
      if (wanted.includes('ig') && meta?.igId && post.igStatus !== 'published') await publishIg();
      if (wanted.includes('li') && li?.sub && post.liStatus !== 'published') await publishLi();
    })();
  }, [publish, post, meta, li, publishIg, publishLi]);

  if (!post) return null;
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
      await copyCaption({ ...post, agendaTags: parseTagList(agenda).slice(0, MAX_AGENDA_TAGS).join(' ') });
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
    const r = await sharePost({ ...post, agendaTags: parseTagList(agenda).slice(0, MAX_AGENDA_TAGS).join(' ') }, format);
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
          router.back();
        },
      },
    ]);
  };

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
            <DateTimePicker
              value={at}
              mode="datetime"
              display="compact"
              locale="tr-TR"
              accentColor={t.colors.primary}
              themeVariant={t.scheme}
              minuteInterval={5}
              onChange={async (_, d) => {
                if (!d) return;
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

        {(meta && (meta.autoFacebook || (meta.igId && meta.autoInstagram))) || (li?.sub && li.auto !== false) ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="label">Otomatik paylaşım</AppText>
            {meta?.autoFacebook ? (
              <View style={{ gap: t.spacing.xs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.md }}>
                  <AppText variant="callout" style={{ flex: 1 }}>
                    Facebook · {meta.pageName}
                  </AppText>
                  <Badge {...fbBadge(post, at)} />
                </View>
                {post.fbStatus === 'error' && post.fbError ? (
                  <AppText variant="caption" color="danger">
                    {post.fbError}
                  </AppText>
                ) : null}
                {post.fbStatus !== 'published' && post.fbStatus !== 'scheduled' && !isShared && at.getTime() > Date.now() ? (
                  <Button
                    title={post.fbStatus === 'error' ? 'Yeniden dene' : "Facebook'ta planla"}
                    variant="secondary"
                    size="small"
                    loading={fbBusy}
                    style={{ alignSelf: 'flex-start' }}
                    onPress={async () => {
                      setFbBusy(true);
                      try {
                        await syncFacebook(db, post.id);
                        await load();
                      } finally {
                        setFbBusy(false);
                      }
                    }}
                  />
                ) : null}
              </View>
            ) : null}
            {meta?.igId && meta.autoInstagram ? (
              <View style={{ gap: t.spacing.xs }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.md }}>
                  <AppText variant="callout" style={{ flex: 1 }}>
                    Instagram · @{meta.igUsername ?? ''}
                  </AppText>
                  <Badge {...igBadge(post)} />
                </View>
                {igStep ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.sm }}>
                    <ActivityIndicator color={t.colors.primary} />
                    <AppText variant="caption" color="textSecondary">
                      {IG_STEP_LABELS[igStep]}…
                    </AppText>
                  </View>
                ) : post.kind === 'video' ? (
                  <AppText variant="caption" color="textSecondary">
                    Videolar Instagram'da elle paylaşılır (Paylaş düğmesi).
                  </AppText>
                ) : post.igStatus === 'published' ? (
                  post.igPermalink ? (
                    <Button title="Gönderiyi aç" variant="ghost" size="small" icon="external" style={{ alignSelf: 'flex-start' }} onPress={() => Linking.openURL(post.igPermalink!)} />
                  ) : null
                ) : (
                  <>
                    {post.igStatus === 'error' && post.igError ? (
                      <AppText variant="caption" color="danger">
                        {post.igError}
                      </AppText>
                    ) : (
                      <AppText variant="caption" color="textSecondary">
                        Paylaşım saatinde gelen bildirime dokunduğunuzda yayınlanır.
                      </AppText>
                    )}
                    <Button title="Instagram'da şimdi yayınla" size="small" icon="share" style={{ alignSelf: 'flex-start' }} onPress={() => {
                      Alert.alert("Instagram'da şimdi yayınlansın mı?", 'Görsel ve metin hemen hesabınızda paylaşılır.', [
                        { text: 'Vazgeç', style: 'cancel' },
                        { text: 'Yayınla', onPress: publishIg },
                      ]);
                    }} />
                  </>
                )}
              </View>
            ) : null}
            {li?.sub && li.auto !== false ? (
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
              {post.hashtags ? (
                <AppText variant="caption" color="primary" style={{ fontFamily: t.fonts.medium }}>
                  {captionOf(post).slice(post.body.trim().length).trim()}
                </AppText>
              ) : null}
              <Button title="Metni düzenle" variant="secondary" size="small" onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
            </>
          )}
        </Card>

        {!isShared ? (
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="label">Gündem etiketleri</AppText>
            <AppText variant="caption" color="textSecondary">
              Paylaşımdan bir gün önce o günün gündemine göre {MAX_AGENDA_TAGS} etikete kadar ekleyin (hava, maç, tatil…). Öneriler yapay zekâdandır; güncel olup olmadığını kontrol edin.
            </AppText>
            <TextField label="Etiketler" value={agenda} onChangeText={setAgenda} autoCapitalize="none" autoCorrect={false} placeholder="ör. KarYağışı MilliMaç" />
            <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
              <Button title="Öner" variant="secondary" icon="sparkle" loading={agendaBusy} onPress={suggest} />
              <Button title={!agendaDirty && post.agendaTags ? 'Onaylandı' : 'Etiketleri onayla'} flex disabled={!agendaDirty} onPress={saveAgenda} />
            </View>
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          <Button
            title={copied ? 'Kopyalandı' : 'Kopyala'}
            variant="secondary"
            icon={copied ? 'check' : undefined}
            onPress={async () => {
              await copyCaption({ ...post, agendaTags: parseTagList(agenda).slice(0, MAX_AGENDA_TAGS).join(' ') });
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          />
          <Button title="Paylaş" icon="share" flex onPress={sharePrimary} />
        </View>
        {handles.x || handles.tiktok ? (
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            {handles.x ? <Button title="X'te paylaş" variant="secondary" flex onPress={() => shareTo("X'te paylaş", "X'i", 'X metni 280 karakterle sınırlar; gerekirse kısaltın.')} /> : null}
            {handles.tiktok ? <Button title="TikTok'ta paylaş" variant="secondary" flex onPress={() => shareTo("TikTok'ta paylaş", "TikTok'u", "TikTok listede yoksa Görüntüyü Kaydet'e basıp TikTok'ta + > Yükle ile seçin.")} /> : null}
          </View>
        ) : null}
        <AppText variant="caption" color="textSecondary">
          {post.kind === 'video'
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
