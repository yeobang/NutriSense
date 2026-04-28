import { Platform } from 'react-native';

// ─────────────────────────────────────────────────────────────────────────────
// Sage green palette — "natural, calm, trustworthy" replacement for the
// previous deep-blue scheme. Primary tones evoke leaves and herbs without
// going neon. Hex values were chosen so existing semantic aliases (success,
// warning, error, keep, highlight) all stay legible against the surface.
// ─────────────────────────────────────────────────────────────────────────────
export const Colors = {
  primary: '#3F7D58',        // Sage / forest green (deep enough for buttons, AAA contrast on white)
  primaryLight: '#5C9B75',
  primaryDark: '#2C5840',
  primaryMuted: '#EBF3EE',   // Very pale sage — used for filled card backgrounds

  accent: '#7CA982',         // Soft sage accent
  accentLight: '#E5EFE7',

  success: '#22C55E',
  successLight: '#DCFCE7',
  warning: '#D97706',        // Warm amber — pairs with sage better than yellow
  warningLight: '#FEF3C7',
  error: '#DC2626',          // Slightly muted red, less harsh against green
  errorLight: '#FEE2E2',

  background: '#F4F7F2',     // Off-white with a faint green tint
  surface: '#FFFFFF',
  surfaceSecondary: '#F7FAF6',
  surfaceMuted: '#EEF3EC',

  textPrimary: '#1F3329',    // Deep forest text
  textSecondary: '#5C6E63',
  textTertiary: '#94A89C',
  textInverse: '#FFFFFF',
  textSoftInverse: 'rgba(255,255,255,0.78)',

  // Semantic aliases used by analysis result UI
  keep: '#22C55E',           // success-aligned: 'keep' classification
  highlight: '#7CA982',      // accent-aligned: highlighted candidate row

  border: '#DDE5DD',
  borderLight: '#EAEFEA',
  divider: '#E8EDE7',

  // Legacy support — kept for any old (light/dark) color reads
  light: {
    text: '#1F3329',
    background: '#F4F7F2',
    tint: '#3F7D58',
    icon: '#5C6E63',
    tabIconDefault: '#94A89C',
    tabIconSelected: '#3F7D58',
  },
  dark: {
    text: '#ECEDEE',
    background: '#1F3329',
    tint: '#7CA982',
    icon: '#9BA1A6',
    tabIconDefault: '#9BA1A6',
    tabIconSelected: '#7CA982',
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
      shadowColor: '#2C5840',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
    },
    android: { elevation: 2 },
    default: {},
  }),
  medium: Platform.select({
    ios: {
      shadowColor: '#2C5840',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
    },
    android: { elevation: 4 },
    default: {},
  }),
  large: Platform.select({
    ios: {
      shadowColor: '#2C5840',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.15,
      shadowRadius: 24,
    },
    android: { elevation: 8 },
    default: {},
  }),
};

// Hero / banner gradients used by front-scan, report-preview, etc. Sage palette.
export const Gradients = {
  hero: ['#2C5840', '#5C9B75'] as const,
  heroSoft: ['#3F7D58', '#7CA982'] as const,
  success: ['#22C55E', '#4ADE80'] as const,
  caution: ['#D97706', '#FBBF24'] as const,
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
