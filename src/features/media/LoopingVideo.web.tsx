import React from 'react';
import { View } from 'react-native';

/**
 * Web: düz <video>. iPhone Safari, "playsinline" ve "muted" öğede baştan yoksa videoyu sayfa içinde göstermiyor
 * (boş kutu); expo-video bunları sonradan ayarladığı için Havuz'da animasyon görünmüyordu.
 */
export function LoopingVideo({ uri, style }: { uri: string; style: object }) {
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: '#13233F' }, style]}>
      {React.createElement('video', {
        src: uri,
        autoPlay: true,
        muted: true,
        loop: true,
        playsInline: true,
        preload: 'auto',
        style: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
      })}
    </View>
  );
}
