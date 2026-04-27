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

  textPrimary: '#0F1E3D',
  textSecondary: '#6B7280',
  textTertiary: '#9CA3AF',
  textInverse: '#FFFFFF',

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
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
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
