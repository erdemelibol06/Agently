import React from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { FontStyle } from '@/db/repositories';
import { displayWebsite, readableOn, titleSize, type Headline, type TemplateId, type TemplatePrefs } from '@/lib/templates/templates';
import { fonts } from '@/theme';

/**
 * Paylaşılacak görselin kendisi: üretilen görsel + şablon (logo, telefon, web, başlık).
 * Tasarım sabit renk kullanır (tema değil), çünkü çıktı acentenin kurumsal renkleriyle basılır.
 * Tüm ölçüler 1080 px genişliğe göre yazılıp `k` ile ölçeklenir.
 */

export interface Brand {
  agencyName: string;
  logoUri: string | null;
  phone: string;
  website: string;
  primary: string;
  secondary: string;
  fontStyle: FontStyle;
}

interface Props {
  width: number;
  imageUri: string | null;
  template: TemplateId;
  prefs: TemplatePrefs;
  brand: Brand;
  headline: Headline;
  onImageLoad?: () => void;
}

const INK = '#13233F';

function titleFont(style: FontStyle): TextStyle {
  if (style === 'klasik') return { fontFamily: Platform.select({ ios: 'Georgia-Bold', default: 'serif' }) };
  if (style === 'guclu') return { fontFamily: fonts.bold, textTransform: 'uppercase', letterSpacing: 0.5 };
  return { fontFamily: fonts.bold, letterSpacing: -0.5 };
}

export function PostCanvas({ width, imageUri, template, prefs, brand, headline, onImageLoad }: Props) {
  const k = width / 1080;
  const height = width * 1.25;
  const tf = titleFont(brand.fontStyle);
  const site = displayWebsite(brand.website);
  const showPhone = prefs.showPhone && !!brand.phone;
  const showSite = prefs.showWebsite && !!site;
  const showHeadline = prefs.showHeadline && !!headline.title;

  const logo = (h: number, bg = '#FFFFFF') =>
    prefs.showLogo ? (
      <View style={{ height: h * k, maxWidth: 360 * k, borderRadius: 16 * k, backgroundColor: bg, paddingHorizontal: 16 * k, paddingVertical: 10 * k, justifyContent: 'center' }}>
        {brand.logoUri ? (
          <Image source={{ uri: brand.logoUri }} style={{ height: (h - 20) * k, width: 300 * k }} contentFit="contain" contentPosition="left" />
        ) : (
          <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 30 * k, color: INK }}>
            {brand.agencyName}
          </Text>
        )}
      </View>
    ) : null;

  const contact = (color: string, align: 'left' | 'right', size = 40) =>
    showPhone || showSite ? (
      <View style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start', gap: 4 * k, flexShrink: 1 }}>
        {showPhone ? <Text style={{ fontFamily: fonts.bold, fontSize: size * k, color }}>{brand.phone}</Text> : null}
        {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: size * 0.72 * k, color, opacity: 0.9 }}>{site}</Text> : null}
      </View>
    ) : null;

  const image = (style: object) => (
    <View style={[{ position: 'absolute', overflow: 'hidden', backgroundColor: '#DCE5F2' }, style]}>
      {imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onImageLoad} /> : null}
    </View>
  );

  const headlineBlock = (color: string, size: number, subColor = color) =>
    showHeadline ? (
      <View style={{ gap: 10 * k }}>
        <Text style={[tf, { fontSize: size * k, lineHeight: size * 1.12 * k, color }]} numberOfLines={3}>
          {headline.title}
        </Text>
        {headline.subtitle ? (
          <Text style={{ fontFamily: fonts.semibold, fontSize: Math.max(34, size * 0.46) * k, color: subColor }} numberOfLines={2}>
            {headline.subtitle}
          </Text>
        ) : null}
      </View>
    ) : null;

  let body: React.ReactNode;
  if (template === 'bant') {
    const band = 160;
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: band * k })}
        {showHeadline ? (
          <LinearGradient colors={['rgba(8,16,32,0.62)', 'rgba(8,16,32,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 560 * k }} />
        ) : null}
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, top: 72 * k }}>{headlineBlock('#FFFFFF', titleSize(headline.title))}</View>
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: band * k,
            backgroundColor: brand.primary,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 48 * k,
            gap: 24 * k,
          }}
        >
          {logo(104)}
          {contact(readableOn(brand.primary), 'right')}
        </View>
      </>
    );
  } else if (template === 'kart') {
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <View
          style={{
            position: 'absolute',
            left: 48 * k,
            right: 48 * k,
            bottom: 48 * k,
            backgroundColor: '#FFFFFF',
            borderRadius: 36 * k,
            padding: 44 * k,
            gap: 28 * k,
          }}
        >
          {headlineBlock(brand.primary, Math.round(titleSize(headline.title) * 0.78), brand.secondary)}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 * k }}>
            {logo(84, '#F3F5F8')}
            {contact(INK, 'right', 36)}
          </View>
        </View>
      </>
    );
  } else if (template === 'cerceve') {
    const top = showHeadline ? 230 : 40;
    const bottom = 170;
    const fg = readableOn(brand.primary);
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: brand.primary }]} />
        {image({ left: 40 * k, right: 40 * k, top: top * k, bottom: bottom * k, borderRadius: 28 * k })}
        <View style={{ position: 'absolute', left: 56 * k, right: 56 * k, top: 0, height: top * k, justifyContent: 'center' }}>
          {headlineBlock(fg, Math.min(64, Math.round(titleSize(headline.title) * 0.7)))}
        </View>
        <View
          style={{
            position: 'absolute',
            left: 48 * k,
            right: 48 * k,
            bottom: 0,
            height: bottom * k,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24 * k,
          }}
        >
          {logo(100)}
          {contact(fg, 'right')}
        </View>
      </>
    );
  } else {
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <LinearGradient colors={['rgba(8,16,32,0)', 'rgba(8,16,32,0.7)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 640 * k }} />
        <View style={{ position: 'absolute', top: 48 * k, right: 48 * k }}>{logo(92)}</View>
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, bottom: 170 * k }}>{headlineBlock('#FFFFFF', titleSize(headline.title))}</View>
        {showPhone || showSite ? (
          <View
            style={{
              position: 'absolute',
              left: 64 * k,
              bottom: 56 * k,
              borderRadius: 999,
              backgroundColor: brand.primary,
              paddingHorizontal: 32 * k,
              height: 80 * k,
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: fonts.bold, fontSize: 34 * k, color: readableOn(brand.primary) }}>
              {[showPhone ? brand.phone : '', showSite ? site : ''].filter(Boolean).join('  ·  ')}
            </Text>
          </View>
        ) : null}
      </>
    );
  }

  return <View style={{ width, height, overflow: 'hidden', backgroundColor: '#DCE5F2' }}>{body}</View>;
}
