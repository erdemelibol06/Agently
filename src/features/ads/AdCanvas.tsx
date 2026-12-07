import React, { useEffect, useRef } from 'react';
import { Text, View, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { CardGlyph } from '@/features/templates/glyphs';
import type { Brand } from '@/features/templates/PostCanvas';
import { fitSize, fitTitle, layoutInfo, type AdDesign } from '@/lib/ads/ads';
import { mediaUri } from '@/lib/media';
import { displayWebsite, formatPhone, shade, withAlpha } from '@/lib/templates/templates';
import { fonts } from '@/theme';

/**
 * Reklam görseli (1080×1350, `k` ile ölçeklenir). Yapay zekânın çizdiği yazısız görseller üzerine uygulamanın
 * bastığı logo, başlık, ürünler, öne çıkanlar ve çağrı. Beş şablon: Vitrin, Manşet, Liste, Premium koyu, Sade.
 * Tasarım sabit renk kullanır (tema değil): çıktı acentenin kurumsal rengiyle basılır.
 */

const W = 1080;
const H_POST = 1350;
const H_STORY = 1920;
/** Hikâyede Instagram'ın üst (profil) ve alt (yanıt) alanlarına yazı gelmesin diye bırakılan boşluk. */
const STORY_TOP = 200;
const STORY_BOTTOM = 200;

export type AdFormat = 'post' | 'story';
const INK = '#13233F';
const GOLD = '#E0B457';
/** Rengi beyaza doğru açar (0–1). */
const lighten = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v + (255 - v) * a).toString(16).padStart(2, '0');
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
};
const isHex = (c: string | null | undefined): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c.trim());

/** Şablonun gerçekten çizdiği görsel sayısı (dışa aktarmada hepsi yüklenince yakalanır). */
export function adImageCount(design: AdDesign, brand: Brand): number {
  const cards = layoutInfo(design.layout).cardImages ? design.cards.filter((c) => c.image).length : 0;
  return (design.backgroundImage ? 1 : 0) + cards + (brand.logoUri ? 1 : 0);
}

interface Ctx {
  k: number;
  design: AdDesign;
  brand: Brand;
  primary: string;
  dark: string;
  deep: string;
  accent: string;
  tick: () => void;
  t: (size: number, extra?: TextStyle) => TextStyle;
  contact: string[];
  headline: string;
  width: number;
  /** Toplam yükseklik (1080 ölçeğinde), üst/alt güvenli boşluk ve hikâyede içeriğe eklenen yükseklik. */
  H: number;
  top: number;
  bottom: number;
  grow: number;
}

export function AdCanvas({ width, design, brand, format = 'post', onImagesLoaded }: { width: number; design: AdDesign; brand: Brand; format?: AdFormat; onImagesLoaded?: () => void }) {
  const story = format === 'story';
  const H = story ? H_STORY : H_POST;
  const k = width / W;
  const primary = isHex(brand.primary) ? brand.primary : '#1E40AF';
  const accent = isHex(brand.secondary) && brand.secondary.toLowerCase() !== primary.toLowerCase() ? brand.secondary : GOLD;

  const total = adImageCount(design, brand);
  const loaded = useRef(0);
  useEffect(() => {
    loaded.current = 0;
    if (total === 0) onImagesLoaded?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, design.backgroundImage, design.layout, brand.logoUri]);
  const tick = () => {
    loaded.current += 1;
    if (loaded.current === total) onImagesLoaded?.();
  };

  const c: Ctx = {
    k,
    design,
    brand,
    primary,
    dark: shade(primary, 0.2),
    deep: shade(primary, 0.42),
    accent,
    tick,
    t: (size, extra = {}) => ({ fontFamily: fonts.bold, fontSize: size * k, color: INK, ...extra }),
    contact: design.showContact ? [brand.phone ? formatPhone(brand.phone) : '', brand.website ? displayWebsite(brand.website) : ''].filter(Boolean) : [],
    headline: design.headline.trim().toLocaleUpperCase('tr'),
    width,
    H,
    top: story ? STORY_TOP : 0,
    bottom: story ? STORY_BOTTOM : 0,
    grow: story ? H_STORY - H_POST - STORY_TOP - STORY_BOTTOM : 0,
  };

  const body =
    design.layout === 'manset' ? <Manset c={c} /> : design.layout === 'liste' ? <Liste c={c} /> : design.layout === 'koyu' ? <Koyu c={c} /> : design.layout === 'sade' ? <Sade c={c} /> : <Vitrin c={c} />;
  return <View style={{ width, height: H * k, backgroundColor: '#FFFFFF', overflow: 'hidden' }}>{body}</View>;
}

