import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Image } from 'expo-image';
import { Icon } from '@/components';
import { mediaUri } from '@/lib/media';
import { remoteMediaSource } from '@/lib/remoteMedia';

interface Props {
  fileName: string;
  kind: 'image' | 'video';
  thumbFile: string | null;
  style: { width: number; height: number; borderRadius?: number; backgroundColor?: string };
}

/** Görsel ya da videonun küçük resmi; videoda ortada oynat simgesi. Dosya cihazda yoksa sunucudan, orada da yoksa simge. */
export function MediaThumb({ fileName, kind, thumbFile, style }: Props) {
  const file = kind === 'image' ? fileName : thumbFile;
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  useEffect(() => setStage(0), [file]);
  const source = !file ? null : stage === 0 ? { uri: mediaUri(file) } : stage === 1 ? remoteMediaSource(file) : null;
  const onError = () => setStage((s) => (s === 0 && remoteMediaSource(file ?? '') ? 1 : 2));
  return (
    <View style={[style, { overflow: 'hidden', backgroundColor: kind === 'video' ? '#13233F' : style.backgroundColor, alignItems: 'center', justifyContent: 'center' }]}>
      {!source && kind === 'video' && Platform.OS === 'web'
        ? // Küçük resmi olmayan video (ör. iPhone'da küçük resim çıkarılamadı): web'de videonun ilk karesi gösterilir.
          React.createElement('video', {
            src: `${mediaUri(fileName)}#t=0.8`,
            muted: true,
            playsInline: true,
            preload: 'metadata',
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' },
          })
        : null}
      {source ? <Image source={source} onError={onError} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : null}
      {kind === 'video' ? (
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="play" size={16} color="#FFFFFF" />
        </View>
      ) : !source ? (
        <Icon name="image" size={18} color="#8A94A6" />
      ) : null}
    </View>
  );
}
