import React from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { Icon } from '@/components';
import { mediaUri } from '@/lib/media';

interface Props {
  fileName: string;
  kind: 'image' | 'video';
  thumbFile: string | null;
  style: { width: number; height: number; borderRadius?: number; backgroundColor?: string };
}

/** Görsel ya da videonun küçük resmi; videoda ortada oynat simgesi. */
export function MediaThumb({ fileName, kind, thumbFile, style }: Props) {
  if (kind === 'image') return <Image source={{ uri: mediaUri(fileName) }} style={style} contentFit="cover" />;
  return (
    <View style={[style, { overflow: 'hidden', backgroundColor: '#13233F', alignItems: 'center', justifyContent: 'center' }]}>
      {thumbFile ? <Image source={{ uri: mediaUri(thumbFile) }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" /> : null}
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="play" size={16} color="#FFFFFF" />
      </View>
    </View>
  );
}
