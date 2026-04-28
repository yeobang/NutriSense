import { Platform } from 'react-native';

export const Colors = {
  primary: '#1B4080',
  primaryLight: '#2D5BA8',
  primaryDark: '#102850',
  primaryMuted: '#EEF3FB',

  accent: '#4FACDE',
  accentLight: '#E8F6FD',

  success: '#22C55E',
  successLight: '#DCFCE7',
  warning: '#F59E0B',
  warningLight: '#FEF3C7',
  error: '#EF4444',
  errorLight: '#FEE2E2',

  background: '#F4F7FC',
  surface: '#FFFFFF',
  surfaceSecondary: '#F8FAFD',
  surfaceMuted: '#EFF3FA',

  textPrimary: '#0F1E3D',
  textSecondary: '#6B7280',
  textTertiary: '#9CA3AF',
  textInverse: '#FFFFFF',
  textSoftInverse: 'rgba(255,255,255,0.78)',

  // Semantic aliases used by analysis result UI
  keep: '#22C55E',       // success-aligned: 'keep' classification
  highlight: '#4FACDE',  // accent-aligned: highlighted candidate row

  border: '#E5E9F2',
  borderLight: '#F0F3FA',
  divider: '#EEF1F8',

  // Legacy support
  light: {
    text: '#0F1E3D',
    background: '#F4F7FC',
    tint: '#1B4080',
    icon: '#6B7280',
    tabIconDefault: '#9CA3AF',
    tabIconSelected: '#1B4080',
  },
  dark: {
    text: '#ECEDEE',
    background: '#0F1E3D',
    tint: '#4FACDE',
    icon: '#9BA1A6',
    tabIconDefault: '#9BA1A6',
    tabIconSelected: '#4FACDE',
  },
};

export const Typography = {
  displayLarge: { fontSize: 32, fontWeight: '700' as const, letterSpacing: -0.5 },
  displayMedium: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.3 },
  displaySmall: { fontSize: 24, fontWeight: '700' as const, letterSpacing: -0.2 },
  headingLarge: { fontSize: 22, fontWeight: '600' as const, letterSpacing: -0.1 },
  headingMedium: { fontSize: 18, fontWeight: '600' as const, letterSpacing: 0 },
  headingSmall: { fontSize: 16, fontWeight: '600' as const, letterSpacing: 0 },
  bodyLarge: { fontSize: 16, fontWeight: '400' as const, letterSpacing: 0.1 },
  bodyMedium: { fontSize: 14, fontWeight: '400' as const, letterSpacing: 0.1 },
  bodySmall: { fontSize: 12, fontWeight: '400' as const, letterSpacing: 0.2 },
  labelLarge: { fontSize: 14, fontWeight: '600' as const, letterSpacing: 0.5 },
  labelMedium: { fontSize: 12, fontWeight: '600' as const, letterSpacing: 0.5 },
  labelSmall: { fontSize: 10, fontWeight: '600' as const, letterSpacing: 0.8 },
  caption: { fontSize: 11, fontWeight: '400' as const, letterSpacing: 0.3 },
  captionStrong: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 0.4 },
  // Semantic aliases used by hero / scan / report screens
  titleXL: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.3 },
  titleL: { fontSize: 22, fontWeight: '700' as const, letterSpacing: -0.1 },
  body: { fontSize: 14, fontWeight: '400' as const, letterSpacing: 0.1 },
  sectionHeader: { fontSize: 16, fontWeight: '700' as const, letterSpacing: 0 },
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  // Semantic spacing aliases
  screen: 20,   // horizontal screen padding
  section: 24,  // gap between top-level sections
  card: 16,     // card inner padding
  badge: 6,     // small badge / chip padding
  stack: 12,    // gap between stacked rows in cards
};

export const BorderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
  full: 999,
};

export const Shadows = {
  small: Platform.select({
    ios: {
      shadowColor: '#1B4080',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
    },
    android: { elevation: 2 },
    default: {},
  }),
  medium: Platform.select({
    ios: {
      shadowColor: '#1B4080',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
    },
    android: { elevation: 4 },
    default: {},
  }),
  large: Platform.select({
    ios: {
      shadowColor: '#1B4080',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.15,
      shadowRadius: 24,
    },
    android: { elevation: 8 },
    default: {},
  }),
};

// Hero / banner gradients used by front-scan, report-preview, etc.
export const Gradients = {
  hero: ['#1B4080', '#4FACDE'] as const,
  heroSoft: ['#2D5BA8', '#4FACDE'] as const,
  success: ['#22C55E', '#4ADE80'] as const,
  caution: ['#F59E0B', '#FBBF24'] as const,
};

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
});
