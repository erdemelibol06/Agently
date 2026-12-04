import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { Image } from 'expo-image';
import { useEventListener } from 'expo';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useVideoPlayer, VideoView } from 'expo-video';
import { AppText, Button, Card, EmptyState, SegmentedControl, Screen } from '@/components';
import { getMainIntro, type Intro } from '@/db/introRepository';
import { loadIntroPrefs, saveIntroPrefs } from '@/features/intro/introService';
import { INTRO_POSITIONS, INTRO_SECONDS, introSequence, type IntroPosition } from '@/lib/intro';
import { deleteMedia, mediaUri, pickVideo, saveToPhotos } from '@/lib/media';
import { useTheme } from '@/theme';

/**
 * Videoya ana introyu ekleme. Expo Go'da videoları tek dosyada birleştirmek mümkün olmadığından
 * uygulama sıralamayı önizletir ve introyu Fotoğraflar'a kaydeder; birleştirme Instagram Reels
 * (ya da CapCut) içinde, iki klibi sırayla seçerek yapılır.
 */
export default function VideoIntroScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const [intro, setIntro] = useState<Intro | null | undefined>(undefined);
  const [position, setPosition] = useState<IntroPosition>('basa');
  const [video, setVideo] = useState<string | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        setIntro(await getMainIntro(db));
        setPosition((await loadIntroPrefs(db)).position);
      })();
    }, [db]),
  );

  // Uygulama klasörüne kopyalanan video ekrandan çıkınca silinir (galerideki aslı durur).
  useEffect(() => () => deleteMedia(video), [video]);

  const mainPlayer = useVideoPlayer(video ? mediaUri(video) : null);
  const introPlayer = useVideoPlayer(intro?.kind === 'video' ? mediaUri(intro.fileName) : null);
  const seq = introSequence(position);
  const part = step === null ? null : seq[step];

  const advance = useCallback(() => {
    setStep((s) => (s === null ? null : s + 1 < seq.length ? s + 1 : null));
  }, [seq.length]);

  useEventListener(mainPlayer, 'playToEnd', () => part === 'video' && advance());
  useEventListener(introPlayer, 'playToEnd', () => part === 'intro' && advance());

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    mainPlayer.pause();
    introPlayer.pause();
    if (part === 'video') {
      mainPlayer.currentTime = 0;
      mainPlayer.play();
    } else if (part === 'intro') {
      if (intro?.kind === 'video') {
        introPlayer.currentTime = 0;
        introPlayer.play();
      } else {
        timer.current = setTimeout(advance, INTRO_SECONDS * 1000);
      }
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [part, step, intro, mainPlayer, introPlayer, advance]);

  const choose = async () => {
    const r = await pickVideo('video');
    if (r.status === 'denied') Alert.alert('İzin gerekli', 'Fotoğraf arşivine erişim izni verilmedi.');
    if (r.status === 'ok') {
      setVideo(r.fileName);
      setStep(0);
    }
  };

  const changePosition = async (p: IntroPosition) => {
    setPosition(p);
    setStep(null);
    await saveIntroPrefs(db, { ...(await loadIntroPrefs(db)), position: p });
  };

  const save = async () => {
    if (!intro) return;
    setSaving(true);
    try {
      const copies = position === 'ikisi' ? [intro.fileName, intro.fileName] : [intro.fileName];
      const r = await saveToPhotos(copies);
      if (r === 'denied') {
        Alert.alert('İzin gerekli', 'Fotoğraflar\'a kaydetme izni verilmedi. Ayarlar > Agently > Fotoğraflar bölümünden açabilirsiniz.');
        return;
      }
      Alert.alert(
        'Intro Fotoğraflar\'a kaydedildi',
        position === 'basa'
          ? 'Instagram\'da + > Reels\'e girin; önce introyu, sonra videonuzu seçin.'
          : position === 'sona'
            ? 'Instagram\'da + > Reels\'e girin; önce videonuzu, sonra introyu seçin.'
            : 'İki kopya kaydedildi. Instagram\'da + > Reels\'e girin; intro, video, intro sırasıyla seçin.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (intro === undefined) return null;
  if (intro === null) {
    return (
      <Screen title="Videoya intro ekle" hasNativeHeader>
        <EmptyState icon="sparkle" title="Ana intro yok" message="Önce Intro bölümünde intro üretin ya da galeriden ekleyin." />
        <Button title="Intro bölümüne git" onPress={() => router.push({ pathname: '/ayarlar/[section]', params: { section: 'intro' } })} />
      </Screen>
    );
  }

  const w = 300;
  const frame = { width: w, height: w * (16 / 9), borderRadius: t.radius.lg, overflow: 'hidden' as const, backgroundColor: '#000' };

  return (
    <Screen title="Videoya intro ekle" subtitle="Ana intro videonuzla birlikte" hasNativeHeader>
      <View style={{ gap: t.spacing.lg }}>
        <View style={{ gap: t.spacing.sm }}>
          <AppText variant="label">Introyu ekle</AppText>
          <SegmentedControl options={INTRO_POSITIONS.map((p) => ({ value: p.id, label: p.label }))} value={position} onChange={changePosition} accessibilityLabel="Intro yeri" />
        </View>

        <View style={{ alignItems: 'center', gap: t.spacing.sm }}>
          <View style={frame}>
            {part === 'video' || (part === null && video) ? (
              <VideoView player={mainPlayer} style={{ flex: 1 }} contentFit="contain" nativeControls={false} />
            ) : intro.kind === 'video' ? (
              <VideoView player={introPlayer} style={{ flex: 1 }} contentFit="cover" nativeControls={false} />
            ) : (
              <Image source={{ uri: mediaUri(intro.fileName) }} style={{ flex: 1 }} contentFit="cover" />
            )}
          </View>
          <AppText variant="caption" color="textSecondary">
            {part === null ? (video ? 'Önizleme bitti' : 'Ana intro') : `Oynatılıyor: ${seq.map((p) => (p === 'intro' ? 'Intro' : 'Video')).join(' → ')} (${step! + 1}/${seq.length})`}
          </AppText>
        </View>

        {video ? (
          <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
            <Button title="Başka video" variant="secondary" onPress={choose} />
            <Button title={part === null ? 'Önizlemeyi oynat' : 'Baştan oynat'} icon="play" flex onPress={() => setStep(0)} />
          </View>
        ) : (
          <Button title="Galeriden video seç" icon="play" onPress={choose} />
        )}

        <Card style={{ gap: t.spacing.sm }}>
          <AppText variant="bodyStrong">Paylaşırken</AppText>
          <AppText variant="caption" color="textSecondary">
            Videolar telefonda tek dosyada birleştirilemiyor (bu, uygulamanın App Store sürümünde eklenebilir). Bunun yerine introyu Fotoğraflar'a kaydedin; Instagram Reels'te klipleri yukarıdaki sırayla seçtiğinizde Instagram onları birleştirir. Fotoğraf intro Reels'te yaklaşık {INTRO_SECONDS} saniye görünür.
          </AppText>
          <Button title="Introyu Fotoğraflar'a kaydet" icon="download" loading={saving} onPress={save} />
        </Card>
      </View>
    </Screen>
  );
}
