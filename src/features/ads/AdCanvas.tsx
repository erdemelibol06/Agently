import React, { useEffect, useRef } from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { CardGlyph } from '@/features/templates/glyphs';
import type { Brand } from '@/features/templates/PostCanvas';
import { fitSize, fitTitle, type AdDesign } from '@/lib/ads/ads';
import { mediaUri } from '@/lib/media';
import { displayWebsite, formatPhone, shade, withAlpha } from '@/lib/templates/templates';
import { fonts } from '@/theme';

/**
 * Reklam görseli (1080×1350, `k` ile ölçeklenir): yazısız yapay zekâ arka planı ve kart görselleri üzerine
 * uygulamanın bastığı logo, üst yazı, başlık, ürün kartları, öne çıkanlar ve çağrı düğmesi.
 * Tasarım sabit renk kullanır (tema değil): çıktı acentenin kurumsal rengiyle basılır.
 */

const W = 1080;
const H = 1350;
const INK = '#13233F';
const isHex = (c: string | null | undefined): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c.trim());

export function adImageCount(design: AdDesign, brand: Brand): number {
  return (design.backgroundImage ? 1 : 0) + design.cards.filter((c) => c.image).length + (brand.logoUri ? 1 : 0);
}

export function AdCanvas({ width, design, brand, onImagesLoaded }: { width: number; design: AdDesign; brand: Brand; onImagesLoaded?: () => void }) {
  const k = width / W;
  const primary = isHex(brand.primary) ? brand.primary : '#1E40AF';
  const deep = shade(primary, -0.45);
  const dark = shade(primary, -0.25);
  const n = Math.max(1, design.cards.length);

  // Tüm görseller yüklenince (dışa aktarma için) haber verir; hata da yüklenmiş sayılır.
  const total = adImageCount(design, brand);
  const loaded = useRef(0);
  useEffect(() => {
    loaded.current = 0;
    if (total === 0) onImagesLoaded?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, design.backgroundImage, brand.logoUri]);
  const tick = () => {
    loaded.current += 1;
    if (loaded.current === total) onImagesLoaded?.();
  };

  const t = (size: number, extra: TextStyle = {}): TextStyle => ({ fontFamily: fonts.bold, fontSize: size * k, color: INK, ...extra });

  const cardInner = (W - 88 - 22 * (n - 1)) / n - 50;
  const headline = design.headline.trim().toLocaleUpperCase('tr');
  const headSize = fitSize(headline, 940, 92, 0.7);
  const ctaSize = fitSize(design.ctaTitle, 700, 46, 0.6);
  const titleBase = n === 1 ? 58 : n === 2 ? 50 : 42;
  const textSize = n === 1 ? 30 : n === 2 ? 28 : 25;
  const contact = design.showContact ? [brand.phone ? formatPhone(brand.phone) : '', brand.website ? displayWebsite(brand.website) : ''].filter(Boolean) : [];

  return (
    <View style={{ width, height: H * k, backgroundColor: '#FFFFFF', overflow: 'hidden' }}>
      {/* Arka plan */}
      {design.backgroundImage ? (
        <Image source={{ uri: mediaUri(design.backgroundImage) }} style={{ position: 'absolute', width, height: H * k }} contentFit="cover" onLoad={tick} onError={tick} />
      ) : (
        <LinearGradient colors={['#EEF3FA', '#FFFFFF']} style={{ position: 'absolute', width, height: H * k }} />
      )}
      <LinearGradient
        colors={['rgba(255,255,255,0.94)', 'rgba(255,255,255,0.72)', 'rgba(255,255,255,0)']}
        locations={[0, 0.55, 1]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 470 * k }}
      />
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.96)', '#FFFFFF']}
        locations={[0, 0.45, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 470 * k }}
      />

      {/* Üst: logo, üst yazı, başlık */}
      <View style={{ alignItems: 'center', paddingTop: 44 * k, paddingHorizontal: 60 * k }}>
        <Logo brand={brand} k={k} color={dark} onLoad={tick} />
        {design.overline.trim() ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22 * k, marginTop: 26 * k }}>
            <View style={{ width: 90 * k, height: 2 * k, backgroundColor: withAlpha(deep, 0.7) }} />
            <Text numberOfLines={1} style={t(28, { fontFamily: fonts.semibold, letterSpacing: 9 * k, color: deep })}>
              {design.overline.trim().toLocaleUpperCase('tr')}
            </Text>
            <View style={{ width: 90 * k, height: 2 * k, backgroundColor: withAlpha(deep, 0.7) }} />
          </View>
        ) : null}
        <Text numberOfLines={1} style={t(headSize, { color: deep, fontStyle: 'italic', letterSpacing: -1 * k, marginTop: 6 * k, textAlign: 'center', maxWidth: 980 * k })}>
          {headline}
        </Text>
        <Svg width={300 * k} height={22 * k} viewBox="0 0 300 22">
          <Path d="M4 16 C 90 4, 210 2, 296 8" stroke={primary} strokeWidth={5} strokeLinecap="round" fill="none" />
        </Svg>
      </View>

      {/* Ürün kartları */}
      <View style={{ flexDirection: 'row', gap: 22 * k, paddingHorizontal: 44 * k, marginTop: 30 * k, height: 600 * k }}>
        {design.cards.map((c, i) => {
          const { size: titleSize, lines: titleLines } = fitTitle(c.title.toLocaleUpperCase('tr'), cardInner, titleBase);
          return (
          <View
            key={i}
            style={{
              flex: 1,
              borderTopLeftRadius: 70 * k,
              borderTopRightRadius: 70 * k,
              borderBottomLeftRadius: 30 * k,
              borderBottomRightRadius: 30 * k,
              overflow: 'hidden',
              borderWidth: 2.5 * k,
              borderColor: 'rgba(255,255,255,0.55)',
              backgroundColor: deep,
            }}
          >
            <LinearGradient colors={[withAlpha(dark, 0.94), withAlpha(deep, 0.98)]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
            <View style={{ alignItems: 'center', paddingTop: 34 * k, paddingHorizontal: 22 * k, gap: 12 * k }}>
              <CardGlyph icon={c.icon} size={74 * k} color="#FFFFFF" />
              <Text numberOfLines={titleLines} style={t(titleSize, { color: '#FFFFFF', textAlign: 'center', lineHeight: titleSize * 1.08 * k })}>
                {c.title.trim().toLocaleUpperCase('tr')}
              </Text>
              {c.text.trim() ? (
                <Text numberOfLines={n === 3 ? 4 : 3} style={t(textSize, { fontFamily: fonts.medium, color: 'rgba(255,255,255,0.9)', textAlign: 'center', lineHeight: textSize * 1.3 * k })}>
                  {c.text.trim()}
                </Text>
              ) : null}
            </View>
            {!c.image ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 36 * k, opacity: 0.16 }}>
                <CardGlyph icon={c.icon} size={(n === 1 ? 260 : 190) * k} color="#FFFFFF" />
              </View>
            ) : null}
            {c.image ? (
              <View style={{ flex: 1, marginTop: 18 * k }}>
                <Image source={{ uri: mediaUri(c.image) }} style={{ flex: 1 }} contentFit="cover" onLoad={tick} onError={tick} />
                <LinearGradient colors={[withAlpha(deep, 0.98), withAlpha(deep, 0)]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 90 * k }} />
              </View>
            ) : null}
          </View>
          );
        })}
      </View>

      {/* Öne çıkanlar */}
      {design.features.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 34 * k, paddingHorizontal: 40 * k }}>
          {design.features.map((f, i) => (
            <View key={i} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
              {i > 0 ? <View style={{ width: 2 * k, height: 70 * k, backgroundColor: 'rgba(19,35,63,0.15)', marginRight: 14 * k }} /> : null}
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 * k, justifyContent: 'center' }}>
                <CardGlyph icon={f.icon} size={(design.features.length > 3 ? 54 : 62) * k} color={dark} />
                <Text numberOfLines={2} style={t(design.features.length > 3 ? 24 : 27, { fontFamily: fonts.semibold, flexShrink: 1, lineHeight: (design.features.length > 3 ? 29 : 33) * k })}>
                  {f.label.trim()}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* Çağrı ve iletişim (en altta) */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: (contact.length ? 62 : 46) * k, alignItems: 'center' }}>
        {design.ctaTitle.trim() || design.ctaText.trim() ? (
          <LinearGradient
            colors={[dark, deep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 34 * k, paddingVertical: 22 * k, paddingHorizontal: 54 * k, alignItems: 'center', minWidth: 720 * k, maxWidth: 960 * k, borderWidth: 2 * k, borderColor: 'rgba(255,255,255,0.4)' }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 * k }}>
              <CardGlyph icon="calendar" size={52 * k} color="#FFFFFF" />
              <Text numberOfLines={1} style={t(ctaSize, { color: '#FFFFFF', flexShrink: 1 })}>
                {design.ctaTitle.trim()}
              </Text>
            </View>
            {design.ctaText.trim() ? (
              <Text numberOfLines={2} style={t(27, { fontFamily: fonts.medium, color: 'rgba(255,255,255,0.92)', textAlign: 'center', marginTop: 4 * k })}>
                {design.ctaText.trim()}
              </Text>
            ) : null}
          </LinearGradient>
        ) : null}
      </View>
      {contact.length ? (
        <Text numberOfLines={1} style={t(25, { fontFamily: fonts.semibold, color: withAlpha(INK, 0.75), position: 'absolute', bottom: 18 * k, left: 0, right: 0, textAlign: 'center', letterSpacing: 0.5 * k })}>
          {contact.join('   ·   ')}
        </Text>
      ) : null}
    </View>
  );
}

function Logo({ brand, k, color, onLoad }: { brand: Brand; k: number; color: string; onLoad: () => void }) {
  if (brand.logoUri) {
    const aspect = brand.logoAspect && brand.logoAspect > 0 ? brand.logoAspect : 3;
    const maxW = 560;
    let h = 120;
    let w = h * aspect;
    if (w > maxW) {
      w = maxW;
      h = maxW / aspect;
    }
    return <Image source={{ uri: brand.logoUri }} style={{ width: w * k, height: h * k }} contentFit="contain" onLoad={onLoad} onError={onLoad} />;
  }
  if (!brand.agencyName.trim()) return null;
  return (
    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.bold, fontSize: 70 * k, color, letterSpacing: -1 * k, maxWidth: 900 * k }}>
      {brand.agencyName}
    </Text>
  );
}
