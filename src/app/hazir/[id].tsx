import React, { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Badge, Button, Card, Screen, TextField } from '@/components';
import { getPost, updatePost, type Post } from '@/db/contentRepository';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { confirmShared } from '@/features/ready/confirmShared';
import { copyCaption, markShared, removePost, reschedule, sharePost } from '@/features/ready/postService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { formatLong } from '@/lib/calendar/engine';
import { parseTagList } from '@/lib/hashtags';
import { mediaUri } from '@/lib/media';
import { fromLocalStamp } from '@/lib/schedule';
import { useTheme } from '@/theme';

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [post, setPost] = useState<Post | null>(null);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const p = await getPost(db, Number(id));
    setPost(p);
    if (p) {
      setBody(p.body);
      setTags(p.hashtags);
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

  const share = async () => {
    const r = await sharePost(post);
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
        <Image source={{ uri: mediaUri(post.fileName) }} style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: t.radius.lg, backgroundColor: t.colors.surfaceMuted }} contentFit="cover" />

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
                  {post.hashtags}
                </AppText>
              ) : null}
              <Button title="Metni düzenle" variant="secondary" size="small" onPress={() => setEditing(true)} style={{ alignSelf: 'flex-start' }} />
            </>
          )}
        </Card>

        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          <Button
            title={copied ? 'Kopyalandı' : 'Kopyala'}
            variant="secondary"
            icon={copied ? 'check' : undefined}
            onPress={async () => {
              await copyCaption(post);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          />
          <Button title="Paylaş" icon="share" flex onPress={share} />
        </View>
        <AppText variant="caption" color="textSecondary">
          Paylaş'a basınca metin ve etiketler panoya kopyalanır, paylaşım menüsü görselle açılır. Instagram ya da Facebook'u seçin, açıklama kutusuna basılı tutup Yapıştır'ı seçin. Menüdeki “Görüntüyü Kaydet” ile görseli Fotoğraflar'a da kaydedebilirsiniz.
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
