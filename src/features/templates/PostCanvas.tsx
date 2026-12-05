import React from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { FontStyle } from '@/db/repositories';
import { displayWebsite, readableOn, shade, titleSize, withAlpha, type Headline, type TemplateId, type TemplatePrefs } from '@/lib/templates/templates';
import { fonts } from '@/theme';

/**
 * Paylaşılacak görselin kendisi: üretilen görsel + şablon (logo, telefon, web, başlık).
 * Tasarım sabit renk kullanır (tema değil), çünkü çıktı acentenin kurumsal renkleriyle basılır.
 * Tüm ölçüler 1080 px genişliğe göre yazılıp `k` ile ölçeklenir.
 */

export interface Brand {
  agencyName: string;
  logoUri: string | null;
  /** Logonun en/boy oranı; logo yalnızca kendi boyutunda çizilir. */
  logoAspect?: number | null;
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
const PAPER = '#F6F3EE';
const H = 1350;

function titleFont(style: FontStyle): TextStyle {
  if (style === 'klasik') return { fontFamily: Platform.select({ ios: 'Georgia-Bold', default: 'serif' }) };
  if (style === 'guclu') return { fontFamily: fonts.bold, textTransform: 'uppercase', letterSpacing: 0.5 };
  return { fontFamily: fonts.bold, letterSpacing: -1 };
}

/**
 * Yalnızca logonun kendisi: verilen yükseklikte, kendi oranıyla (en fazla `maxW` genişlik).
 * Ayarlarda "logo zemini" seçildiyse logonun hemen çevresinde küçük bir zemin olur.
 */
export function BrandLogo({ brand, plate, h, maxW, k, onDark }: { brand: Brand; plate: TemplatePrefs['logoPlate']; h: number; maxW: number; k: number; onDark: boolean }) {
  const pad = plate === 'none' ? 0 : 16;
  const innerH = h - pad * 2;
  const innerMaxW = maxW - pad * 2;
  const wrap = (child: React.ReactNode) =>
    plate === 'none' ? (
      child
    ) : (
      <View style={{ padding: pad * k, borderRadius: 18 * k, backgroundColor: plate === 'light' ? '#FFFFFF' : '#0B1220', alignSelf: 'flex-start' }}>{child}</View>
    );

  if (brand.logoUri) {
    const aspect = brand.logoAspect && brand.logoAspect > 0 ? brand.logoAspect : null;
    let w = aspect ? innerH * aspect : innerMaxW;
    let hh = innerH;
    if (w > innerMaxW) {
      w = innerMaxW;
      hh = aspect ? innerMaxW / aspect : innerH;
    }
    return wrap(<Image source={{ uri: brand.logoUri }} style={{ width: w * k, height: hh * k }} contentFit="contain" />);
  }
  const color = plate === 'light' ? INK : plate === 'dark' ? '#FFFFFF' : onDark ? '#FFFFFF' : INK;
  return wrap(
    <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: Math.min(44, innerH * 0.5) * k, color, maxWidth: innerMaxW * k, letterSpacing: -0.3 }}>
      {brand.agencyName}
    </Text>,
  );
}

