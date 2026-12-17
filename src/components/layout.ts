import { Platform, useWindowDimensions } from 'react-native';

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
  const { width: windowWidth, height } = useWindowDimensions();
  const wide = Platform.OS === 'web' && windowWidth >= WIDE_FROM;
  const width = wide ? Math.min(windowWidth - SIDEBAR_WIDTH, CONTENT_MAX) : windowWidth;
  return { wide, width, windowWidth, height };
}
