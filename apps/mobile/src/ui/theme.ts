import { Easing } from 'react-native-reanimated';

export const colors = {
  bg: '#0E0B1F',
  bg2: '#17122E',
  card: '#211A40',
  cardHi: '#2C2355',
  border: '#3A3068',
  text: '#FFFFFF',
  textDim: '#B9B2DA',
  textMute: '#7D74A8',
  primary: '#FF4D6D',
  primary2: '#FF8C42',
  accent: '#4CC9F0',
  violet: '#9B5DE5',
  success: '#06D6A0',
  warning: '#FFB703',
  danger: '#EF476F',
  correct: '#06D6A0',
  pass: '#FF9F1C',
} as const;

export const gradients = {
  primary: ['#FF4D6D', '#FF8C42'] as const,
  night: ['#1B1440', '#0E0B1F'] as const,
  violet: ['#9B5DE5', '#4CC9F0'] as const,
  success: ['#06D6A0', '#1B9AAA'] as const,
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { sm: 10, md: 16, lg: 24, xl: 32, pill: 999 } as const;

export const fonts = {
  regular: 'Fredoka_400Regular',
  medium: 'Fredoka_500Medium',
  semibold: 'Fredoka_600SemiBold',
  bold: 'Fredoka_700Bold',
} as const;

export const motion = {
  spring: { damping: 14, stiffness: 160, mass: 0.9 },
  springSoft: { damping: 18, stiffness: 90 },
  fast: 160,
  normal: 280,
  slow: 520,
  easeOut: Easing.bezier(0.16, 1, 0.3, 1),
} as const;

/** Couleur de texte lisible sur une couleur de joueur. */
export function onColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#14102A' : '#FFFFFF';
}