export function PostCanvas({ width, imageUri, template, prefs, brand, headline, onImageLoad }: Props) {
  const k = width / 1080;
  const height = width * 1.25;
  const tf = titleFont(brand.fontStyle);
  const site = displayWebsite(brand.website);
  const showPhone = prefs.showPhone && !!brand.phone;
  const showSite = prefs.showWebsite && !!site;
  const showHeadline = prefs.showHeadline && !!headline.title;
  const showEyebrow = showHeadline && prefs.showDate !== false && !!headline.eyebrow;
  const plate = prefs.logoPlate ?? 'none';

  const logo = (h: number, onDark: boolean, maxW = 420) => (prefs.showLogo ? <BrandLogo brand={brand} plate={plate} h={h} maxW={maxW} k={k} onDark={onDark} /> : null);

  const contact = (color: string, align: 'left' | 'right', size = 40) =>
    showPhone || showSite ? (
      <View style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start', gap: 4 * k, flexShrink: 1 }}>
        {showPhone ? <Text style={{ fontFamily: fonts.bold, fontSize: size * k, color, letterSpacing: 0.3 }}>{brand.phone}</Text> : null}
        {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: size * 0.68 * k, color, opacity: 0.85, letterSpacing: 0.4 }}>{site}</Text> : null}
      </View>
    ) : null;

  const image = (style: object, blur?: number) => (
    <View style={[{ position: 'absolute', overflow: 'hidden', backgroundColor: '#DCE5F2' }, style]}>
      {imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onImageLoad} blurRadius={blur} /> : null}
    </View>
  );

  const eyebrow = (color: string, accent: string) =>
    showEyebrow ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 * k }}>
        <View style={{ width: 56 * k, height: 6 * k, borderRadius: 3 * k, backgroundColor: accent }} />
        <Text style={{ fontFamily: fonts.semibold, fontSize: 30 * k, letterSpacing: 6 * k, color }}>{headline.eyebrow}</Text>
      </View>
    ) : null;

  const headlineBlock = (color: string, size: number, subColor = color, lines = 3) =>
    showHeadline ? (
      <View style={{ gap: 14 * k }}>
        <Text style={[tf, { fontSize: size * k, lineHeight: size * 1.06 * k, color }]} numberOfLines={lines}>
          {headline.title}
        </Text>
        {headline.subtitle ? (
          <Text style={{ fontFamily: fonts.semibold, fontSize: Math.max(34, size * 0.42) * k, color: subColor, letterSpacing: 0.2 }} numberOfLines={2}>
            {headline.subtitle}
          </Text>
        ) : null}
      </View>
    ) : null;

  const hairline = (color: string) => <View style={{ height: Math.max(1, 2 * k), backgroundColor: color }} />;

  let body: React.ReactNode;

  if (template === 'gradyan') {
    // Tam ekran görsel; kurumsal rengin koyusuna doğru derin geçiş; iri başlık.
    const deep = shade(brand.primary, 0.6);
    const big = Math.min(104, Math.round(titleSize(headline.title) * 1.08));
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <LinearGradient colors={['rgba(5,10,20,0.55)', 'rgba(5,10,20,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 320 * k }} />
        <LinearGradient
          colors={[withAlpha(deep, 0), withAlpha(deep, 0.78), withAlpha(deep, 0.97)]}
          locations={[0, 0.45, 1]}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 900 * k }}
        />
        <View style={{ position: 'absolute', left: 64 * k, top: 64 * k }}>{logo(104, true)}</View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, bottom: 64 * k, gap: 34 * k }}>
          {eyebrow('rgba(255,255,255,0.9)', brand.secondary)}
          {headlineBlock('#FFFFFF', big, 'rgba(255,255,255,0.82)')}
          {showPhone || showSite ? (
            <View style={{ gap: 26 * k }}>
              {hairline('rgba(255,255,255,0.28)')}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>{contact('#FFFFFF', 'left', 38)}</View>
            </View>
          ) : null}
        </View>
      </>
    );
  } else if (template === 'cam') {
    // Buzlu cam panel: panelin içi, görselin aynı bölgesinin bulanık hâlidir.
    const side = 48;
    const panelH = showHeadline ? (headline.title.length > 24 ? 520 : 460) : 230;
    const top = H - side - panelH;
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <LinearGradient colors={['rgba(5,10,20,0.45)', 'rgba(5,10,20,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 300 * k }} />
        <View style={{ position: 'absolute', left: 64 * k, top: 64 * k }}>{logo(100, true)}</View>
        <View
          style={{
            position: 'absolute',
            left: side * k,
            right: side * k,
            top: top * k,
            height: panelH * k,
            borderRadius: 44 * k,
            overflow: 'hidden',
            borderWidth: Math.max(1, 2 * k),
            borderColor: 'rgba(255,255,255,0.38)',
          }}
        >
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={{ position: 'absolute', left: -side * k, top: -top * k, width, height }} contentFit="cover" blurRadius={Math.max(8, 60 * k)} />
          ) : null}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(12,20,38,0.38)' }]} />
          <LinearGradient colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.02)']} style={StyleSheet.absoluteFill} />
          <View style={{ flex: 1, padding: 52 * k, justifyContent: 'space-between' }}>
            <View style={{ gap: 26 * k }}>
              {eyebrow('rgba(255,255,255,0.9)', brand.secondary)}
              {headlineBlock('#FFFFFF', Math.round(titleSize(headline.title) * 0.84), 'rgba(255,255,255,0.85)', 2)}
            </View>
            {showPhone || showSite ? (
              <View style={{ gap: 22 * k }}>
                {showHeadline ? hairline('rgba(255,255,255,0.25)') : null}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>{contact('#FFFFFF', 'left', 36)}</View>
              </View>
            ) : null}
          </View>
        </View>
      </>
    );
  } else if (template === 'dinamik') {
    // Eğik kurumsal renk bloğu + ince vurgu şeridi.
    const fg = readableOn(brand.primary);
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <View style={{ position: 'absolute', left: -140 * k, right: -140 * k, bottom: -200 * k, height: 800 * k, backgroundColor: brand.secondary, transform: [{ rotate: '-7deg' }] }} />
        <View style={{ position: 'absolute', left: -140 * k, right: -140 * k, bottom: -224 * k, height: 800 * k, backgroundColor: brand.primary, transform: [{ rotate: '-7deg' }] }} />
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.18)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 520 * k }} />
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, bottom: 64 * k, gap: 30 * k }}>
          {eyebrow(fg, brand.secondary)}
          {headlineBlock(fg, Math.round(titleSize(headline.title) * 0.9), fg === '#FFFFFF' ? 'rgba(255,255,255,0.85)' : INK, 2)}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 * k, marginTop: 6 * k }}>
            {logo(88, fg === '#FFFFFF', 400)}
            {contact(fg, 'right', 36)}
          </View>
        </View>
      </>
    );
  } else if (template === 'editoryal') {
    // Dergi düzeni: açık zemin, çerçeveli görsel, zarif başlık.
    const imgTop = 176;
    const imgH = 720;
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} />
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, top: 0, height: imgTop * k, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {showEyebrow ? (
            <Text style={{ fontFamily: fonts.semibold, fontSize: 28 * k, letterSpacing: 7 * k, color: INK, opacity: 0.75 }}>{headline.eyebrow}</Text>
          ) : (
            <View />
          )}
          {logo(84, false, 380)}
        </View>
        {image({ left: 56 * k, right: 56 * k, top: imgTop * k, height: imgH * k, borderRadius: 10 * k })}
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, top: (imgTop + imgH + 44) * k, bottom: 56 * k, justifyContent: 'space-between' }}>
          <View style={{ gap: 6 * k }}>
            {showHeadline ? (
              <View style={{ flexDirection: 'row', gap: 22 * k }}>
                <View style={{ width: 8 * k, borderRadius: 4 * k, backgroundColor: brand.secondary }} />
                <View style={{ flex: 1 }}>{headlineBlock(brand.primary, Math.min(76, Math.round(titleSize(headline.title) * 0.8)), INK, 2)}</View>
              </View>
            ) : null}
          </View>
          {showPhone || showSite ? (
            <View style={{ gap: 18 * k }}>
              {hairline('rgba(19,35,63,0.14)')}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                {showPhone ? <Text style={{ fontFamily: fonts.bold, fontSize: 32 * k, color: INK, letterSpacing: 1 }}>{brand.phone}</Text> : <View />}
                {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: 26 * k, color: INK, opacity: 0.7, letterSpacing: 1.5 }}>{site.toLocaleUpperCase('tr')}</Text> : null}
              </View>
            </View>
          ) : null}
        </View>
      </>
    );
  } else if (template === 'bant') {
    const band = 160;
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: band * k })}
        {showHeadline ? (
          <LinearGradient colors={['rgba(8,16,32,0.62)', 'rgba(8,16,32,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 560 * k }} />
        ) : null}
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, top: 72 * k, gap: 22 * k }}>
          {eyebrow('rgba(255,255,255,0.9)', brand.secondary)}
          {headlineBlock('#FFFFFF', titleSize(headline.title))}
        </View>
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
          {logo(96, readableOn(brand.primary) === '#FFFFFF')}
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
          {eyebrow(INK, brand.secondary)}
          {headlineBlock(brand.primary, Math.round(titleSize(headline.title) * 0.78), brand.secondary)}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 * k }}>
            {logo(80, false)}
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
          {logo(96, fg === '#FFFFFF')}
          {contact(fg, 'right')}
        </View>
      </>
    );
  } else {
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <LinearGradient colors={['rgba(8,16,32,0.4)', 'rgba(8,16,32,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 260 * k }} />
        <LinearGradient colors={['rgba(8,16,32,0)', 'rgba(8,16,32,0.7)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 640 * k }} />
        <View style={{ position: 'absolute', top: 56 * k, right: 56 * k }}>{logo(92, true, 380)}</View>
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, bottom: 170 * k, gap: 22 * k }}>
          {eyebrow('rgba(255,255,255,0.9)', brand.secondary)}
          {headlineBlock('#FFFFFF', titleSize(headline.title))}
        </View>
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
