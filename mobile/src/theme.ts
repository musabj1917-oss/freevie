import { Platform } from 'react-native';

export const colors = {
  bg: '#070707',
  bgRaised: '#0D0D0E',
  surface: '#131314',
  surfaceHigh: '#1B1B1D',
  border: '#262629',
  borderStrong: '#38383C',
  text: '#F4F2EE',
  textMuted: '#A3A0A8',
  textFaint: '#706D76',
  accent: '#FF4D3D',
  accentDark: '#C8301C',
  accentSoft: 'rgba(255, 77, 61, 0.14)',
  success: '#45D69B',
  successSoft: 'rgba(69, 214, 155, 0.14)',
  warning: '#F5B84B',
  warningSoft: 'rgba(245, 184, 75, 0.14)',
  danger: '#FF7A70',
  dangerSoft: 'rgba(255, 122, 112, 0.14)',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(7, 7, 7, 0.72)',
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  pill: 999,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 36,
};

export const layout = {
  maxWidth: 1180,
  narrowWidth: 820,
  gutter: 18,
};

export const displayFont = Platform.select({
  ios: 'Georgia',
  android: 'serif',
  default: 'Georgia',
});

export const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'ui-monospace, SFMono-Regular, Menlo, monospace',
});
