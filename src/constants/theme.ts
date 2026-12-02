import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#111827',
    textSecondary: '#6B7280',
    textTertiary: '#9CA3AF',
    background: '#F8F9FB',
    surface: '#FFFFFF',
    backgroundElement: '#EFEFF4',
    backgroundSelected: '#E5E7EB',
    border: '#E5E7EB',
    accent: '#007AFF',
    accentSoft: 'rgba(0, 122, 255, 0.12)',
    success: '#28A745',
    successSoft: 'rgba(40, 167, 69, 0.12)',
    warning: '#D97706',
    warningSoft: 'rgba(217, 119, 6, 0.12)',
    danger: '#DC2626',
    dangerSoft: 'rgba(220, 38, 38, 0.12)',
  },
  dark: {
    text: '#F9FAFB',
    textSecondary: '#9CA3AF',
    textTertiary: '#6B7280',
    background: '#000000',
    surface: '#121316',
    backgroundElement: '#1C1D22',
    backgroundSelected: '#2C2E35',
    border: '#272930',
    accent: '#0A84FF',
    accentSoft: 'rgba(10, 132, 255, 0.18)',
    success: '#30D158',
    successSoft: 'rgba(48, 209, 88, 0.18)',
    warning: '#FF9F0A',
    warningSoft: 'rgba(255, 159, 10, 0.18)',
    danger: '#FF453A',
    dangerSoft: 'rgba(255, 69, 58, 0.18)',
  },
} as const;

export type ThemePalette = (typeof Colors)['light'] | (typeof Colors)['dark'];
export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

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
  web: {
    sans: 'system-ui, -apple-system, sans-serif',
    serif: 'Georgia, serif',
    rounded: 'system-ui, sans-serif',
    mono: 'ui-monospace, monospace',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 48,
} as const;

export const Radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 26,
  pill: 999,
} as const;