/* ---------- Ortak parçalar ---------- */

const fill = { position: 'absolute' as const, left: 0, top: 0, right: 0, bottom: 0 };

function Photo({ c, file, style, fallback }: { c: Ctx; file: string | null; style?: object; fallback?: React.ReactNode }) {
  if (!file) return <>{fallback ?? null}</>;
  return <Image source={{ uri: mediaUri(file) }} style={[fill, style]} contentFit="cover" onLoad={c.tick} onError={c.tick} />;
}

function Logo({ c, color, maxW = 560, h = 120, plate }: { c: Ctx; color: string; maxW?: number; h?: number; plate?: boolean }) {
  const { brand, k } = c;
  let node: React.ReactNode = null;
  if (brand.logoUri) {
    const aspect = brand.logoAspect && brand.logoAspect > 0 ? brand.logoAspect : 3;
    let hh = h;
    let w = hh * aspect;
    if (w > maxW) {
      w = maxW;
      hh = maxW / aspect;
    }
    node = <Image source={{ uri: brand.logoUri }} style={{ width: w * k, height: hh * k }} contentFit="contain" onLoad={c.tick} onError={c.tick} />;
  } else if (brand.agencyName.trim()) {
    node = (
      <Text numberOfLines={1} style={{ fontFamily: fonts.bold, fontSize: fitSize(brand.agencyName, maxW, h * 0.58, 0.58) * k, color: plate ? c.deep : color, letterSpacing: -1 * k, maxWidth: maxW * k }}>
        {brand.agencyName}
      </Text>
    );
  }
  if (!node || !plate) return <>{node}</>;
  return <View style={{ backgroundColor: '#FFFFFF', borderRadius: 26 * k, paddingVertical: 16 * k, paddingHorizontal: 24 * k, alignSelf: 'flex-start' }}>{node}</View>;
}

function Overline({ c, color, center = true, line = true }: { c: Ctx; color: string; center?: boolean; line?: boolean }) {
  const { k, design } = c;
  if (!design.overline.trim()) return null;
  const bar = <View style={{ width: (center ? 90 : 60) * k, height: 2.5 * k, backgroundColor: withAlpha(color, 0.75) }} />;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20 * k, alignSelf: center ? 'center' : 'flex-start' }}>
      {line ? bar : null}
      <Text numberOfLines={1} style={c.t(28, { fontFamily: fonts.semibold, letterSpacing: 8 * k, color })}>
        {design.overline.trim().toLocaleUpperCase('tr')}
      </Text>
      {line && center ? bar : null}
    </View>
  );
}

