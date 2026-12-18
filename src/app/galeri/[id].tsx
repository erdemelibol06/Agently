import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useVideoPlayer, VideoView } from 'expo-video';
import { AppText, Badge, Button, Card, Screen, NotFound, SegmentedControl } from '@/components';
import { getSetting, setSetting } from '@/db/repositories';
import { addVoiceToGalleryVideo, canAddVoice } from '@/features/video/addVoice';
import { parseVoice, VOICE_SETTING } from '@/lib/voiceover';
import { getGalleryItem, type GalleryItem } from '@/db/galleryRepository';
import { loadOccurrences } from '@/features/calendar/occurrences';
import { addGalleryItemToDay, removeFromGallery } from '@/features/gallery/galleryService';
import { PromptBox } from '@/features/gallery/PromptBox';
import { usePoolEngine } from '@/features/pool/PoolContext';
import { formatRange, todayIso, type Occurrence } from '@/lib/calendar/engine';
import { mediaUri, saveToPhotos } from '@/lib/media';
import { useTheme } from '@/theme';
import { goBack } from '@/lib/goBack';

function GalleryVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={{ width: '100%', height: '100%' }} contentFit="contain" nativeControls playsInline />;
}

/** "2026-12-05 08:30:00" (UTC) → "5 Aralık 2026". */
function formatCreated(s: string): string {
  const d = new Date(`${s.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export default function GalleryItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const t = useTheme();
  const router = useRouter();
  const engine = usePoolEngine();
  const [item, setItem] = useState<GalleryItem | null>(null);
  const [missing, setMissing] = useState(false);
  const [days, setDays] = useState<Occurrence[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Ses ekle: kadın / erkek sesi (3D videolarla aynı ayar). */
  const [voice, setVoice] = useState<'kadin' | 'erkek'>('kadin');
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  useEffect(() => {
    getGalleryItem(db, Number(id)).then((g) => (g ? setItem(g) : setMissing(true)));
    getSetting(db, VOICE_SETTING)
      .then((v) => setVoice(parseVoice(v) === 'erkek' ? 'erkek' : 'kadin'))
      .catch(() => {});
  }, [db, id]);

  if (!item) return missing ? <NotFound /> : null;

  const openDays = async () => {
    if (days) {
      setDays(null);
      return;
    }
    setDays(await loadOccurrences(db, todayIso(), 30));
  };

  const addTo = async (o: Occurrence) => {
    if (busy) return;
    setBusy(true);
    try {
      await addGalleryItemToDay(db, item.id, o);
      engine.touch();
      setDays(null);
      Alert.alert('Eklendi', `"${o.name}" gününün alternatiflerine eklendi. İçerik Havuzu'ndan seçebilirsiniz.`);
    } catch (e) {
      Alert.alert('Eklenemedi', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addVoice = async () => {
    if (voiceStatus) return;
    setVoiceStatus('Hazırlanıyor…');
    try {
      await setSetting(db, VOICE_SETTING, voice);
      const r = await addVoiceToGalleryVideo(db, item, setVoiceStatus);
      if (r.note) Alert.alert('Sesli video hazır', r.note);
      if (r.id) router.replace({ pathname: '/galeri/[id]', params: { id: String(r.id) } });
    } catch (e) {
      Alert.alert('Ses eklenemedi', (e as Error).message);
    } finally {
      setVoiceStatus(null);
    }
  };

  const save = async () => {
    try {
      const r = await saveToPhotos([item.fileName]);
      if (r === 'denied') Alert.alert('İzin gerekli', 'Kaydetmek için Ayarlar > Agently bölümünden fotoğraflara ekleme izni verin.');
      // Web'de dosya indirilir (Fotoğraflar uygulamasına doğrudan kaydedilemez).
      else if (Platform.OS !== 'web') Alert.alert('Kaydedildi', 'Fotoğraflar uygulamasına kaydedildi.');
    } catch (e) {
      Alert.alert('Kaydedilemedi', (e as Error).message);
    }
  };

  const remove = () => {
    Alert.alert('Galeriden silinsin mi?', 'Bu kopya uygulamadan silinir. Havuz\'a ya da paylaşımlara eklenmiş kopyaları etkilenmez.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          await removeFromGallery(db, item.id);
          goBack();
        },
      },
    ]);
  };

  const source =
    item.origin === 'uploaded'
      ? 'Sizin yüklediğiniz'
      : `${item.providerName ?? 'Yapay zekâ'}${item.author ? ` · Fotoğraf: ${item.author}` : ''}`;
  const visibleDays = days ? (showAll ? days : days.slice(0, 8)) : [];

  return (
    <Screen title={item.kind === 'video' ? 'Video' : 'Görsel'} hasNativeHeader headerRight={<Badge label={item.origin === 'uploaded' ? 'Yüklendi' : 'Oluşturuldu'} tone={item.origin === 'uploaded' ? 'info' : 'success'} />}>
      <View style={{ gap: t.spacing.lg }}>
        <View style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: t.radius.md, overflow: 'hidden', backgroundColor: t.colors.surfaceMuted }}>
          {item.kind === 'video' ? (
            <GalleryVideo uri={mediaUri(item.fileName)} />
          ) : (
            <Image source={{ uri: mediaUri(item.fileName) }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          )}
        </View>

        <Card style={{ gap: t.spacing.sm }}>
          {item.topic ? (
            <View style={{ gap: 2 }}>
              <AppText variant="overline" color="textSecondary">
                İlk kullanıldığı konu
              </AppText>
              <AppText variant="bodyStrong">{item.topic}</AppText>
            </View>
          ) : null}
          <AppText variant="caption" color="textSecondary">
            {source} · {formatCreated(item.createdAt)}
          </AppText>
          {item.note ? (
            <AppText variant="caption" color="warning">
              Denetimde ilk konusuna uymadı: {item.note}
            </AppText>
          ) : null}
          {item.prompt && !item.prompt.startsWith('3d:') ? <PromptBox prompt={item.prompt} /> : null}
        </Card>

        {canAddVoice(item) ? (
          <Card style={{ gap: t.spacing.sm }}>
            <AppText variant="bodyStrong">Ses ekle</AppText>
            <SegmentedControl
              accessibilityLabel="Seslendirme sesi"
              options={[
                { value: 'kadin', label: 'Kadın sesi' },
                { value: 'erkek', label: 'Erkek sesi' },
              ]}
              value={voice}
              onChange={setVoice}
            />
            <Button title={voiceStatus ? 'Ses ekleniyor…' : 'Ses ekle'} icon="play" loading={!!voiceStatus} disabled={!!voiceStatus} onPress={addVoice} />
            <AppText variant="caption" color={voiceStatus ? 'primary' : 'textTertiary'}>
              {voiceStatus ??
                (item.prompt?.startsWith('3d:')
                  ? '3D video Türkçe seslendirmeyle yeniden çizilir; her durak cümlesi bitene kadar ekranda kalır. Sesli hâli Galeri\'ye yeni video olarak eklenir, bu video kalır.'
                  : 'Konuya uygun kısa bir Türkçe seslendirme yazılıp videonun üstüne okunur. Sesli hâli Galeri\'ye yeni video olarak eklenir, bu video kalır.')}
            </AppText>
          </Card>
        ) : null}

        <Button title="Bir güne ekle" icon="calendar" onPress={openDays} variant={days ? 'secondary' : 'primary'} />
        {days ? (
          <View style={{ gap: t.spacing.xs }}>
            <AppText variant="caption" color="textSecondary">
              Önümüzdeki 30 gün. Seçtiğiniz günün alternatiflerine eklenir; yeniden görsel üretilmez.
            </AppText>
            {visibleDays.map((o) => (
              <Pressable
                key={`${o.dayId}@${o.start}`}
                onPress={() => addTo(o)}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  padding: t.spacing.md,
                  borderRadius: t.radius.md,
                  borderWidth: 1,
                  borderColor: t.colors.border,
                  backgroundColor: pressed ? t.colors.surfaceMuted : 'transparent',
                })}
              >
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {o.name}
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {formatRange(o.start, o.end)}
                </AppText>
              </Pressable>
            ))}
            {days.length > 8 ? <Button title={showAll ? 'Daha az göster' : `Tümü (${days.length})`} variant="ghost" size="small" onPress={() => setShowAll((v) => !v)} /> : null}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: t.spacing.md }}>
          <Button title={Platform.OS === 'web' ? 'İndir' : "Fotoğraflar'a kaydet"} icon="download" variant="secondary" flex onPress={save} />
          <Button title="Sil" icon="trash" variant="danger" flex onPress={remove} />
        </View>
      </View>
    </Screen>
  );
}
