import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText, Button, Card } from '@/components';
import { getAllPoolItems, setPoolDayStatus } from '@/db/poolRepository';
import { headlineOf } from '@/features/content/contentService';
import { animateImage, isVideoRenderAvailable } from '@/features/video/videoService';
import { quickVideo } from '@/features/video/quickVideo';
import type { Occurrence } from '@/lib/calendar/engine';
import { keyOf } from '@/lib/pool/plan';
import { useTheme } from '@/theme';
import { usePoolEngine } from './PoolContext';

type What = 'gorsel' | 'animasyon' | 'video';

/**
 * Bir gün için "Üret" kartı: görsel, animasyon, video. Gün ne kadar uzakta olursa olsun üretilir (erken üretim):
 * sonuç Havuz'da o günün altında onayı bekler, onaylanınca o güne planlanır.
 * `resolve`: üretilecek gün (tarih seçimi ya da onay gerekiyorsa orada yapılır); null ise vazgeçilir.
 */
export function ProduceCard({ resolve, note }: { resolve: () => Promise<Occurrence | null>; note?: string }) {
  const db = useSQLiteContext();
  const router = useRouter();
  const engine = usePoolEngine();
  const t = useTheme();
  const [busy, setBusy] = useState<What | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const produce = async (what: What) => {
    if (busy) return;
    setBusy(what);
    try {
      const o = await resolve();
      if (!o) return;
      const key = keyOf(o.dayId, o.start);
      if (what === 'video') {
        // Ekran değiştirmeden ücretsiz video; bitince Havuz'da o günün alternatifleri arasında açılır.
        const note = await quickVideo(db, o, setStatus);
        if (note) Alert.alert('Video hazır', note);
        engine.touch();
        router.push({ pathname: '/havuz/[key]', params: { key } });
        return;
      }
      const items = (await getAllPoolItems(db)).filter((i) => i.dayId === o.dayId && i.occStart === o.start);
      const image = items.find((i) => i.kind !== 'video');
      if (what === 'animasyon' && image) {
        await animateImage(db, o, image.fileName, headlineOf(o, null));
        engine.touch();
      } else if (items.length === 0) {
        // Görsel yoksa gün sıranın başına alınır; animasyon görselden yapıldığı için önce görsel gelir.
        await setPoolDayStatus(db, { dayId: o.dayId, occStart: o.start, occEnd: o.end, status: 'pending' });
        engine.touch();
        engine.start(key);
        if (what === 'animasyon') Alert.alert('Önce görsel üretiliyor', 'Animasyon görselden yapılır. Görsel hazır olunca açılan ekrandaki "Animasyon üret" düğmesine dokunun.');
      }
      router.push({ pathname: '/havuz/[key]', params: { key } });
    } catch (e) {
      Alert.alert('Üretilemedi', (e as Error).message);
    } finally {
      setBusy(null);
      setStatus(null);
    }
  };

  return (
    <Card style={{ gap: t.spacing.sm }}>
      <AppText variant="label">Üret</AppText>
      <View style={{ flexDirection: 'row', gap: t.spacing.sm, flexWrap: 'wrap' }}>
        <Button title="Görsel üret" icon="image" variant="secondary" size="small" loading={busy === 'gorsel'} onPress={() => produce('gorsel')} />
        <Button
          title="Animasyon üret"
          icon="play"
          variant="secondary"
          size="small"
          loading={busy === 'animasyon'}
          disabled={!isVideoRenderAvailable()}
          onPress={() => produce('animasyon')}
        />
        <Button title="Video üret" icon="play" variant="secondary" size="small" loading={busy === 'video'} disabled={!!busy} onPress={() => produce('video')} />
      </View>
      {status ? (
        <AppText variant="caption" color="primary">
          {status}
        </AppText>
      ) : null}
      <AppText variant="caption" color="textTertiary">
        Görsel: Havuz'da bu gün için görseller üretilir (varsa açılır). Animasyon: görselden ücretsiz, yaklaşık 7 saniyelik hareketli Reels
        {isVideoRenderAvailable() ? '' : " (iPhone uygulamasında ve web'de çalışır; Expo Go'da ve Android'de yok)"}. Video: tek dokunuşla ücretsiz üretilir (sigorta ürünlerinde 3D sahneli Reels, diğer konularda senaryodan video); ücretli modeller yalnızca İçerik › Video hazırla ekranında, ücret sorularak kullanılır. Tarih uzak olsa da şimdiden üretilir; Havuz'da onaylayınca o güne planlanır.
        {note ? ` ${note}` : ''}
      </AppText>
    </Card>
  );
}