function Swoosh({ c, color, w = 300 }: { c: Ctx; color: string; w?: number }) {
  return (
    <Svg width={w * c.k} height={22 * c.k} viewBox="0 0 300 22">
      <Path d="M4 16 C 90 4, 210 2, 296 8" stroke={color} strokeWidth={5} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

function Features({ c, iconColor, textColor, divider }: { c: Ctx; iconColor: string; textColor: string; divider: string }) {
  const { k, design } = c;
  if (!design.features.length) return null;
  const many = design.features.length > 3;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 * k }}>
      {design.features.map((f, i) => (
        <View key={i} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
          {i > 0 ? <View style={{ width: 2 * k, height: 70 * k, backgroundColor: divider, marginRight: 14 * k }} /> : null}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 * k, justifyContent: 'center' }}>
            <CardGlyph icon={f.icon} size={(many ? 54 : 62) * k} color={iconColor} />
            <Text numberOfLines={2} style={c.t(many ? 24 : 27, { fontFamily: fonts.semibold, color: textColor, flexShrink: 1, lineHeight: (many ? 29 : 33) * k })}>
              {f.label.trim()}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Cta({ c, colors, textColor, minWidth = 720 }: { c: Ctx; colors: [string, string]; textColor: string; minWidth?: number }) {
  const { k, design } = c;
  if (!design.ctaTitle.trim() && !design.ctaText.trim()) return null;
  return (
    <LinearGradient
      colors={colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 34 * k, paddingVertical: 22 * k, paddingHorizontal: 54 * k, alignItems: 'center', minWidth: minWidth * k, maxWidth: 960 * k, borderWidth: 2 * k, borderColor: 'rgba(255,255,255,0.4)' }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 * k }}>
        <CardGlyph icon="calendar" size={52 * k} color={textColor} />
        <Text numberOfLines={1} style={c.t(fitSize(design.ctaTitle, 700, 46, 0.6), { color: textColor, flexShrink: 1 })}>
          {design.ctaTitle.trim()}
        </Text>
      </View>
      {design.ctaText.trim() ? (
        <Text numberOfLines={2} style={c.t(27, { fontFamily: fonts.medium, color: withAlpha(textColor === '#FFFFFF' ? '#FFFFFF' : textColor, 0.9), textAlign: 'center', marginTop: 4 * k })}>
          {design.ctaText.trim()}
        </Text>
      ) : null}
    </LinearGradient>
  );
}

function Contact({ c, color, style }: { c: Ctx; color: string; style?: TextStyle }) {
  if (!c.contact.length) return null;
  return (
    <Text numberOfLines={1} style={c.t(25, { fontFamily: fonts.semibold, color, textAlign: 'center', letterSpacing: 0.5 * c.k, ...style })}>
      {c.contact.join('   ·   ')}
    </Text>
  );
}

/* ---------- 1. Vitrin ---------- */

function Vitrin({ c }: { c: Ctx }) {
  const { k, design, deep, dark, primary } = c;
  const n = Math.max(1, design.cards.length);
  const cardInner = (W - 88 - 22 * (n - 1)) / n - 50;
  const titleBase = n === 1 ? 58 : n === 2 ? 50 : 42;
  const textSize = n === 1 ? 30 : n === 2 ? 28 : 25;
  return (
    <>
      <Photo c={c} file={design.backgroundImage} fallback={<LinearGradient colors={['#EEF3FA', '#FFFFFF']} style={fill} />} />
      <LinearGradient colors={['rgba(255,255,255,0.94)', 'rgba(255,255,255,0.72)', 'rgba(255,255,255,0)']} locations={[0, 0.55, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: (470 + c.top) * k }} />
      <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.96)', '#FFFFFF']} locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: (470 + c.bottom) * k }} />

      <View style={{ alignItems: 'center', paddingTop: (44 + c.top) * k, paddingHorizontal: 60 * k }}>
        <Logo c={c} color={dark} />
        <View style={{ marginTop: 26 * k }}>
          <Overline c={c} color={deep} />
        </View>
        <Text numberOfLines={1} style={c.t(fitSize(c.headline, 940, 92, 0.7), { color: deep, fontStyle: 'italic', letterSpacing: -1 * k, marginTop: 6 * k, textAlign: 'center', maxWidth: 980 * k })}>
          {c.headline}
        </Text>
        <Swoosh c={c} color={primary} />
      </View>

      <View style={{ flexDirection: 'row', gap: 22 * k, paddingHorizontal: 44 * k, marginTop: 30 * k, height: (600 + c.grow) * k }}>
        {design.cards.map((card, i) => {
          const { size, lines } = fitTitle(card.title.toLocaleUpperCase('tr'), cardInner, titleBase);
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
              <LinearGradient colors={[withAlpha(dark, 0.94), withAlpha(deep, 0.98)]} style={fill} />
              <View style={{ alignItems: 'center', paddingTop: 34 * k, paddingHorizontal: 22 * k, gap: 12 * k }}>
                <CardGlyph icon={card.icon} size={74 * k} color="#FFFFFF" />
                <Text numberOfLines={lines} style={c.t(size, { color: '#FFFFFF', textAlign: 'center', lineHeight: size * 1.08 * k })}>
                  {card.title.trim().toLocaleUpperCase('tr')}
                </Text>
                {card.text.trim() ? (
                  <Text numberOfLines={n === 3 ? 4 : 3} style={c.t(textSize, { fontFamily: fonts.medium, color: 'rgba(255,255,255,0.9)', textAlign: 'center', lineHeight: textSize * 1.3 * k })}>
                    {card.text.trim()}
                  </Text>
                ) : null}
              </View>
              {card.image ? (
                <View style={{ flex: 1, marginTop: 18 * k }}>
                  <Photo c={c} file={card.image} />
                  <LinearGradient colors={[withAlpha(deep, 0.98), withAlpha(deep, 0)]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 90 * k }} />
                </View>
              ) : (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 36 * k, opacity: 0.16 }}>
                  <CardGlyph icon={card.icon} size={(n === 1 ? 260 : 190) * k} color="#FFFFFF" />
                </View>
              )}
            </View>
          );
        })}
      </View>

      <View style={{ marginTop: 34 * k }}>
        <Features c={c} iconColor={dark} textColor={INK} divider="rgba(19,35,63,0.15)" />
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: ((c.contact.length ? 62 : 46) + c.bottom) * k, alignItems: 'center' }}>
        <Cta c={c} colors={[dark, deep]} textColor="#FFFFFF" />
      </View>
      <Contact c={c} color={withAlpha(INK, 0.75)} style={{ position: 'absolute', bottom: (18 + c.bottom) * k, left: 0, right: 0 }} />
    </>
  );
}

