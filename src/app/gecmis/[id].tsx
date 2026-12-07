import React, { useCallback, useState } from 'react';
import { Alert, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen } from '@/components';
import { getPastPost, removePastPost, type PastPost } from '@/features/social/historyService';
import { mediaUri, saveToPhotos } from '@/lib/media';
import { pastDate } from '@/lib/social/history';
import { useTheme } from '@/theme';

/** Geçmiş paylaşımın ayrıntısı: görseller, metin ve hashtagler; kopyalama ve Fotoğraflar'a kaydetme. */
export default function PastPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [post, setPost] = useState<PastPost | null>(null);
  const [copied, setCopied] = useState<'text' | 'tags' | null>(null);

  useFocusEffect(
    useCallback(() => {
      getPastPost(db, String(id)).then(setPost);
    }, [db, id]),
  );

  if (!post) return null;
  const slideW = width - t.sizes.screenPadding * 2;
  const platform = post.platform === 'instagram' ? 'Instagram' : 'Facebook';

  const copy = async (what: 'text' | 'tags') => {
    const tags = post.hashtags.join(' ');
    await Clipboard.setStringAsync(what === 'tags' ? tags : [post.body, tags].filter(Boolean).join('\n\n'));
    setCopied(what);
    setTimeout(() => setCopied(null), 2000);
  };

  const save = async () => {
    const r = await saveToPhotos(post.files);
    if (r === 'denied') Alert.alert('İzin gerekli', 'Görselleri kaydetmek için Ayarlar > Agently > Fotoğraflar iznini açın.');
    else Alert.alert('Kaydedildi', post.files.length > 1 ? `${post.files.length} görsel Fotoğraflar'a kaydedildi.` : "Görsel Fotoğraflar'a kaydedildi.");
  };

  const remove = () =>
    Alert.alert('Uygulamadan kaldırılsın mı?', `Bu kayıt yalnızca uygulamadan silinir; ${platform}'daki gönderiye dokunulmaz.`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Kaldır',
        style: 'destructive',
        onPress: async () => {
          await removePastPost(db, post.id);
          router.back();
        },
      },
    ]);

  return (
    <Screen title={`${platform} paylaşımı`} subtitle={pastDate(post.createdAt)} hasNativeHeader headerRight={<Badge label={platform} tone={post.platform === 'instagram' ? 'warning' : 'info'} />}>
      <View style={{ gap: t.spacing.lg }}>
        {post.files.length > 0 ? (
          <View style={{ gap: t.spacing.xs }}>
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ borderRadius: t.radius.lg }}>
              {post.files.map((f) => (
                <Image key={f} source={{ uri: mediaUri(f) }} style={{ width: slideW, aspectRatio: 4 / 5, backgroundColor: t.colors.surfaceMuted }} contentFit="contain" />
              ))}
            </ScrollView>
            {post.files.length > 1 || post.isVideo ? (
              <AppText variant="caption" color="textTertiary" align="center">
                {post.isVideo ? 'Video · kapak görseli gösteriliyor' : `${post.files.length} görsel · kaydırarak bakın`}
              </AppText>
            ) : null}
          </View>
        ) : null}

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="label">Metin</AppText>
          <AppText variant="callout" selectable>
            {post.body || 'Metin yok.'}
          </AppText>
          {post.hashtags.length > 0 ? (
            <>
              <AppText variant="label">Hashtagler ({post.hashtags.length})</AppText>
              <AppText variant="caption" color="primary" selectable style={{ fontFamily: t.fonts.medium }}>
                {post.hashtags.join(' ')}
              </AppText>
            </>
          ) : null}
          <View style={{ flexDirection: 'row', gap: t.spacing.md, flexWrap: 'wrap' }}>
            <Button title={copied === 'text' ? 'Kopyalandı' : 'Metni kopyala'} variant="secondary" size="small" icon={copied === 'text' ? 'check' : undefined} onPress={() => copy('text')} />
            {post.hashtags.length > 0 ? (
              <Button title={copied === 'tags' ? 'Kopyalandı' : 'Hashtagleri kopyala'} variant="secondary" size="small" icon={copied === 'tags' ? 'check' : undefined} onPress={() => copy('tags')} />
            ) : null}
          </View>
        </Card>

        {post.files.length > 0 && !post.isVideo ? (
          <Button title="Yeniden paylaş / planla" icon="share" onPress={() => router.push({ pathname: '/gecmis/paylas', params: { id: post.id } })} />
        ) : post.isVideo ? (
          <AppText variant="caption" color="textSecondary">
            Videolar yeniden paylaşılamaz; yalnızca kapak görseli alındı. Videoyu Instagram'dan kaydedip Galeri'den ekleyebilirsiniz.
          </AppText>
        ) : null}
        {post.files.length > 0 ? <Button variant="secondary" title={post.files.length > 1 ? "Görselleri Fotoğraflar'a kaydet" : "Görseli Fotoğraflar'a kaydet"} icon="download" onPress={save} /> : null}
        {post.permalink ? <Button title={`${platform}'da aç`} variant="secondary" icon="external" onPress={() => Linking.openURL(post.permalink!)} /> : null}
        <Button title="Uygulamadan kaldır" variant="ghost" icon="trash" onPress={remove} />
      </View>
    </Screen>
  );
}
