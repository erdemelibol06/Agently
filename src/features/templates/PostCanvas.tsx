import React from 'react';
import { Platform, StyleSheet, View, type TextStyle } from 'react-native';
// Güçlü yazı stili (büyük harf) Türkçe kurallarıyla: "İ", "Ş".
import { TrText as Text } from '@/components/trCase';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { FontStyle } from '@/db/repositories';
import { mediaUri } from '@/lib/media';
import { displayWebsite, findCustomTemplate, formatPhone, lineChunks, readableOn, shade, termOf, titleSize, withAlpha, type CustomTemplate, type Headline, type TemplateId, type TemplatePrefs } from '@/lib/templates/templates';
import { CardGlyph, SwipeGlyph, WhatsAppGlyph } from './glyphs';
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
  /** Önizleme: henüz kaydedilmemiş kullanıcı şablonu. */
  customOverride?: CustomTemplate;
}

const INK = '#13233F';
const PAPER = '#F6F3EE';
const H = 1350;
const SERIF_BOLD = Platform.select({ ios: 'Georgia-Bold', default: 'serif' });
const SERIF_ITALIC = Platform.select({ ios: 'Georgia-Italic', default: 'serif' });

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

/** WhatsApp simgesi + okunaklı telefon ("0312 270 11 11"). */
export function PhoneText({ phone, size, color, k, letterSpacing = 0.3 }: { phone: string; size: number; color: string; k: number; letterSpacing?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.28 * k }}>
      <WhatsAppGlyph size={size * 1.08 * k} />
      <Text style={{ fontFamily: fonts.bold, fontSize: size * k, color, letterSpacing }}>{formatPhone(phone)}</Text>
    </View>
  );
}

