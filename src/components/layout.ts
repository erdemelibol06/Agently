import { Platform, useWindowDimensions } from 'react-native';
import { useSegments } from 'expo-router';
import { sizes } from '@/theme/tokens';

/** Geniş ekranda (bilgisayar) içerik bu genişliği geçmez; ortada durur. */
export const CONTENT_MAX = 760;
/** Geniş ekranda sekmeler solda menü olarak durur. */
export const SIDEBAR_WIDTH = 232;
const WIDE_FROM = 900;

/**
 * Ekran düzeni: telefonda pencere genişliği; bilgisayarda (web, geniş pencere) ortalanmış içerik sütununun
 * genişliği. Görsel boyutu hesaplayan ekranlar pencere yerine bunu kullanır.
 */
export function useLayout() {
  const dims = useWindowDimensions();
  // iPhone ana ekran uygulamasında pencere genişliği zaman zaman gerçek ekrandan büyük gelir; görünen genişliği esas al.
  const windowWidth =
    Platform.OS === 'web' && typeof document !== 'undefined'
      ? Math.min(dims.width, document.documentElement.clientWidth || dims.width)
      : dims.width;
  const height = dims.height;
  const wide = Platform.OS === 'web' && windowWidth >= WIDE_FROM;
  // Sol menü yalnızca sekme ekranlarında var; sütun (iç boşluklar dahil) CONTENT_MAX + iki kenar boşluğu genişliğinde.
  const inTabs = useSegments()[0] === '(tabs)';
  const width = wide ? Math.min(windowWidth - (inTabs ? SIDEBAR_WIDTH : 0), CONTENT_MAX + sizes.screenPadding * 2) : windowWidth;
  return { wide, width, windowWidth, height };
}
