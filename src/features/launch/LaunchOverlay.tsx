import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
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
}

/**
 * Açılış ekranı: sistem açılış ekranının (Agently simgesi) hemen ardından ortada acente logosu,
 * altta küçük "Agently" imzası görünür, kısa süre sonra solarak uygulamaya geçer.
 * Logo yüklenmemişse acente adı, o da yoksa (kurulum öncesi) Agently simgesi gösterilir.
 */
export function LaunchOverlay({ onReady, onDone }: { onReady: () => void; onDone: () => void }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [brand, setBrand] = useState<LaunchBrand | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const appear = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    loadBrand(db)
      .then((b) => setBrand({ name: b.agencyName?.trim() ?? '', logoUri: b.logoUri, aspect: b.logoAspect ?? 1 }))
      .catch(() => setBrand({ name: '', logoUri: null, aspect: 1 }));
  }, [db]);

  useEffect(() => {
    if (!brand) return;
    onReady();
    const anim = Animated.sequence([
      Animated.timing(appear, { toValue: 1, duration: 500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(1000),
      Animated.timing(fade, { toValue: 0, duration: 380, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]);
    anim.start(() => onDone());
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand]);

  if (!brand) return <View style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.background }]} />;

  // Logo kutusu: en fazla 240 geniş, 140 yüksek; oran korunur.
  const maxW = 240;
  const maxH = 140;
  const w = Math.min(maxW, maxH * brand.aspect);
  const h = w / brand.aspect;
  const showLogo = !!brand.logoUri && !logoFailed;
  const scale = appear.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.background, opacity: fade, alignItems: 'center', justifyContent: 'center' }]}
      accessibilityLabel={brand.name ? `${brand.name}, Agently` : 'Agently'}
    >
      <Animated.View style={{ alignItems: 'center', gap: t.spacing.lg, opacity: appear, transform: [{ scale }], paddingHorizontal: t.spacing.xl }}>
        {showLogo ? (
          <Image source={{ uri: brand.logoUri! }} style={{ width: w, height: h }} contentFit="contain" onError={() => setLogoFailed(true)} />
        ) : brand.name ? (
          <AppText variant="title" align="center" style={{ color: t.colors.text }}>
            {brand.name}
          </AppText>
        ) : (
          <Image source={APP_ICON} style={{ width: 96, height: 96, borderRadius: 22 }} />
        )}
        {showLogo && brand.name ? (
          <AppText variant="callout" color="textSecondary" align="center">
            {brand.name}
          </AppText>
        ) : null}
      </Animated.View>

      {showLogo || brand.name ? (
        <Animated.View
          style={{ position: 'absolute', bottom: insets.bottom + 28, flexDirection: 'row', alignItems: 'center', gap: 8, opacity: appear }}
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