/* ---------- 2. Manşet ---------- */

function Manset({ c }: { c: Ctx }) {
  const { k, design, deep, dark, accent } = c;
  const head = fitTitle(c.headline, 960, 112);
  return (
    <>
      <Photo c={c} file={design.backgroundImage} fallback={<LinearGradient colors={[dark, deep]} style={fill} />} />
      <LinearGradient colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 300 * k }} />
      <LinearGradient
        colors={[withAlpha(deep, 0), withAlpha(deep, 0.82), withAlpha(shade(deep, 0.3), 0.97)]}
        locations={[0, 0.4, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: (880 + c.grow + c.bottom) * k }}
      />

      <View style={{ position: 'absolute', top: (56 + c.top) * k, left: 60 * k }}>
        <Logo c={c} color="#FFFFFF" h={96} maxW={460} plate />
      </View>

      <View style={{ position: 'absolute', left: 60 * k, right: 60 * k, bottom: ((c.contact.length ? 70 : 54) + c.bottom) * k, gap: 22 * k }}>
        <Overline c={c} color={accent} center={false} />
        <Text numberOfLines={head.lines} style={c.t(head.size, { color: '#FFFFFF', letterSpacing: -1.5 * k, lineHeight: head.size * 1.02 * k })}>
          {c.headline}
        </Text>
        <View style={{ width: 120 * k, height: 7 * k, borderRadius: 4 * k, backgroundColor: accent }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 * k, marginTop: 6 * k }}>
          {design.cards.map((card, i) => (
            <View
              key={i}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k, paddingVertical: 14 * k, paddingHorizontal: 24 * k, borderRadius: 40 * k, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 2 * k, borderColor: 'rgba(255,255,255,0.35)' }}
            >
              <CardGlyph icon={card.icon} size={40 * k} color="#FFFFFF" />
              <Text numberOfLines={1} style={c.t(30, { color: '#FFFFFF' })}>
                {card.title.trim()}
              </Text>
            </View>
          ))}
        </View>
        {design.features.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 30 * k, rowGap: 8 * k }}>
            {design.features.map((f, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                <CardGlyph icon="check" size={30 * k} color={accent} />
                <Text style={c.t(25, { fontFamily: fonts.medium, color: 'rgba(255,255,255,0.88)' })}>{f.label.trim()}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {design.ctaTitle.trim() ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22 * k, marginTop: 10 * k }}>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 40 * k, paddingVertical: 20 * k, paddingHorizontal: 36 * k, flexDirection: 'row', alignItems: 'center', gap: 14 * k }}>
              <CardGlyph icon="calendar" size={44 * k} color={deep} />
              <Text numberOfLines={1} style={c.t(fitSize(design.ctaTitle, 520, 40, 0.6), { color: deep })}>
                {design.ctaTitle.trim()}
              </Text>
            </View>
            {design.ctaText.trim() ? (
              <Text numberOfLines={3} style={c.t(24, { flex: 1, fontFamily: fonts.medium, color: 'rgba(255,255,255,0.85)', lineHeight: 31 * k })}>
                {design.ctaText.trim()}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      <Contact c={c} color="rgba(255,255,255,0.75)" style={{ position: 'absolute', bottom: (22 + c.bottom) * k, left: 60 * k, right: 60 * k, textAlign: 'left' }} />
    </>
  );
}

