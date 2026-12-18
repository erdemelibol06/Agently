import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, TextField, DateField, NotFound, useLayout } from '@/components';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { getPastPost, repostPast, rewritePastText, type PastPost } from '@/features/social/historyService';
import { findBannedPhrases } from '@/lib/ai/prompts';
import { parseTagList } from '@/lib/hashtags';
import { mediaUri } from '@/lib/media';
import { pastDate } from '@/lib/social/history';
import { useTheme } from '@/theme';

/** Bir sonraki tam saatin bir saat sonrası (ör. 14:20 → 16:00). */
function defaultTime(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 2);
  return d;
}

/** Geçmiş paylaşımı yeniden paylaş ya da tarih ve saat seçip planla; metni yeniden yazdırabilirsin. */
function RepostScreenInner() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const { width } = useLayout();
  const [past, setPast] = useState<PastPost | null>(null);
  const [at, setAt] = useState<Date>(defaultTime);
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [original, setOriginal] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [writer, setWriter] = useState<string | null>(null);
  const [busy, setBusy] = useState<'plan' | 'now' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getPastPost(db, String(id)).then((p) => {
        setPast(p);
        setMissing(!p);
        if (p && !original) {
          setBody(p.body);
          setTags(p.hashtags.join(' '));
        }
      }).catch(() => setMissing(true));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, id]),
  );

  if (!past) return missing ? <NotFound /> : null;
  const slideW = width - t.sizes.screenPadding * 2;
  const banned = findBannedPhrases(`${body} ${tags}`);

  const rewrite = async () => {
    setWriting(true);
    setError(null);
    try {
      const r = await rewritePastText(db, original ?? body);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      if (original === null) setOriginal(body);
      setBody(r.body);
      setWriter(r.providerName);
    } finally {
      setWriting(false);
    }
  };

  const submit = async (mode: 'plan' | 'now') => {
    setError(null);
    if (!body.trim()) {
      setError('Paylaşım metni boş olamaz.');
      return;
    }
    const when = mode === 'now' ? new Date() : at;
    if (mode === 'plan' && when.getTime() < Date.now() + 60_000) {
      setError('Planlanan zaman ileri bir saat olmalı. Hemen paylaşmak için "Şimdi paylaş"ı kullanın.');
      return;
    }
    setBusy(mode);
    try {
      const postId = await repostPast(db, past, { at: when, body, hashtags: parseTagList(tags).join(' '), now: mode === 'now' });
      engine.touch();
      if (mode === 'now') {
        router.replace({ pathname: '/hazir/[id]', params: { id: String(postId), paylas: '1' } });
      } else {
        const label = when.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
        Alert.alert('Planlandı', `${label} için bağlı tüm hesaplarda yayınlanmak üzere planlandı. Facebook saatinde kendiliğinden yayınlar; Instagram ve LinkedIn için o saatte gelen bildirime dokunun ya da uygulamayı açın.`);
        router.replace({ pathname: '/hazir/[id]', params: { id: String(postId) } });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen title="Yeniden paylaş" subtitle={`${past.platform === 'instagram' ? 'Instagram' : 'Facebook'} · ${pastDate(past.createdAt)}`} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ borderRadius: t.radius.lg }}>
          {past.files.map((f) => (
            <Image key={f} source={{ uri: mediaUri(f) }} style={{ width: slideW, aspectRatio: 4 / 5, backgroundColor: t.colors.surfaceMuted }} contentFit="contain" />
          ))}
        </ScrollView>

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="label">Paylaşım zamanı</AppText>
          <DateField
            value={at}
            mode="datetime"
            minuteInterval={5}
            minimumDate={new Date()}
            onChange={(d) => setAt(d)}
          />
          <AppText variant="caption" color="textSecondary">
            Bağlı tüm hesaplarda (Facebook, Instagram, LinkedIn) yayınlanır. Facebook seçtiğiniz saatte kendiliğinden yayınlar; Instagram ve LinkedIn o saatte gelen bildirime dokununca ya da uygulamayı açtığınızda yayınlanır (bu ikisi uygulama kapalıyken paylaşıma izin vermiyor).
          </AppText>
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <TextField label="Paylaşım metni" value={body} onChangeText={setBody} multiline error={banned.length > 0 ? `Kullanılmaması gereken ifade: ${banned.join(', ')}` : null} />
          <View style={{ flexDirection: 'row', gap: t.spacing.md, flexWrap: 'wrap' }}>
            <Button title={original === null ? 'Metni yeniden yaz' : 'Bir daha yaz'} icon="sparkle" variant="secondary" size="small" loading={writing} disabled={busy !== null} onPress={rewrite} />
            {original !== null ? (
              <Button
                title="Eski metne dön"
                variant="ghost"
                size="small"
                onPress={() => {
                  setBody(original);
                  setOriginal(null);
                  setWriter(null);
                }}
              />
            ) : null}
          </View>
          {writer ? (
            <AppText variant="caption" color="textSecondary">
              {writer} yeniden yazdı. Göndermeden önce okuyun; eski tarih ya da kampanya bilgisi kaldıysa düzeltin.
            </AppText>
          ) : null}
          <TextField label="Hashtagler" value={tags} onChangeText={setTags} multiline autoCapitalize="none" autoCorrect={false} />
        </Card>

        {error ? (
          <AppText variant="caption" color="danger">
            {error}
          </AppText>
        ) : null}
        <Button title="Planla" icon="calendar" loading={busy === 'plan'} disabled={busy !== null || banned.length > 0} onPress={() => submit('plan')} />
        <Button title="Şimdi paylaş" icon="share" variant="secondary" loading={busy === 'now'} disabled={busy !== null || banned.length > 0} onPress={() => submit('now')} />
        <AppText variant="caption" color="textTertiary">
          Görseller kopyalanır; geçmiş paylaşım kaydı olduğu gibi kalır.
        </AppText>
      </View>
    </Screen>
  );
}

/** Bağlantıda paylaşım kimliği yoksa çökmek ya da boş kalmak yerine "bulunamadı" gösterilir. */
export default function RepostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!id) return <NotFound />;
  return <RepostScreenInner />;
}