export function PostCanvas({ width, imageUri, template, prefs, brand, headline, onImageLoad, customOverride }: Props) {
  const k = width / 1080;
  const height = width * 1.25;
  const tf = titleFont(brand.fontStyle);
  const site = displayWebsite(brand.website);
  const showPhone = prefs.showPhone && !!brand.phone;
  const showSite = prefs.showWebsite && !!site;
  const showHeadline = prefs.showHeadline && !!headline.title;
  const showEyebrow = showHeadline && prefs.showDate !== false && !!headline.eyebrow;
  const plate = prefs.logoPlate ?? 'none';

  // Logo, şablonların ilk ölçülerinden %20 büyük çizilir (okunaklı ve belirgin olsun diye).
  const LOGO_SCALE = 1.2;
  const logo = (h: number, onDark: boolean, maxW = 420) =>
    prefs.showLogo ? <BrandLogo brand={brand} plate={plate} h={Math.round(h * LOGO_SCALE)} maxW={Math.round(maxW * LOGO_SCALE)} k={k} onDark={onDark} /> : null;

  const contact = (color: string, align: 'left' | 'right', size = 40) =>
    showPhone || showSite ? (
      <View style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start', gap: 4 * k, flexShrink: 1 }}>
        {showPhone ? <PhoneText phone={brand.phone} size={size} color={color} k={k} /> : null}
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

  /** Kapsayıcısını dolduran görsel (çerçeve içindeki fotoğraflar için). */
  const fill = () => (imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" onLoad={onImageLoad} /> : null);

  /** Ortalı başlık ve alt başlık. */
  const centerTitle = (color: string, size: number, subColor = color, serifSub = false) =>
    showHeadline ? (
      <View style={{ gap: 14 * k, alignItems: 'center' }}>
        <Text style={[tf, { fontSize: size * k, lineHeight: size * 1.08 * k, color, textAlign: 'center' }]} numberOfLines={3}>
          {headline.title}
        </Text>
        {headline.subtitle ? (
          <Text style={{ fontFamily: serifSub ? SERIF_ITALIC : fonts.semibold, fontSize: Math.max(32, size * 0.44) * k, color: subColor, textAlign: 'center' }} numberOfLines={2}>
            {headline.subtitle}
          </Text>
        ) : null}
      </View>
    ) : (
      <View />
    );

  /** Telefon solda, web adresi sağda tek satır. */
  const contactRow = (color: string, size: number) =>
    showPhone || showSite ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 * k }}>
        {showPhone ? <PhoneText phone={brand.phone} size={size} color={color} k={k} /> : <View />}
        {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: size * 0.74 * k, color, opacity: 0.85, letterSpacing: 1.2 }}>{site.toUpperCase()}</Text> : null}
      </View>
    ) : (
      <View />
    );

  /** Ortalı iletişim: telefon · web adresi. */
  const contactCenter = (color: string, size: number) =>
    showPhone || showSite ? (
      <View style={{ alignItems: 'center', gap: 8 * k }}>
        {showPhone ? <PhoneText phone={brand.phone} size={size} color={color} k={k} /> : null}
        {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: size * 0.74 * k, color, opacity: 0.85, letterSpacing: 1.5 }}>{site.toUpperCase()}</Text> : null}
      </View>
    ) : (
      <View />
    );

  const hairline = (color: string) => <View style={{ height: Math.max(1, 2 * k), backgroundColor: color }} />;

  let body: React.ReactNode;

  const custom = customOverride ?? findCustomTemplate(template);
  if (custom) {
    // Kullanıcının eklediği şablon: PNG görselin üzerine çerçeve ya da bant olarak konur; logo ve iletişim
    // PNG'nin içindedir, ayrıca çizilmez. Başlık, bant üstteyse altta, değilse üstte yazılır.
    // Bant asıl boyutunda (gönderi genişliğine oranı) ve asıl yerinde çizilir; "kenardan boşluklu" ise köşeleri yuvarlak.
    const inset = custom.placement !== 'tam' && custom.inset ? 40 : 0;
    const bandW = custom.placement === 'tam' ? 1080 : Math.min(1080 - inset * 2, 1080 * (custom.size ?? 1));
    const bandH = custom.placement === 'tam' ? H : Math.min(H * 0.6, bandW / custom.aspect);
    const bandLeft = custom.align === 'sol' ? inset : custom.align === 'sag' ? 1080 - inset - bandW : (1080 - bandW) / 2;
    const headlineAtBottom = custom.placement === 'ust';
    const overlay =
      custom.placement === 'tam'
        ? { left: 0, top: 0, width, height }
        : {
            left: bandLeft * k,
            width: bandW * k,
            height: bandH * k,
            ...(custom.placement === 'alt' ? { bottom: inset * k } : { top: inset * k }),
            ...(inset ? { borderRadius: 20 * k } : null),
          };
    const titleGap = custom.placement === 'tam' ? 64 : 48;
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        {showHeadline && custom.showHeadline ? (
          <>
            <LinearGradient
              colors={headlineAtBottom ? ['rgba(5,10,20,0)', 'rgba(5,10,20,0.62)'] : ['rgba(5,10,20,0.62)', 'rgba(5,10,20,0)']}
              style={{ position: 'absolute', left: 0, right: 0, height: 560 * k, ...(headlineAtBottom ? { bottom: 0 } : { top: 0 }) }}
            />
            <View
              style={{
                position: 'absolute',
                left: 64 * k,
                right: 64 * k,
                gap: 24 * k,
                ...(headlineAtBottom ? { bottom: 64 * k } : { top: (custom.placement === 'tam' ? titleGap : 64) * k }),
              }}
            >
              {eyebrow('rgba(255,255,255,0.92)', '#FFFFFF')}
              {headlineBlock('#FFFFFF', titleSize(headline.title), 'rgba(255,255,255,0.88)')}
            </View>
          </>
        ) : null}
        {/* Tam çerçeve gönderiyle aynı orandaysa tam oturur; oranı farklıysa uzatılmaz (sığdırılır). */}
        <Image
          source={{ uri: mediaUri(custom.fileName) }}
          style={{ position: 'absolute', ...overlay }}
          contentFit={custom.placement === 'tam' && Math.abs(custom.aspect - 0.8) < 0.04 ? 'fill' : 'contain'}
          contentPosition={custom.placement === 'ust' ? 'top' : 'bottom'}
        />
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
                {showPhone ? <PhoneText phone={brand.phone} size={32} color={INK} k={k} letterSpacing={1} /> : <View />}
                {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: 26 * k, color: INK, opacity: 0.7, letterSpacing: 1.5 }}>{site.toUpperCase()}</Text> : null}
              </View>
            </View>
          ) : null}
        </View>
      </>
    );
  } else if (template === 'soru') {
    // Soru-cevap: üstte görsel, altta açık panelde büyük soru ve kısa cevap.
    const card = headline.card;
    const question = card?.question || headline.title;
    const panelTop = 600;
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, height: (panelTop + 80) * k })}
        <LinearGradient colors={['rgba(5,10,20,0.45)', 'rgba(5,10,20,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 260 * k }} />
        <View style={{ position: 'absolute', left: 64 * k, top: 60 * k }}>{logo(96, true)}</View>
        <View style={{ position: 'absolute', left: 0, right: 0, top: panelTop * k, bottom: 0, backgroundColor: PAPER, borderTopLeftRadius: 56 * k, borderTopRightRadius: 56 * k }} />
        <View
          style={{
            position: 'absolute',
            left: 64 * k,
            top: (panelTop - 70) * k,
            width: 140 * k,
            height: 140 * k,
            borderRadius: 70 * k,
            backgroundColor: brand.secondary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: fonts.bold, fontSize: 92 * k, color: readableOn(brand.secondary), marginTop: -6 * k }}>?</Text>
        </View>
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, top: (panelTop + 100) * k, bottom: 56 * k, justifyContent: 'space-between' }}>
          <View style={{ gap: 26 * k }}>
            <Text style={[tf, { fontSize: Math.min(70, titleSize(question) * 0.82) * k, lineHeight: Math.min(70, titleSize(question) * 0.82) * 1.1 * k, color: brand.primary }]} numberOfLines={3}>
              {question}
            </Text>
            {card?.answer ? (
              <Text style={{ fontFamily: fonts.medium, fontSize: 36 * k, lineHeight: 50 * k, color: INK, opacity: 0.86 }} numberOfLines={4}>
                {card.answer}
              </Text>
            ) : null}
          </View>
          <View style={{ gap: 18 * k }}>
            {hairline('rgba(19,35,63,0.14)')}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 24 * k }}>
              {showHeadline && headline.subtitle ? (
                <Text style={{ fontFamily: fonts.semibold, fontSize: 28 * k, color: brand.secondary, flexShrink: 1 }} numberOfLines={1}>
                  {headline.subtitle}
                </Text>
              ) : (
                <View />
              )}
              {contact(INK, 'right', 32)}
            </View>
          </View>
        </View>
      </>
    );
  } else if (template === 'karusel') {
    const slide = headline.slide;
    const dots = (total: number, current: number, color: string) => (
      <View style={{ flexDirection: 'row', gap: 12 * k }}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={{ width: (i + 1 === current ? 44 : 14) * k, height: 14 * k, borderRadius: 7 * k, backgroundColor: color, opacity: i + 1 === current ? 1 : 0.35 }} />
        ))}
      </View>
    );
    const total = (headline.card?.points.length ?? 0) + 2;
    if (!slide) {
      // Kapak: tam ekran görsel, büyük başlık, "kaydırın" işareti.
      const deep = shade(brand.primary, 0.6);
      body = (
        <>
          {image({ left: 0, right: 0, top: 0, bottom: 0 })}
          <LinearGradient colors={[withAlpha(deep, 0), withAlpha(deep, 0.8), withAlpha(deep, 0.97)]} locations={[0, 0.5, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 860 * k }} />
          <View style={{ position: 'absolute', left: 64 * k, top: 60 * k }}>{logo(96, true)}</View>
          <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, bottom: 72 * k, gap: 40 * k }}>
            {headlineBlock('#FFFFFF', Math.min(100, Math.round(titleSize(headline.title) * 1.04)), 'rgba(255,255,255,0.85)')}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              {dots(total, 1, '#FFFFFF')}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 * k }}>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 32 * k, color: '#FFFFFF', letterSpacing: 1 }}>Kaydırın</Text>
                <SwipeGlyph size={52 * k} color="#FFFFFF" />
              </View>
            </View>
          </View>
        </>
      );
    } else if (slide.kind === 'point') {
      // Madde sayfası: açık zemin, büyük sıra numarası ve madde.
      body = (
        <>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} />
          {image({ left: 0, right: 0, top: 0, height: 380 * k })}
          <LinearGradient colors={[withAlpha(PAPER, 0), PAPER]} style={{ position: 'absolute', left: 0, right: 0, top: 180 * k, height: 200 * k }} />
          <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 380 * k, bottom: 64 * k, justifyContent: 'space-between' }}>
            <View style={{ gap: 36 * k }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 150 * k, lineHeight: 160 * k, color: brand.secondary, letterSpacing: -4 * k }}>{String(slide.index - 1).padStart(2, '0')}</Text>
              <Text style={[tf, { fontSize: 64 * k, lineHeight: 76 * k, color: brand.primary }]} numberOfLines={4}>
                {slide.text}
              </Text>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 30 * k, color: INK, opacity: 0.6 }} numberOfLines={1}>
                {headline.title}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              {logo(76, false, 340)}
              {dots(slide.total, slide.index, brand.primary)}
            </View>
          </View>
        </>
      );
    } else {
      // Son sayfa: iletişim.
      const fg = readableOn(brand.primary);
      body = (
        <>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: brand.primary }]} />
          {image({ left: 0, right: 0, top: 0, bottom: 0 }, 50)}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(brand.primary, 0.86) }]} />
          <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 56 * k }}>
            {logo(150, fg === '#FFFFFF', 640)}
            <Text style={[tf, { fontSize: 64 * k, lineHeight: 76 * k, color: fg, textAlign: 'center' }]}>Poliçenizle ilgili sorularınız için bize ulaşın</Text>
            {showPhone ? <PhoneText phone={brand.phone} size={56} color={fg} k={k} /> : null}
            {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: 36 * k, color: fg, opacity: 0.85, letterSpacing: 1 }}>{site}</Text> : null}
            {dots(slide.total, slide.index, fg)}
          </View>
        </>
      );
    }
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
  } else if (template === 'kose') {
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 * k }}>
              {showPhone ? <PhoneText phone={brand.phone} size={34} color={readableOn(brand.primary)} k={k} /> : null}
              {showSite ? (
                <Text style={{ fontFamily: fonts.bold, fontSize: 34 * k, color: readableOn(brand.primary) }}>
                  {showPhone ? '·  ' : ''}
                  {site}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </>
    );
  } else if (template === 'liste') {
    // Kontrol listesi: koyulaştırılmış görsel üzerinde başlık ve numaralı 3 madde.
    const deep = shade(brand.primary, 0.65);
    const points = headline.card?.points ?? [];
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <LinearGradient colors={[withAlpha(deep, 0.35), withAlpha(deep, 0.88), withAlpha(deep, 0.97)]} locations={[0, 0.38, 1]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', left: 64 * k, top: 60 * k }}>{logo(92, true)}</View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 300 * k, bottom: 64 * k, justifyContent: 'space-between' }}>
          <View style={{ gap: 48 * k }}>
            <Text style={[tf, { fontSize: Math.min(76, titleSize(headline.title) * 0.86) * k, lineHeight: Math.min(76, titleSize(headline.title) * 0.86) * 1.08 * k, color: '#FFFFFF' }]} numberOfLines={3}>
              {headline.title}
            </Text>
            <View style={{ gap: 30 * k }}>
              {points.map((p, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 28 * k }}>
                  <View style={{ width: 76 * k, height: 76 * k, borderRadius: 38 * k, backgroundColor: brand.secondary, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: fonts.bold, fontSize: 38 * k, color: readableOn(brand.secondary) }}>{i + 1}</Text>
                  </View>
                  <Text style={{ flex: 1, fontFamily: fonts.semibold, fontSize: 38 * k, lineHeight: 48 * k, color: '#FFFFFF' }} numberOfLines={2}>
                    {p}
                  </Text>
                </View>
              ))}
            </View>
          </View>
          {showPhone || showSite ? (
            <View style={{ gap: 24 * k }}>
              {hairline('rgba(255,255,255,0.25)')}
              {contact('#FFFFFF', 'left', 36)}
            </View>
          ) : null}
        </View>
      </>
    );
  } else if (template === 'ikon') {
    // İkonlu kart: kurumsal renk zemin, köşede yuvarlak görsel, büyük ikon, başlık ve tek cümle.
    const fg = readableOn(brand.primary);
    const icon = headline.icon ?? 'shield';
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: brand.primary }]} />
        <LinearGradient colors={[withAlpha(shade(brand.primary, 0.45), 0), withAlpha(shade(brand.primary, 0.45), 0.9)]} style={StyleSheet.absoluteFill} />
        {image({ right: -140 * k, top: -120 * k, width: 760 * k, height: 760 * k, borderRadius: 380 * k, borderWidth: 14 * k, borderColor: withAlpha('#FFFFFF', 0.9) })}
        <View style={{ position: 'absolute', left: 64 * k, top: 60 * k }}>{logo(92, fg === '#FFFFFF', 360)}</View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 560 * k, bottom: 64 * k, justifyContent: 'space-between' }}>
          <View style={{ gap: 34 * k }}>
            <View style={{ width: 168 * k, height: 168 * k, borderRadius: 44 * k, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
              <CardGlyph icon={icon} size={108 * k} color={brand.primary} />
            </View>
            <Text style={[tf, { fontSize: Math.min(76, titleSize(headline.title) * 0.86) * k, lineHeight: Math.min(76, titleSize(headline.title) * 0.86) * 1.08 * k, color: fg }]} numberOfLines={3}>
              {headline.title}
            </Text>
            {headline.card?.answer ? (
              <Text style={{ fontFamily: fonts.medium, fontSize: 34 * k, lineHeight: 48 * k, color: fg, opacity: 0.88 }} numberOfLines={3}>
                {headline.card.answer}
              </Text>
            ) : null}
          </View>
          {contact(fg, 'left', 36)}
        </View>
      </>
    );
  } else if (template === 'bolunmus') {
    // Bölünmüş: üstte görsel, altta kurumsal renk zemin; aradaki ince vurgu şeridi.
    const split = 760;
    const fg = readableOn(brand.primary);
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: brand.primary }]} />
        {image({ left: 0, right: 0, top: 0, height: split * k })}
        <LinearGradient colors={['rgba(5,10,20,0.45)', 'rgba(5,10,20,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 260 * k }} />
        <View style={{ position: 'absolute', left: 64 * k, top: 60 * k }}>{logo(96, true)}</View>
        <View style={{ position: 'absolute', left: 0, right: 0, top: (split - 6) * k, height: 12 * k, backgroundColor: brand.secondary }} />
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: (split + 56) * k, bottom: 60 * k, justifyContent: 'space-between' }}>
          <View style={{ gap: 24 * k }}>
            {eyebrow(fg, brand.secondary)}
            {headlineBlock(fg, Math.min(84, Math.round(titleSize(headline.title) * 0.9)), fg === '#FFFFFF' ? 'rgba(255,255,255,0.85)' : INK, 2)}
          </View>
          {contactRow(fg, 34)}
        </View>
      </>
    );
  } else if (template === 'polaroid') {
    // Polaroid: krem zeminde hafif eğik, beyaz kenarlı fotoğraf.
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} />
        <View style={{ position: 'absolute', right: -160 * k, top: -160 * k, width: 520 * k, height: 520 * k, borderRadius: 260 * k, backgroundColor: withAlpha(brand.secondary, 0.18) }} />
        <View style={{ position: 'absolute', left: 64 * k, top: 48 * k }}>{logo(80, false, 380)}</View>
        <View
          style={{
            position: 'absolute',
            left: 130 * k,
            top: 170 * k,
            width: 820 * k,
            height: 830 * k,
            backgroundColor: '#FFFFFF',
            padding: 28 * k,
            paddingBottom: 110 * k,
            transform: [{ rotate: '-3deg' }],
            shadowColor: '#000',
            shadowOpacity: 0.22,
            shadowRadius: 24 * k,
            shadowOffset: { width: 0, height: 12 * k },
          }}
        >
          <View style={{ flex: 1, overflow: 'hidden', backgroundColor: '#DCE5F2' }}>{fill()}</View>
          {showEyebrow ? (
            <Text style={{ position: 'absolute', left: 28 * k, right: 28 * k, bottom: 30 * k, textAlign: 'center', fontFamily: SERIF_ITALIC, fontSize: 40 * k, color: INK, opacity: 0.8 }}>
              {headline.eyebrow?.toLocaleLowerCase('tr-TR')}
            </Text>
          ) : null}
        </View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 1050 * k, bottom: 56 * k, justifyContent: 'space-between' }}>
          {headlineBlock(brand.primary, Math.min(68, Math.round(titleSize(headline.title) * 0.76)), brand.secondary, 2)}
          {contactRow(INK, 30)}
        </View>
      </>
    );
  } else if (template === 'daire') {
    // Daire: kurumsal renk zeminde yuvarlak görsel, ortalı başlık.
    const fg = readableOn(brand.primary);
    const d = 700;
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: brand.primary }]} />
        <LinearGradient colors={[withAlpha(shade(brand.primary, 0.45), 0), withAlpha(shade(brand.primary, 0.45), 0.9)]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 44 * k, alignItems: 'center' }}>{logo(84, fg === '#FFFFFF', 420)}</View>
        <View style={{ position: 'absolute', left: (1080 - d - 40) / 2 * k, top: 150 * k, width: (d + 40) * k, height: (d + 40) * k, borderRadius: ((d + 40) / 2) * k, borderWidth: Math.max(1, 3 * k), borderColor: withAlpha(brand.secondary, 0.9) }} />
        {image({ left: ((1080 - d) / 2) * k, top: 170 * k, width: d * k, height: d * k, borderRadius: (d / 2) * k })}
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 920 * k, bottom: 56 * k, justifyContent: 'space-between', alignItems: 'center' }}>
          {centerTitle(fg, Math.min(80, Math.round(titleSize(headline.title) * 0.86)), fg === '#FFFFFF' ? 'rgba(255,255,255,0.85)' : INK)}
          {contactCenter(fg, 32)}
        </View>
      </>
    );
  } else if (template === 'manset') {
    // Manşet: gazete düzeni; acente adı başlıkta, çift çizgi, tarih ve web adresi.
    const nameSize = Math.min(84, Math.max(44, Math.round(1500 / Math.max(10, brand.agencyName.length))));
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} />
        <View style={{ position: 'absolute', left: 56 * k, right: 56 * k, top: 48 * k, gap: 14 * k }}>
          <Text numberOfLines={1} style={{ fontFamily: SERIF_BOLD, fontSize: nameSize * k, color: INK, textAlign: 'center' }}>
            {brand.agencyName}
          </Text>
          <View style={{ height: 6 * k, backgroundColor: INK }} />
          <View style={{ height: Math.max(1, 2 * k), backgroundColor: INK, marginTop: -6 * k }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontFamily: fonts.semibold, fontSize: 24 * k, letterSpacing: 4 * k, color: INK }}>{showEyebrow ? headline.eyebrow : 'SİGORTA BÜLTENİ'}</Text>
            {showSite ? <Text style={{ fontFamily: fonts.semibold, fontSize: 24 * k, letterSpacing: 2 * k, color: INK }}>{site.toUpperCase()}</Text> : null}
          </View>
          <View style={{ height: Math.max(1, 2 * k), backgroundColor: INK }} />
        </View>
        {image({ left: 56 * k, right: 56 * k, top: 290 * k, height: 620 * k })}
        <View style={{ position: 'absolute', left: 56 * k, right: 56 * k, top: 950 * k, bottom: 52 * k, justifyContent: 'space-between' }}>
          {showHeadline ? (
            <View style={{ gap: 12 * k }}>
              <Text numberOfLines={2} style={{ fontFamily: SERIF_BOLD, fontSize: Math.min(78, titleSize(headline.title) * 0.84) * k, lineHeight: Math.min(78, titleSize(headline.title) * 0.84) * 1.08 * k, color: brand.primary }}>
                {headline.title}
              </Text>
              {headline.subtitle ? <Text style={{ fontFamily: SERIF_ITALIC, fontSize: 34 * k, color: INK, opacity: 0.8 }}>{headline.subtitle}</Text> : null}
            </View>
          ) : (
            <View />
          )}
          <View style={{ gap: 16 * k }}>
            {hairline('rgba(19,35,63,0.3)')}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 * k }}>
              {showPhone ? <PhoneText phone={brand.phone} size={30} color={INK} k={k} /> : <View />}
              {logo(64, false, 320)}
            </View>
          </View>
        </View>
      </>
    );
  } else if (template === 'gece') {
    // Gece: koyu zemin, görsel üstte kararır; vurgu rengi parlayan başlık.
    const bg = '#070B14';
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]} />
        {image({ left: 0, right: 0, top: 0, height: 1020 * k })}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 1020 * k, backgroundColor: 'rgba(7,11,20,0.35)' }} />
        <LinearGradient colors={[withAlpha(bg, 0), bg]} style={{ position: 'absolute', left: 0, right: 0, top: 520 * k, height: 502 * k }} />
        <View style={{ position: 'absolute', left: 64 * k, top: 64 * k }}>{logo(96, true)}</View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, bottom: 64 * k, gap: 34 * k }}>
          <View style={{ width: 120 * k, height: 8 * k, borderRadius: 4 * k, backgroundColor: brand.secondary, shadowColor: brand.secondary, shadowOpacity: 0.9, shadowRadius: 18 * k, shadowOffset: { width: 0, height: 0 } }} />
          {showEyebrow ? <Text style={{ fontFamily: fonts.semibold, fontSize: 30 * k, letterSpacing: 6 * k, color: brand.secondary }}>{headline.eyebrow}</Text> : null}
          {showHeadline ? (
            <View style={{ gap: 14 * k }}>
              <Text numberOfLines={3} style={[tf, { fontSize: Math.min(100, titleSize(headline.title) * 1.04) * k, lineHeight: Math.min(100, titleSize(headline.title) * 1.04) * 1.06 * k, color: '#FFFFFF', textShadowColor: withAlpha(brand.secondary, 0.85), textShadowRadius: 28 * k, textShadowOffset: { width: 0, height: 0 } }]}>
                {headline.title}
              </Text>
              {headline.subtitle ? <Text style={{ fontFamily: fonts.semibold, fontSize: 40 * k, color: 'rgba(255,255,255,0.8)' }}>{headline.subtitle}</Text> : null}
            </View>
          ) : null}
          {contactRow('#FFFFFF', 34)}
        </View>
      </>
    );
  } else if (template === 'kemer') {
    // Kemer: açık zeminde kemer biçimli görsel ve ince dış çizgi.
    const w = 780;
    const left = (1080 - w) / 2;
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} />
        <View style={{ position: 'absolute', left: (left - 18) * k, top: 92 * k, width: (w + 36) * k, height: 858 * k, borderTopLeftRadius: ((w + 36) / 2) * k, borderTopRightRadius: ((w + 36) / 2) * k, borderWidth: Math.max(1, 2 * k), borderColor: brand.secondary }} />
        {image({ left: left * k, top: 110 * k, width: w * k, height: 822 * k, borderTopLeftRadius: (w / 2) * k, borderTopRightRadius: (w / 2) * k })}
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 970 * k, bottom: 52 * k, justifyContent: 'space-between', alignItems: 'center' }}>
          {centerTitle(brand.primary, Math.min(72, Math.round(titleSize(headline.title) * 0.78)), INK, true)}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', gap: 24 * k }}>
            {logo(64, false, 320) ?? <View />}
            {contact(INK, 'right', 30)}
          </View>
        </View>
      </>
    );
  } else if (template === 'filtre') {
    // Renk filtresi: görsel kurumsal renge boyanır, ortada büyük başlık.
    const deep = shade(brand.primary, 0.55);
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(brand.primary, 0.62) }]} />
        <LinearGradient colors={[withAlpha(deep, 0.1), withAlpha(deep, 0.75)]} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 64 * k, alignItems: 'center' }}>{logo(96, true, 460)}</View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 300 * k, bottom: 300 * k, alignItems: 'center', justifyContent: 'center', gap: 34 * k }}>
          {showEyebrow ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 * k }}>
              <View style={{ width: 70 * k, height: Math.max(1, 3 * k), backgroundColor: brand.secondary }} />
              <Text style={{ fontFamily: fonts.semibold, fontSize: 30 * k, letterSpacing: 6 * k, color: '#FFFFFF' }}>{headline.eyebrow}</Text>
              <View style={{ width: 70 * k, height: Math.max(1, 3 * k), backgroundColor: brand.secondary }} />
            </View>
          ) : null}
          {centerTitle('#FFFFFF', Math.min(112, Math.round(titleSize(headline.title) * 1.15)), 'rgba(255,255,255,0.88)')}
        </View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, bottom: 64 * k, alignItems: 'center' }}>{contactCenter('#FFFFFF', 34)}</View>
      </>
    );
  } else if (template === 'tebrik') {
    // Tebrik kartı: kararmış görsel, içte ince çerçeve; ortada başlık, altında serif tebrik.
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,14,28,0.52)' }]} />
        <View style={{ position: 'absolute', left: 44 * k, right: 44 * k, top: 44 * k, bottom: 44 * k, borderWidth: Math.max(1, 3 * k), borderColor: 'rgba(255,255,255,0.6)' }} />
        <View style={{ position: 'absolute', left: 58 * k, right: 58 * k, top: 58 * k, bottom: 58 * k, borderWidth: Math.max(1, 1 * k), borderColor: withAlpha(brand.secondary, 0.8) }} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 110 * k, alignItems: 'center' }}>{logo(96, true, 440)}</View>
        <View style={{ position: 'absolute', left: 110 * k, right: 110 * k, top: 320 * k, bottom: 320 * k, alignItems: 'center', justifyContent: 'center', gap: 30 * k }}>
          {showEyebrow ? <Text style={{ fontFamily: fonts.semibold, fontSize: 28 * k, letterSpacing: 8 * k, color: brand.secondary }}>{headline.eyebrow}</Text> : null}
          {showHeadline ? (
            <>
              <Text numberOfLines={3} style={[tf, { textAlign: 'center', fontSize: Math.min(96, titleSize(headline.title)) * k, lineHeight: Math.min(96, titleSize(headline.title)) * 1.08 * k, color: '#FFFFFF' }]}>
                {headline.title}
              </Text>
              {headline.subtitle ? <Text style={{ fontFamily: SERIF_ITALIC, fontSize: 48 * k, color: '#FFFFFF', opacity: 0.92, textAlign: 'center' }}>{headline.subtitle}</Text> : null}
            </>
          ) : null}
        </View>
        <View style={{ position: 'absolute', left: 110 * k, right: 110 * k, bottom: 110 * k, alignItems: 'center' }}>{contactCenter('#FFFFFF', 32)}</View>
      </>
    );
  } else if (template === 'vurgu') {
    // Vurgulu başlık: her başlık satırı kurumsal renkte etiket zeminde.
    const fg = readableOn(brand.primary);
    const size = Math.min(80, Math.round(titleSize(headline.title) * 0.9));
    body = (
      <>
        {image({ left: 0, right: 0, top: 0, bottom: 0 })}
        <LinearGradient colors={['rgba(5,10,20,0.45)', 'rgba(5,10,20,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 280 * k }} />
        <LinearGradient colors={['rgba(5,10,20,0)', 'rgba(5,10,20,0.55)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 520 * k }} />
        <View style={{ position: 'absolute', left: 64 * k, top: 64 * k }}>{logo(96, true)}</View>
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, bottom: 64 * k, gap: 12 * k }}>
          {showEyebrow ? (
            <View style={{ alignSelf: 'flex-start', backgroundColor: brand.secondary, paddingHorizontal: 18 * k, paddingVertical: 8 * k, marginBottom: 8 * k }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 26 * k, letterSpacing: 4 * k, color: readableOn(brand.secondary) }}>{headline.eyebrow}</Text>
            </View>
          ) : null}
          {showHeadline
            ? lineChunks(headline.title, size > 70 ? 14 : 18).slice(0, 4).map((line, i) => (
                <View key={i} style={{ alignSelf: 'flex-start', backgroundColor: brand.primary, paddingHorizontal: 22 * k, paddingVertical: 6 * k }}>
                  <Text style={[tf, { fontSize: size * k, lineHeight: size * 1.12 * k, color: fg }]}>{line}</Text>
                </View>
              ))
            : null}
          {showHeadline && headline.subtitle ? (
            <View style={{ alignSelf: 'flex-start', backgroundColor: '#FFFFFF', paddingHorizontal: 22 * k, paddingVertical: 10 * k, marginTop: 4 * k }}>
              <Text style={{ fontFamily: fonts.semibold, fontSize: 34 * k, color: INK }}>{headline.subtitle}</Text>
            </View>
          ) : null}
          {showPhone || showSite ? <View style={{ marginTop: 26 * k }}>{contactRow('#FFFFFF', 32)}</View> : null}
        </View>
      </>
    );
  } else if (template === 'prestij') {
    // Prestij: koyu zemin, vurgu renginde ince çift çerçeve, serif başlık.
    const bg = shade(brand.primary, 0.78);
    const gold = brand.secondary;
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]} />
        <View style={{ position: 'absolute', left: 32 * k, right: 32 * k, top: 32 * k, bottom: 32 * k, borderWidth: Math.max(1, 2 * k), borderColor: withAlpha(gold, 0.9) }} />
        <View style={{ position: 'absolute', left: 46 * k, right: 46 * k, top: 46 * k, bottom: 46 * k, borderWidth: Math.max(1, 1 * k), borderColor: withAlpha(gold, 0.55) }} />
        {image({ left: 92 * k, right: 92 * k, top: 92 * k, height: 740 * k })}
        <View style={{ position: 'absolute', left: 92 * k, right: 92 * k, top: 92 * k, height: 740 * k, borderWidth: Math.max(1, 2 * k), borderColor: withAlpha(gold, 0.9) }} />
        <View style={{ position: 'absolute', left: 100 * k, right: 100 * k, top: 870 * k, bottom: 80 * k, alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', gap: 18 * k }}>
            {showEyebrow ? <Text style={{ fontFamily: fonts.semibold, fontSize: 24 * k, letterSpacing: 8 * k, color: gold }}>{headline.eyebrow}</Text> : null}
            {showHeadline ? (
              <Text numberOfLines={2} style={{ fontFamily: SERIF_BOLD, textAlign: 'center', fontSize: Math.min(70, titleSize(headline.title) * 0.76) * k, lineHeight: Math.min(70, titleSize(headline.title) * 0.76) * 1.12 * k, color: '#F5EFE3' }}>
                {headline.title}
              </Text>
            ) : null}
            {showHeadline && headline.subtitle ? <Text style={{ fontFamily: SERIF_ITALIC, fontSize: 32 * k, color: withAlpha(gold, 0.95) }}>{headline.subtitle}</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', gap: 20 * k }}>
            {logo(60, true, 300) ?? <View />}
            {contact('#F5EFE3', 'right', 28)}
          </View>
        </View>
      </>
    );
  } else if (template === 'serit') {
    // Yan şerit: solda dikey kurumsal renk şerit, içinde dikey yazı; başlık sağ altta.
    const band = 150;
    const fg = readableOn(brand.primary);
    const vertical = (showEyebrow ? headline.eyebrow! : brand.agencyName).toLocaleUpperCase('tr-TR');
    body = (
      <>
        {image({ left: band * k, right: 0, top: 0, bottom: 0 })}
        <LinearGradient colors={['rgba(5,10,20,0)', 'rgba(5,10,20,0.72)']} style={{ position: 'absolute', left: band * k, right: 0, bottom: 0, height: 700 * k }} />
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: band * k, backgroundColor: brand.primary }} />
        <View style={{ position: 'absolute', left: (band - 8) * k, top: 0, bottom: 0, width: 8 * k, backgroundColor: brand.secondary }} />
        <View style={{ position: 'absolute', left: ((band - H) / 2) * k, top: ((H - band) / 2) * k, width: H * k, height: band * k, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-90deg' }] }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: 40 * k, letterSpacing: 10 * k, color: fg }}>
            {vertical}
          </Text>
        </View>
        <View style={{ position: 'absolute', right: 56 * k, top: 56 * k }}>{logo(88, true, 400)}</View>
        <View style={{ position: 'absolute', left: (band + 56) * k, right: 64 * k, bottom: 64 * k, gap: 30 * k }}>
          {headlineBlock('#FFFFFF', Math.min(86, Math.round(titleSize(headline.title) * 0.92)), 'rgba(255,255,255,0.85)')}
          {contactRow('#FFFFFF', 32)}
        </View>
      </>
    );
  } else if (template === 'biliyor') {
    // Biliyor muydunuz?: üstte görsel, kurumsal renge geçiş; büyük etiket ve kısa bilgi notu.
    const fg = readableOn(brand.primary);
    const note = headline.card?.answer || headline.subtitle || headline.title;
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: brand.primary }]} />
        {image({ left: 0, right: 0, top: 0, height: 600 * k })}
        <LinearGradient colors={[withAlpha(brand.primary, 0), brand.primary]} style={{ position: 'absolute', left: 0, right: 0, top: 300 * k, height: 302 * k }} />
        <View style={{ position: 'absolute', left: 64 * k, top: 60 * k }}>{logo(92, true)}</View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 500 * k, bottom: 60 * k, justifyContent: 'space-between' }}>
          <View style={{ gap: 30 * k }}>
            <View style={{ alignSelf: 'flex-start', backgroundColor: brand.secondary, borderRadius: 999, paddingHorizontal: 30 * k, paddingVertical: 14 * k }}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 32 * k, letterSpacing: 3 * k, color: readableOn(brand.secondary) }}>BİLİYOR MUYDUNUZ?</Text>
            </View>
            <Text style={{ fontFamily: SERIF_BOLD, fontSize: 150 * k, lineHeight: 110 * k, color: withAlpha(brand.secondary, 0.9), marginBottom: -30 * k }}>“</Text>
            <Text numberOfLines={6} style={{ fontFamily: fonts.semibold, fontSize: 46 * k, lineHeight: 62 * k, color: fg }}>
              {note}
            </Text>
            {note !== headline.title ? (
              <Text numberOfLines={1} style={{ fontFamily: fonts.medium, fontSize: 30 * k, color: fg, opacity: 0.7 }}>
                {headline.title}
              </Text>
            ) : null}
          </View>
          {contactRow(fg, 32)}
        </View>
      </>
    );
  } else if (template === 'sozlukkart') {
    // Sözlük kartı: sözlük maddesi düzeni; terim, tür ve tanım, altta görsel şerit.
    const term = termOf(headline.card?.question || headline.title);
    const definition = headline.card?.answer || headline.subtitle;
    const termSize = term.length <= 12 ? 108 : term.length <= 20 ? 86 : 68;
    body = (
      <>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: PAPER }]} />
        <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, top: 56 * k, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {logo(76, false, 360) ?? <View />}
          <Text numberOfLines={1} style={{ fontFamily: fonts.semibold, fontSize: 24 * k, letterSpacing: 5 * k, color: brand.secondary, flexShrink: 1, marginLeft: 24 * k }}>
            {(headline.subtitle || 'Sigorta Sözlüğü').toLocaleUpperCase('tr-TR')}
          </Text>
        </View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, top: 230 * k, gap: 18 * k }}>
          <Text numberOfLines={2} style={{ fontFamily: SERIF_BOLD, fontSize: termSize * k, lineHeight: termSize * 1.08 * k, color: brand.primary }}>
            {term}
          </Text>
          <View style={{ width: 120 * k, height: 8 * k, borderRadius: 4 * k, backgroundColor: brand.secondary, marginVertical: 10 * k }} />
          {definition ? (
            <Text numberOfLines={6} style={{ fontFamily: fonts.medium, fontSize: 40 * k, lineHeight: 56 * k, color: INK }}>
              {definition}
            </Text>
          ) : null}
        </View>
        {image({ left: 64 * k, right: 64 * k, top: 800 * k, height: 420 * k, borderRadius: 24 * k })}
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, bottom: 40 * k }}>{contactRow(INK, 28)}</View>
      </>
    );
  } else {
    // Gradyan (varsayılan): tam ekran görsel; kurumsal rengin koyusuna doğru derin geçiş; iri başlık;
    // içte ince bir çerçeve çizgisi ve altta telefon solda, web adresi sağda.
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
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 28 * k, right: 28 * k, top: 28 * k, bottom: 28 * k, borderRadius: 26 * k, borderWidth: Math.max(1, 2 * k), borderColor: 'rgba(255,255,255,0.22)' }}
        />
        <View style={{ position: 'absolute', left: 64 * k, top: 64 * k }}>{logo(104, true)}</View>
        <View style={{ position: 'absolute', left: 72 * k, right: 72 * k, bottom: 72 * k, gap: 34 * k }}>
          {eyebrow('rgba(255,255,255,0.9)', brand.secondary)}
          {headlineBlock('#FFFFFF', big, 'rgba(255,255,255,0.82)')}
          {showPhone || showSite ? (
            <View style={{ gap: 26 * k }}>
              {hairline('rgba(255,255,255,0.28)')}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 24 * k }}>
                {showPhone ? <PhoneText phone={brand.phone} size={38} color="#FFFFFF" k={k} /> : <View />}
                {showSite ? <Text style={{ fontFamily: fonts.medium, fontSize: 28 * k, color: 'rgba(255,255,255,0.85)', letterSpacing: 1.2 }}>{site.toUpperCase()}</Text> : null}
              </View>
            </View>
          ) : null}
        </View>
      </>
    );
  }

  return <View style={{ width, height, overflow: 'hidden', backgroundColor: '#DCE5F2' }}>{body}</View>;
}