/* ---------- 3. Liste ---------- */

function Liste({ c }: { c: Ctx }) {
  const { k, design, deep, dark, primary } = c;
  const head = fitTitle(c.headline, 960, 80);
  const n = Math.max(1, design.cards.length);
  const rowH = n === 1 ? 190 : n === 2 ? 150 : 128;
  return (
    <>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: (600 + c.top + c.grow) * k }}>
        <Photo c={c} file={design.backgroundImage} fallback={<LinearGradient colors={[primary, deep]} style={fill} />} />
        <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 240 * k }} />
      </View>
      <View style={{ position: 'absolute', top: (50 + c.top) * k, left: 56 * k }}>
        <Logo c={c} color="#FFFFFF" h={90} maxW={440} plate />
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, top: (540 + c.top + c.grow) * k, bottom: 0, backgroundColor: '#FFFFFF', borderTopLeftRadius: 64 * k, borderTopRightRadius: 64 * k, paddingHorizontal: 60 * k, paddingTop: 44 * k }}>
        <Overline c={c} color={primary} center={false} />
        <Text numberOfLines={head.lines} style={c.t(head.size, { color: deep, letterSpacing: -1 * k, marginTop: 10 * k, lineHeight: head.size * 1.05 * k })}>
          {c.headline}
        </Text>
        <View style={{ marginTop: 22 * k }}>
          {design.cards.map((card, i) => (
            <View key={i} style={{ height: rowH * k, flexDirection: 'row', alignItems: 'center', gap: 26 * k, borderTopWidth: i ? 2 * k : 0, borderColor: '#E8ECF3' }}>
              <View style={{ width: 96 * k, height: 96 * k, borderRadius: 48 * k, overflow: 'hidden', backgroundColor: dark, alignItems: 'center', justifyContent: 'center' }}>
                {card.image ? <Photo c={c} file={card.image} /> : <CardGlyph icon={card.icon} size={50 * k} color="#FFFFFF" />}
              </View>
              <View style={{ flex: 1, gap: 4 * k }}>
                <Text numberOfLines={1} style={c.t(fitSize(card.title, 760, 38, 0.62), { color: INK })}>
                  {card.title.trim()}
                </Text>
                {card.text.trim() ? (
                  <Text numberOfLines={2} style={c.t(25, { fontFamily: fonts.medium, color: withAlpha(INK, 0.7), lineHeight: 32 * k })}>
                    {card.text.trim()}
                  </Text>
                ) : null}
              </View>
              {card.image ? <CardGlyph icon={card.icon} size={44 * k} color={primary} /> : null}
            </View>
          ))}
        </View>
      </View>

      <LinearGradient
        colors={[dark, deep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: (140 + c.bottom) * k, paddingHorizontal: 60 * k, paddingTop: 24 * k, paddingBottom: (24 + c.bottom) * k, flexDirection: 'row', alignItems: 'center', gap: 24 * k }}
      >
        <CardGlyph icon="calendar" size={60 * k} color="#FFFFFF" />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={c.t(fitSize(design.ctaTitle, 780, 42, 0.6), { color: '#FFFFFF' })}>
            {design.ctaTitle.trim()}
          </Text>
          {design.ctaText.trim() ? (
            <Text numberOfLines={1} style={c.t(24, { fontFamily: fonts.medium, color: 'rgba(255,255,255,0.88)' })}>
              {design.ctaText.trim()}
            </Text>
          ) : null}
          {c.contact.length ? (
            <Text numberOfLines={1} style={c.t(23, { fontFamily: fonts.semibold, color: 'rgba(255,255,255,0.75)', marginTop: 4 * k })}>
              {c.contact.join('   ·   ')}
            </Text>
          ) : null}
        </View>
      </LinearGradient>
    </>
  );
}

