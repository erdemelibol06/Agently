import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { AppText, Icon } from '@/components';
import type { Intro } from '@/db/introRepository';
import { mediaUri } from '@/lib/media';
import { useTheme } from '@/theme';

const fmt = (ms: number | null) => (ms ? `${Math.round(ms / 1000)} sn` : 'Video');

/** Küçük intro önizlemesi (9:16). Videolar küçük boyutta oynatılmaz; simgeyle gösterilir. */
export function IntroThumb({ intro, width }: { intro: Intro; width: number }) {
  const t = useTheme();
  const style = { width, height: width * (16 / 9), borderRadius: t.radius.md, backgroundColor: t.colors.surfaceMuted, overflow: 'hidden' as const };
  if (intro.kind === 'image') return <Image source={{ uri: mediaUri(intro.fileName) }} style={style} contentFit="cover" />;
  return (
    <View style={[style, { alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#13233F' }]}>
      <Icon name="play" size={28} color="#FFFFFF" />
      <AppText variant="caption" style={{ color: '#FFFFFF' }}>
        {fmt(intro.durationMs)}
      </AppText>
    </View>
  );
}

/** Büyük önizleme: fotoğraf intro ya da sessiz, döngüde oynayan video intro. */
export function IntroPreview({ intro, width }: { intro: Intro; width: number }) {
  const t = useTheme();
  const style = { width, height: width * (16 / 9), borderRadius: t.radius.lg, backgroundColor: t.colors.surfaceMuted, overflow: 'hidden' as const };
  if (intro.kind === 'image') return <Image source={{ uri: mediaUri(intro.fileName) }} style={style} contentFit="cover" />;
  return <LoopingVideo uri={mediaUri(intro.fileName)} style={style} />;
}

export function LoopingVideo({ uri, style }: { uri: string; style: object }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={style} contentFit="cover" nativeControls={false} />;
}
