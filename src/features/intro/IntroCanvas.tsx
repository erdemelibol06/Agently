import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { displayWebsite, readableOn } from '@/lib/templates/templates';
import type { IntroLayout } from '@/lib/intro';
import { BrandLogo, type Brand } from '@/features/templates/PostCanvas';
import type { LogoPlate } from '@/lib/templates/templates';
import { fonts } from '@/theme';

/**
 * 9:16 intro kartı (1080×1920'ye göre çizilir, `k` ile ölçeklenir).
 * Çıktı acentenin kurumsal renkleriyle basılır; tema renkleri kullanılmaz.
 */
interface Props {
  width: number;
  imageUri: string | null;
  layout: IntroLayout;
  brand: Brand;
  slogan: string;
  /** Logo zemini (Şablonlar ayarı). */
  plate?: LogoPlate;
  onImageLoad?: () => void;
}


export function IntroCanvas({ width, imageUri, layout, brand, slogan, plate = 'none', onImageLoad }: Props) {
  const k = width / 1080;
  const height = width * (16 / 9);
  const site = displayWebsite(brand.website);
  const contactLine = [brand.phone, site].filter(Boolean).join('  ·  ');

  // Logo yoksa acente adı aşağıda büyük yazılır; logo kutusu çizilmez.
  const logo = (h: number, onDark = true) => (brand.logoUri ? <BrandLogo brand={brand} plate={plate} h={h} maxW={760} k={k} onDark={onDark} /> : null);

  const words = (color: string, align: 'center' | 'left') => (
    <View style={{ gap: 18 * k, alignItems: align === 'center' ? 'center' : 'flex-start' }}>
      <Text numberOfLines={2} style={{ fontFamily: fonts.bold, fontSize: 72 * k, lineHeight: 82 * k, color, textAlign: align }}>
        {brand.agencyName}
      </Text>
      {slogan ? (
        <Text numberOfLines={2} style={{ fontFamily: fonts.semibold, fontSize: 48 * k, color, opacity: 0.92, textAlign: align }}>
          {slogan}
        </Text>
      ) : null}
      {contactLine ? (
        <Text numberOfLines={1} style={{ fontFamily: fonts.medium, fontSize: 40 * k, color, opacity: 0.85, textAlign: align }}>
          {contactLine}
        </Text>
      ) : null}
    </View>
  );

  let body: React.ReactNode;
  if (layout === 'merkez') {
    body = (
      <>
        <LinearGradient colors={['rgba(8,16,32,0.15)', 'rgba(8,16,32,0.55)', 'rgba(8,16,32,0.15)']} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 90 * k, gap: 64 * k }}>
          {logo(260)}
          {words('#FFFFFF', 'center')}
        </View>
      </>
    );
  } else if (layout === 'alt') {
    body = (
      <>
        <LinearGradient colors={['rgba(8,16,32,0)', 'rgba(8,16,32,0.78)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1100 * k }} />
        <View style={{ position: 'absolute', left: 90 * k, right: 90 * k, bottom: 220 * k, gap: 48 * k }}>
          <View style={{ alignItems: 'flex-start' }}>{logo(200)}</View>
          {words('#FFFFFF', 'left')}
        </View>
      </>
    );
  } else {
    const fg = readableOn(brand.primary);
    body = (
      <View style={{ position: 'absolute', left: 0, right: 0, top: 640 * k, minHeight: 640 * k, backgroundColor: brand.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 90 * k, paddingVertical: 70 * k, gap: 48 * k }}>
        {logo(200, fg === '#FFFFFF')}
        {words(fg, 'center')}
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 14 * k, backgroundColor: brand.secondary }} />
      </View>
    );
  }

  return (
    <View style={{ width, height, overflow: 'hidden', backgroundColor: brand.primary }}>
      {imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onImageLoad} /> : null}
      {body}
    </View>
  );
}