/* ---------- 4. Premium koyu ---------- */

function Koyu({ c }: { c: Ctx }) {
  const { k, design, deep, accent } = c;
  const n = Math.max(1, design.cards.length);
  const night = shade(deep, 0.45);
  const circle = n === 1 ? 300 : n === 2 ? 250 : 210;
  const colInner = (W - 100 - 24 * (n - 1)) / n - 36;
  return (
    <>
      <LinearGradient colors={[deep, night]} style={fill} />
      {design.backgroundImage ? (
        <View style={[fill, { opacity: 0.3 }]}>
          <Photo c={c} file={design.backgroundImage} />
        </View>
      ) : null}
      <LinearGradient colors={[withAlpha(night, 0.2), withAlpha(night, 0.75), night]} locations={[0, 0.55, 1]} style={fill} />

      <View style={{ alignItems: 'center', paddingTop: (48 + c.top) * k, paddingHorizontal: 60 * k }}>
        <Logo c={c} color="#FFFFFF" h={104} maxW={500} plate={!!c.brand.logoUri} />
        <View style={{ marginTop: 28 * k }}>
          <Overline c={c} color={accent} />
        </View>
        <Text numberOfLines={1} style={c.t(fitSize(c.headline, 940, 90, 0.7), { color: '#FFFFFF', letterSpacing: -1 * k, marginTop: 8 * k, textAlign: 'center' })}>
          {c.headline}
        </Text>
        <Swoosh c={c} color={accent} w={260} />
      </View>

      <View style={{ flexDirection: 'row', gap: 24 * k, paddingHorizontal: 50 * k, marginTop: 30 * k }}>
        {design.cards.map((card, i) => {
          const { size, lines } = fitTitle(card.title.toLocaleUpperCase('tr'), colInner, n === 3 ? 36 : 42);
          return (
            <View key={i} style={{ flex: 1, alignItems: 'center', paddingVertical: 30 * k, paddingHorizontal: 18 * k, borderRadius: 40 * k, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 2 * k, borderColor: withAlpha(accent, 0.55), gap: 16 * k, minHeight: (600 + c.grow) * k }}>
              <View style={{ width: circle * k, height: circle * k, borderRadius: (circle / 2) * k, overflow: 'hidden', borderWidth: 5 * k, borderColor: accent, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(accent, 0.12) }}>
                {card.image ? <Photo c={c} file={card.image} /> : <CardGlyph icon={card.icon} size={circle * 0.45 * k} color={accent} />}
              </View>
              <Text numberOfLines={lines} style={c.t(size, { color: '#FFFFFF', textAlign: 'center', lineHeight: size * 1.1 * k })}>
                {card.title.trim().toLocaleUpperCase('tr')}
              </Text>
              {card.text.trim() ? (
                <Text numberOfLines={4} style={c.t(n === 3 ? 24 : 27, { fontFamily: fonts.medium, color: 'rgba(255,255,255,0.78)', textAlign: 'center', lineHeight: (n === 3 ? 31 : 35) * k })}>
                  {card.text.trim()}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={{ marginTop: 34 * k }}>
        <Features c={c} iconColor={accent} textColor="#FFFFFF" divider="rgba(255,255,255,0.18)" />
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: ((c.contact.length ? 62 : 46) + c.bottom) * k, alignItems: 'center' }}>
        <Cta c={c} colors={[lighten(accent, 0.18), shade(accent, 0.1)]} textColor={night} />
      </View>
      <Contact c={c} color="rgba(255,255,255,0.7)" style={{ position: 'absolute', bottom: (18 + c.bottom) * k, left: 0, right: 0 }} />
    </>
  );
}

/* ---------- 5. Sade ---------- */

function Sade({ c }: { c: Ctx }) {
  const { k, design, deep, dark, primary } = c;
  const head = fitTitle(c.headline, 950, 100);
  const n = Math.max(1, design.cards.length);
  const tileInner = (W - 128 - 20 * (n - 1)) / n - 56;
  return (
    <>
      <View style={[fill, { backgroundColor: '#F6F4EF' }]} />
      <View style={{ paddingHorizontal: 64 * k, paddingTop: (54 + c.top) * k }}>
        <Logo c={c} color={dark} h={92} maxW={460} />
        <View style={{ marginTop: 40 * k }}>
          <Overline c={c} color={primary} center={false} />
        </View>
        <Text numberOfLines={head.lines} style={c.t(head.size, { color: deep, letterSpacing: -2 * k, marginTop: 12 * k, lineHeight: head.size * 1.02 * k })}>
          {c.headline}
        </Text>
      </View>

      <View style={{ marginHorizontal: 64 * k, marginTop: 30 * k, height: (330 + c.grow) * k, borderRadius: 44 * k, overflow: 'hidden' }}>
        <Photo
          c={c}
          file={design.backgroundImage}
          fallback={
            <LinearGradient colors={[withAlpha(primary, 0.18), withAlpha(primary, 0.05)]} style={[fill, { alignItems: 'center', justifyContent: 'center' }]}>
              <CardGlyph icon={design.cards[0]?.icon ?? 'shield'} size={170 * k} color={withAlpha(primary, 0.45)} />
            </LinearGradient>
          }
        />
      </View>

      <View style={{ flexDirection: 'row', gap: 20 * k, marginHorizontal: 64 * k, marginTop: 26 * k }}>
        {design.cards.map((card, i) => {
          const { size, lines } = fitTitle(card.title, tileInner, n === 3 ? 32 : 38);
          return (
            <View key={i} style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 32 * k, padding: 28 * k, gap: 12 * k, borderWidth: 2 * k, borderColor: '#E9E5DC', minHeight: 300 * k }}>
              <View style={{ width: 76 * k, height: 76 * k, borderRadius: 38 * k, backgroundColor: withAlpha(primary, 0.12), alignItems: 'center', justifyContent: 'center' }}>
                <CardGlyph icon={card.icon} size={42 * k} color={dark} />
              </View>
              <Text numberOfLines={lines} style={c.t(size, { color: INK, lineHeight: size * 1.12 * k })}>
                {card.title.trim()}
              </Text>
              {card.text.trim() ? (
                <Text numberOfLines={4} style={c.t(n === 3 ? 22 : 25, { fontFamily: fonts.medium, color: withAlpha(INK, 0.68), lineHeight: (n === 3 ? 29 : 33) * k })}>
                  {card.text.trim()}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      <View style={{ position: 'absolute', left: 64 * k, right: 64 * k, bottom: ((c.contact.length ? 66 : 50) + c.bottom) * k, flexDirection: 'row', alignItems: 'center', gap: 26 * k }}>
        {design.ctaTitle.trim() ? (
          <View style={{ backgroundColor: deep, borderRadius: 40 * k, paddingVertical: 22 * k, paddingHorizontal: 36 * k, flexDirection: 'row', alignItems: 'center', gap: 14 * k }}>
            <CardGlyph icon="calendar" size={44 * k} color="#FFFFFF" />
            <Text numberOfLines={1} style={c.t(fitSize(design.ctaTitle, 520, 40, 0.6), { color: '#FFFFFF' })}>
              {design.ctaTitle.trim()}
            </Text>
          </View>
        ) : null}
        {design.ctaText.trim() ? (
          <Text numberOfLines={3} style={c.t(24, { flex: 1, fontFamily: fonts.medium, color: withAlpha(INK, 0.75), lineHeight: 31 * k })}>
            {design.ctaText.trim()}
          </Text>
        ) : null}
      </View>
      <Contact c={c} color={withAlpha(INK, 0.6)} style={{ position: 'absolute', bottom: (22 + c.bottom) * k, left: 64 * k, right: 64 * k, textAlign: 'left' }} />
    </>
  );
}
