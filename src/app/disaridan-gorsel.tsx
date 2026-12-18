import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card, Screen, NotFound } from '@/components';
import { getGalleryItems, type GalleryItem } from '@/db/galleryRepository';
import { addPoolItem, ensurePoolDay } from '@/db/poolRepository';
import { getProfile } from '@/db/repositories';
import { dayContextOf, prepareImageBrief } from '@/features/ai/samples';
import { fallbackBrief } from '@/lib/ai/prompts';
import { findOccurrence } from '@/features/calendar/occurrences';
import { saveToGallery, addGalleryItemToDay } from '@/features/gallery/galleryService';
import { MediaThumb } from '@/features/media/MediaThumb';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { formatRange, type Occurrence } from '@/lib/calendar/engine';
import { makeVideoThumb, pickExternalImage, pickVideo } from '@/lib/media';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

const APPS = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
  { name: 'Copilot', url: 'https://copilot.microsoft.com/' },
];

/** Hazır istemi verir; dışarıda üretilen görseli galeriden seçip havuza ekler. */
function ExternalImageScreenInner() {
  const { id, start } = useLocalSearchParams<{ id: string; start: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [occ, setOcc] = useState<Occurrence | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    (async () => {
      const o = await findOccurrence(db, id, start).catch(() => null);
      setOcc(o);
      if (!o) {
        setMissing(true);
        return;
      }
      const agencyName = (await getProfile(db).catch(() => null))?.title || undefined;
      const ctx = dayContextOf(o, agencyName);
      const brief = (await prepareImageBrief(db, ctx, 0).catch(() => null)) ?? fallbackBrief(ctx, 0);
      setPrompt(
        `Create a vertical 4:5 (1080x1350 px) image for an Instagram post. ${brief.imagePrompt} ` +
          'Absolutely no text, letters, numbers, logos or watermarks. Keep calm, uncluttered areas near the top and bottom edges for headline overlays. No recognizable real people.',
      );
    })();
  }, [db, id, start]);

  // Galeri ekranından seçim yapılıp dönüldüğünde liste tazelenir.
  useFocusEffect(
    useCallback(() => {
      getGalleryItems(db).then(setGallery).catch(() => {});
    }, [db]),
  );

  const pickGallery = async (galleryId: number) => {
    if (!occ || adding) return;
    setAdding(true);
    try {
      if (await addGalleryItemToDay(db, galleryId, occ)) {
        engine.touch();
        goBack();
      }
    } finally {
      setAdding(false);
    }
  };

  const copy = async () => {
    if (!prompt) return;
    await Clipboard.setStringAsync(prompt);
    setCopied(true);
  };

  const addToPool = async (fileName: string, video?: { thumbFile: string | null }) => {
    if (!occ) return;
    await ensurePoolDay(db, occ.dayId, occ.start, occ.end);
    const poolId = await addPoolItem(db, {
      dayId: occ.dayId,
      occStart: occ.start,
      fileName,
      source: 'external',
      providerId: null,
      providerName: null,
      style: null,
      author: null,
      sourceUrl: null,
      kind: video ? 'video' : 'image',
      thumbFile: video?.thumbFile ?? null,
    });
    await saveToGallery(db, {
      fileName,
      kind: video ? 'video' : 'image',
      thumbFile: video?.thumbFile ?? null,
      origin: 'uploaded',
      topic: occ.name,
      ref: `pool:${poolId}`,
    });
    engine.touch();
    goBack();
  };

  const pick = async () => {
    if (!occ) return;
    setAdding(true);
    try {
      const res = await pickExternalImage();
      if (res.status === 'denied') {
        Alert.alert('İzin gerekli', 'Görsel eklemek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
        return;
      }
      if (res.status !== 'ok') return;
      await addToPool(res.fileNames[0]);
    } finally {
      setAdding(false);
    }
  };

  const pickVideoFile = async () => {
    if (!occ) return;
    setAdding(true);
    try {
      const res = await pickVideo('vid');
      if (res.status === 'denied') {
        Alert.alert('İzin gerekli', 'Video eklemek için Ayarlar > Agently bölümünden fotoğraflara erişim izni verin.');
        return;
      }
      if (res.status !== 'ok') return;
      await addToPool(res.fileName, { thumbFile: await makeVideoThumb(res.fileName) });
    } finally {
      setAdding(false);
    }
  };

  if (missing) return <NotFound message="Bu gün bulunamadı. Havuz'a dönüp yeniden deneyin." />;

  return (
    <Screen title="Dışarıdan görsel ekle" subtitle={occ ? `${occ.name} · ${formatRange(occ.start, occ.end)}` : undefined} hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        {gallery.length > 0 ? (
          <Card style={{ gap: t.spacing.md }}>
            <AppText variant="heading">Galeriden seçin</AppText>
            <AppText variant="caption" color="textSecondary">
              Daha önce yüklediğiniz ya da üretilen görseller. Yeniden üretmeden, ücretsiz kullanılır.
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.sm }}>
              {gallery.slice(0, 20).map((g) => (
                <Pressable key={g.id} onPress={() => pickGallery(g.id)} disabled={adding || !occ} accessibilityRole="button" accessibilityLabel={g.topic ? `Galeri görseli: ${g.topic}` : 'Galeri görseli'}>
                  <MediaThumb fileName={g.fileName} kind={g.kind} thumbFile={g.thumbFile} style={{ width: 80, height: 100, borderRadius: t.radius.sm, backgroundColor: t.colors.surfaceMuted }} />
                </Pressable>
              ))}
            </ScrollView>
            {occ ? (
              <Button
                title={`Tüm galeri (${gallery.length})`}
                variant="secondary"
                size="small"
                onPress={() => router.push({ pathname: '/galeri', params: { id: occ.dayId, start: occ.start } })}
              />
            ) : null}
          </Card>
        ) : null}

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">1. İstemi kopyalayın</AppText>
          <AppText variant="caption" color="textSecondary">
            Bu metin görselin konuyla uyumlu olması için hazırlandı. Logo, telefon ve yazılar şablonla üstüne basılır; görselde yazı istemeyin.
          </AppText>
          <View style={{ backgroundColor: t.colors.surfaceMuted, borderRadius: t.radius.md, padding: t.spacing.md }}>
            <AppText variant="caption" selectable>
              {prompt ?? 'Hazırlanıyor…'}
            </AppText>
          </View>
          <Button title={copied ? 'Kopyalandı' : 'İstemi kopyala'} icon={copied ? 'check' : undefined} disabled={!prompt} onPress={copy} />
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">2. Görseli üretin</AppText>
          <AppText variant="caption" color="textSecondary">
            Uygulamalardan birini açın, istemi yapıştırın ve üretilen görseli Fotoğraflar'a kaydedin.
          </AppText>
          <View style={{ flexDirection: 'row', gap: t.spacing.sm }}>
            {APPS.map((a) => (
              <Button key={a.name} title={a.name} variant="secondary" size="small" flex onPress={() => Linking.openURL(a.url)} />
            ))}
          </View>
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">3. Fotoğraflar'dan seçin</AppText>
          <AppText variant="caption" color="textSecondary">
            Seçtiğiniz görsel 4:5 olarak kırpılıp bu günün alternatiflerine eklenir ve Agently Galerisi'ne de kaydedilir.
          </AppText>
          <Button title="Fotoğraflar'dan seç" icon="image" disabled={!occ} loading={adding} onPress={pick} />
        </Card>

        <Card style={{ gap: t.spacing.md }}>
          <AppText variant="heading">Hazır video ekleyin</AppText>
          <AppText variant="caption" color="textSecondary">
            Elinizdeki tanıtım ya da Reels videosunu bu güne ekleyin. Video şablonsuz, olduğu gibi paylaşılır; metin ve etiketler yine hazırlanır. Müşteri yüzü görünen videoları kullanmayın.
          </AppText>
          <Button title="Fotoğraflar'dan video seç" icon="play" variant="secondary" disabled={!occ} loading={adding} onPress={pickVideoFile} />
        </Card>
      </View>
    </Screen>
  );
}

/** Bağlantıda gün ya da tarih yoksa çökmek yerine "bulunamadı" gösterilir. */
export default function ExternalImageScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start: string }>();
  if (!id || !start) return <NotFound />;
  return <ExternalImageScreenInner />;
}
