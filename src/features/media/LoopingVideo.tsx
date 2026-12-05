import React from 'react';
import { useVideoPlayer, VideoView } from 'expo-video';

/** Sessiz ve döngüde oynayan video (Havuz önizlemesi). */
export function LoopingVideo({ uri, style }: { uri: string; style: object }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={style} contentFit="cover" nativeControls={false} />;
}
