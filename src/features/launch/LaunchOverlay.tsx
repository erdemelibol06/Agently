import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useSQLiteContext } from 'expo-sqlite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components';
import { loadBrand } from '@/features/templates/useBrand';
import { useTheme } from '@/theme';

const APP_ICON = require('../../../assets/icon.png');

interface LaunchBrand {
  name: string;
  logoUri: string | null;
  aspect: number;
  color: string | null;
}

const RING = 260;
const isHex = (c: string | null | undefined): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c);

/**
 * Açılış animasyonu (yaklaşık 2 saniye): marka renginde iki halka merkezden yayılır, acente logosu
 * hafif yaylanarak gelir, altında acente adı ve ince bir vurgu çizgisi sırayla belirir, en sonda
 * içerik hafifçe büyüyerek solar. Logo yoksa acente adı, o da yoksa (kurulum öncesi) Agently simgesi.
 * "Hareketi azalt" açıksa yalnızca sade bir solma kullanılır.
 */
export function LaunchOverlay({ onReady, onDone }: { onReady: () => void; onDone: () => void }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [brand, setBrand] = useState<LaunchBrand | null>(null);
  const [reduce, setReduce] = useState<boolean | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const fade = useRef(new Animated.Value(1)).current; // tüm katman
  const mark = useRef(new Animated.Value(0)).current; // logo
  const caption = useRef(new Animated.Value(0)).current; // ad + çizgi
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadBrand(db)
      .then((b) => setBrand({ name: b.agencyName?.trim() ?? '', logoUri: b.logoUri, aspect: b.logoAspect ?? 1, color: isHex(b.primary) ? b.primary : null }))
      .catch(() => setBrand({ name: '', logoUri: null, aspect: 1, color: null }));
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduce)
      .catch(() => setReduce(false));
  }, [db]);

  useEffect(() => {
    if (!brand || reduce === null) return;
    onReady();
    const ease = Easing.out(Easing.cubic);
    const anim = reduce
      ? Animated.sequence([
          Animated.parallel([
            Animated.timing(mark, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(caption, { toValue: 1, duration: 300, useNativeDriver: true }),
          ]),
          Animated.delay(900),
          Animated.timing(fade, { toValue: 0, duration: 300, useNativeDriver: true }),
        ])
      : Animated.sequence([
          Animated.parallel([
            Animated.timing(ring1, { toValue: 1, duration: 1300, easing: ease, useNativeDriver: true }),
            Animated.sequence([Animated.delay(260), Animated.timing(ring2, { toValue: 1, duration: 1300, easing: ease, useNativeDriver: true })]),
            Animated.spring(mark, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
            Animated.sequence([Animated.delay(320), Animated.timing(caption, { toValue: 1, duration: 520, easing: ease, useNativeDriver: true })]),
          ]),
          Animated.delay(250),
          Animated.parallel([
            Animated.timing(exit, { toValue: 1, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            Animated.timing(fade, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          ]),
        ]);
    anim.start(() => onDone());
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand, reduce]);

  if (!brand || reduce === null) return <View style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.background }]} />;

  const accent = brand.color ?? t.colors.primary;
  // Logo kutusu: en fazla 240 geniş, 140 yüksek; oran korunur.
  const maxW = 240;
  const maxH = 140;
  const w = Math.min(maxW, maxH * brand.aspect);
  const h = w / brand.aspect;
  const showLogo = !!brand.logoUri && !logoFailed;

  const ringStyle = (v: Animated.Value) => ({
    position: 'absolute' as const,
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 1.5,
    borderColor: accent,
    opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.45, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1.9] }) }],
  });

  const markScale = reduce ? 1 : mark.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] });
  const exitScale = exit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  const rise = (v: Animated.Value, from: number) => (reduce ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.background, opacity: fade, alignItems: 'center', justifyContent: 'center' }]}
      accessibilityLabel={brand.name ? `${brand.name}, Agently` : 'Agently'}
    >
      {/* Merkezden yayılan iki ince halka */}
      {!reduce ? (
        <>
          <Animated.View style={ringStyle(ring1)} />
          <Animated.View style={ringStyle(ring2)} />
        </>
      ) : null}

      <Animated.View style={{ alignItems: 'center', paddingHorizontal: t.spacing.xl, transform: [{ scale: exitScale }] }}>
        <Animated.View style={{ opacity: mark, transform: [{ scale: markScale }, { translateY: rise(mark, 10) }] }}>
          {showLogo ? (
            <Image source={{ uri: brand.logoUri! }} style={{ width: w, height: h }} contentFit="contain" onError={() => setLogoFailed(true)} />
          ) : brand.name ? (
            <AppText variant="title" align="center" style={{ color: t.colors.text }}>
              {brand.name}
            </AppText>
          ) : (
            <Image source={APP_ICON} style={{ width: 96, height: 96, borderRadius: 22 }} />
          )}
        </Animated.View>

        <Animated.View style={{ alignItems: 'center', gap: t.spacing.md, marginTop: t.spacing.lg, opacity: caption, transform: [{ translateY: rise(caption, 8) }] }}>
          {showLogo && brand.name ? (
            <AppText variant="callout" color="textSecondary" align="center">
              {brand.name}
            </AppText>
          ) : null}
          <Animated.View
            style={{ width: 56, height: 3, borderRadius: 2, backgroundColor: accent, transform: [{ scaleX: reduce ? 1 : caption }] }}
          />
        </Animated.View>
      </Animated.View>

      {showLogo || brand.name ? (
        <Animated.View
          style={{ position: 'absolute', bottom: insets.bottom + 28, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: caption }}
        >
          <Image source={APP_ICON} style={{ width: 22, height: 22, borderRadius: 6 }} />
          <AppText variant="label" color="textSecondary">
            Agently
          </AppText>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
