import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen, SegmentedControl, TextField } from '@/components';
import { getPost, updatePost, type Post } from '@/db/contentRepository';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { confirmShared } from '@/features/ready/confirmShared';
import { copyCaption, markShared, removePost, reschedule, saveAgendaTags, sharePost } from '@/features/ready/postService';
import { suggestAgendaTags } from '@/features/ready/agenda';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatLong } from '@/lib/calendar/engine';
import { MAX_AGENDA_TAGS, parseTagList } from '@/lib/hashtags';
import { mediaUri, saveToPhotos } from '@/lib/media';
import { fromLocalStamp } from '@/lib/schedule';
import { captionOf } from '@/lib/caption';
import { useTheme } from '@/theme';
import { useVideoPlayer, VideoView } from 'expo-video';

function PostVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />;
}

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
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

  const load = useCallback(async () => {
    const p = await getPost(db, Number(id));
    setPost(p);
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

  if (!post) return null;
  const at = fromLocalStamp(post.scheduledAt);
  const banned = findBannedPhrases(body);
  const isShared = post.status === 'shared';

  const saveText = async () => {
    if (banned.length > 0) {
      Alert.alert('Metni düzeltin', `Şu ifadeler kullanılmamalı: ${banned.join(', ')}.`);
      return;
    }
    await updatePost(db, post.id, { body: body.trim(), hashtags: parseTagList(tags).join(' ') });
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
              Bu saatte telefonunuza bildirim gelir; dokununca bu ekran açılır.
            </AppText>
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
          <Button title="Paylaş" icon="share" flex onPress={share} />
        </View>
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
