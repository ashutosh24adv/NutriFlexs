// Color scheme helper compatible with React Native and react-native.d.ts

/**
 * NutriBooth Mobile Design System - Color Palette
 * Forest green (#174A33), Fresh green (#A6D86E), Background (#F6F9F3),
 * Surface (#FFFFFF), Primary text (#18251E), Secondary text (#718272),
 * Rewards gold (#D4A43B), with full Light & Dark mode compatibility.
 */
export const colors = {
  // Core Brand Palette
  primary: '#174A33',
  primaryDeep: '#103625',
  primaryFresh: '#A6D86E',
  brandGreen: '#174A33',
  brandGreenDark: '#103625',
  brandGreenFresh: '#A6D86E',
  brandGreenLight: '#E8F3DE',
  brandGreenSoft: '#EFF5EA',
  rewardsGold: '#D4A43B',
  rewardsGoldBg: '#FDF6E4',

  // Surfaces & Backgrounds
  canvas: '#F6F9F3',
  background: '#F6F9F3',
  surface: '#FFFFFF',
  surfaceMuted: '#EFF5EA',
  border: '#E1E8DC',
  borderSubtle: '#E1E8DC',
  borderDark: '#C8D3C2',

  // Semantic Accent Colors
  amber: '#D4A43B',
  coral: '#EA580C',
  green: '#2F7D16',

  // Macro Palette
  macros: {
    protein: '#174A33',
    carbs: '#D4A43B',
    fat: '#EA580C',
    calories: '#103625',
  },

  // Typography / Neutral Colors
  text: {
    primary: '#18251E',
    secondary: '#718272',
    muted: '#718272',
    inverse: '#FFFFFF',
    brand: '#174A33',
  },

  // Functional Status
  status: {
    success: '#174A33',
    successBg: '#E8F3DE',
    warning: '#B45309',
    warningBg: '#FEF3C7',
    error: '#DC2626',
    errorBg: '#FEF2F2',
    info: '#0284C7',
    infoBg: '#E0F2FE',
  },

  // Food Indicators
  veg: '#174A33',
  nonVeg: '#EA580C',

  // Interactive
  overlay: 'rgba(24, 37, 30, 0.45)',
  ripple: 'rgba(23, 74, 51, 0.12)',
} as const;

export const darkColors = {
  ...colors,
  primary: '#A6D86E',
  primaryDeep: '#174A33',
  brandGreen: '#A6D86E',
  brandGreenDark: '#174A33',
  brandGreenLight: '#1D3529',
  brandGreenSoft: '#16281F',
  rewardsGold: '#D4A43B',
  rewardsGoldBg: '#2B2312',

  canvas: '#0F1813',
  background: '#0F1813',
  surface: '#16231C',
  surfaceMuted: '#1C2C24',
  border: '#273A30',
  borderSubtle: '#273A30',
  borderDark: '#354C40',

  macros: {
    protein: '#A6D86E',
    carbs: '#D4A43B',
    fat: '#FB923C',
    calories: '#A6D86E',
  },

  text: {
    primary: '#F3F7F2',
    secondary: '#9EB0A0',
    muted: '#9EB0A0',
    inverse: '#18251E',
    brand: '#A6D86E',
  },

  status: {
    success: '#A6D86E',
    successBg: '#1D3529',
    warning: '#FBBF24',
    warningBg: '#2B2312',
    error: '#F87171',
    errorBg: '#32191A',
    info: '#38BDF8',
    infoBg: '#132A38',
  },

  veg: '#A6D86E',
  overlay: 'rgba(0, 0, 0, 0.65)',
  ripple: 'rgba(166, 216, 110, 0.15)',
} as const;

export type ThemeColors = typeof colors | typeof darkColors;
export type Colors = typeof colors;
export type MacroKey = keyof typeof colors.macros;

export function getThemeColors(scheme: 'light' | 'dark' | null | undefined): ThemeColors {
  return scheme === 'dark' ? darkColors : colors;
}

export function useThemeColors(): ThemeColors {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const rn = require('react-native') as { useColorScheme?: () => 'light' | 'dark' | null | undefined };
  const scheme = typeof rn.useColorScheme === 'function' ? rn.useColorScheme() : 'light';
  return getThemeColors(scheme);
}
