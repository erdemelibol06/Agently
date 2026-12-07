/**
 * Agently tasarım dili — tüm renk, yazı, boşluk ve köşe değerleri burada.
 * Ekranlar bu değerleri doğrudan değil, `useTheme()` üzerinden kullanır.
 */

export type ColorScheme = 'light' | 'dark';

export interface Palette {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  primary: string;
  primaryPressed: string;
  onPrimary: string;
  inverseSurface: string;
  onInverse: string;
  onInverseMuted: string;
  success: string;
  successSoft: string;
  info: string;
  infoSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  neutralSoft: string;
  /** Geçmiş paylaşımlar (takvimde Facebook/Instagram'daki eski gönderiler). */
  history: string;
  overlay: string;
}

const light: Palette = {
  background: '#F5F6F8',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF0F3',
  border: '#E8EBEF',
  borderStrong: '#D5DAE1',
  text: '#13233F',
  textSecondary: '#5B6678',
  textTertiary: '#8A94A6',
  primary: '#2B59C3',
  primaryPressed: '#1E428F',
  onPrimary: '#FFFFFF',
  inverseSurface: '#13233F',
  onInverse: '#FFFFFF',
  onInverseMuted: '#C7D0DE',
  success: '#14663F',
  successSoft: '#E3F4EA',
  info: '#1E428F',
  infoSoft: '#E6EDFC',
  warning: '#7A4B0E',
  warningSoft: '#FBEFD9',
  danger: '#9A2B2B',
  dangerSoft: '#FBE7E7',
  neutralSoft: '#EEF0F3',
  history: '#7A3FB0',
  overlay: 'rgba(19,35,63,0.45)',
};

const dark: Palette = {
  background: '#0B1220',
  surface: '#141D2E',
  surfaceMuted: '#1C2740',
  border: '#232F47',
  borderStrong: '#33415E',
  text: '#EEF2F8',
  textSecondary: '#A3AEC2',
  textTertiary: '#7C889E',
  primary: '#6F95F2',
  primaryPressed: '#5A80DE',
  onPrimary: '#0B1220',
  inverseSurface: '#1F2C4A',
  onInverse: '#FFFFFF',
  onInverseMuted: '#B4C0D6',
  success: '#7FD6A6',
  successSoft: '#163527',
  info: '#A9C1FF',
  infoSoft: '#1C2A4D',
  warning: '#F2C27A',
  warningSoft: '#3A2A12',
  danger: '#F29B9B',
  dangerSoft: '#3D1C1C',
  neutralSoft: '#1C2740',
  history: '#C9A6F2',
  overlay: 'rgba(0,0,0,0.6)',
};

export const palettes: Record<ColorScheme, Palette> = { light, dark };

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/** Yazı ölçeği: boyut / satır yüksekliği / ağırlık. */
export const typography = {
  display: { fontSize: 30, lineHeight: 36, fontFamily: fonts.bold, letterSpacing: -0.6 },
  title: { fontSize: 22, lineHeight: 28, fontFamily: fonts.bold, letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 22, fontFamily: fonts.semibold },
  body: { fontSize: 15, lineHeight: 21, fontFamily: fonts.regular },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontFamily: fonts.semibold },
  callout: { fontSize: 14, lineHeight: 20, fontFamily: fonts.regular },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: fonts.regular },
  label: { fontSize: 13, lineHeight: 18, fontFamily: fonts.semibold },
  overline: { fontSize: 12, lineHeight: 16, fontFamily: fonts.semibold, letterSpacing: 0.8, textTransform: 'uppercase' as const },
  tab: { fontSize: 11, lineHeight: 14, fontFamily: fonts.medium },
} as const;

export type TypographyVariant = keyof typeof typography;

/** 4 px tabanlı boşluk ölçeği. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const sizes = {
  screenPadding: 20,
  buttonHeight: 50,
  buttonHeightSmall: 36,
  inputHeight: 50,
  touchTarget: 44,
} as const;

export const motion = {
  fast: 150,
  normal: 250,
} as const;
