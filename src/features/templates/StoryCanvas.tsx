import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { PostCanvas, type Brand } from './PostCanvas';
import type { Headline, TemplateId, TemplatePrefs } from '@/lib/templates/templates';

/**
 * Hikâye (9:16): görselin bulanık ve koyulaştırılmış hâli zemin olur, şablonlu gönderi ortada durur.
 * Instagram'ın üst (profil) ve alt (yanıt) alanları boş kalır; yazılar kapanmaz.
 */
interface Props {
  width: number;
  imageUri: string | null;
  template: TemplateId;
  prefs: TemplatePrefs;
  brand: Brand;
  headline: Headline;
  onImageLoad?: () => void;
}

export function StoryCanvas({ width, imageUri, template, prefs, brand, headline, onImageLoad }: Props) {
  const height = width * (16 / 9);
  const k = width / 1080;
  const inner = width - 80 * k;
  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: brand.primary, alignItems: 'center', justifyContent: 'center' }}>
      {imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,16,32,0.45)' }]} />
      <View style={{ borderRadius: 36 * k, overflow: 'hidden' }}>
        <PostCanvas width={inner} imageUri={imageUri} template={template} prefs={prefs} brand={brand} headline={headline} onImageLoad={onImageLoad} />
      </View>
    </View>
  );
}
