// Color scheme helper compatible with React Native and react-native.d.ts

/**
 * NutriBooth Mobile Design System - Color Palette
 * Brand green (#2F7D16), Primary deep (#246211), Fresh green (#A6D86E),
 * Canvas (#FCFDFC), Surface (#FFFFFF), Primary text (#18251E),
 * Secondary text (#526653), Rewards gold (#866213), with Light & Dark mode compatibility.
 */
export const colors = {
  // Core Brand Palette
  primary: '#2F7D16',
  primaryDeep: '#246211',
  primaryFresh: '#A6D86E',
  brandGreen: '#2F7D16',
  brandGreenDark: '#246211',
  brandGreenFresh: '#A6D86E',
  brandGreenLight: '#EAF4E3',
  brandGreenSoft: '#F3F6F3',
  rewardsGold: '#866213',
  rewardsGoldBg: '#FDF6E4',

  // Surfaces & Backgrounds
  canvas: '#FCFDFC',
  background: '#FCFDFC',
  surface: '#FFFFFF',
  surfaceMuted: '#F5F6F5',
  border: '#E5E7E2',
  borderSubtle: '#ECEEE9',
  borderDark: '#C8D3C2',

  // Semantic Accent Colors
  amber: '#866213',
  coral: '#EA580C',
  green: '#2F7D16',

  // Macro Palette
  macros: {
    protein: '#2F7D16',
    carbs: '#866213',
    fat: '#EA580C',
    calories: '#246211',
  },

  // Typography / Neutral Colors
  text: {
    primary: '#18251E',
    secondary: '#526653',
    muted: '#526653',
    inverse: '#FFFFFF',
    brand: '#2F7D16',
  },

  // Functional Status
  status: {
    success: '#2F7D16',
    successBg: '#EAF4E3',
    warning: '#98420A',
    warningBg: '#FEF3C7',
    error: '#BB1E29',
    errorBg: '#FEF2F2',
    info: '#036191',
    infoBg: '#E0F2FE',
  },

  // Food Indicators
  veg: '#2F7D16',
  nonVeg: '#EA580C',

  // Interactive
  overlay: 'rgba(24, 37, 30, 0.45)',
  ripple: 'rgba(47, 125, 22, 0.12)',
} as const;

export const darkColors = {
  ...colors,
  primary: '#A6D86E',
  primaryDeep: '#174A33',
  brandGreen: '#A6D86E',
  brandGreenDark: '#174A33',
  brandGreenLight: '#1D3529',
  brandGreenSoft: '#16281F',
  rewardsGold: '#F5C865',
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
    carbs: '#F5C865',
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

export function getThemeColors(_scheme?: 'light' | 'dark' | null | undefined): ThemeColors {
  return colors;
}

export function useThemeColors(): ThemeColors {
  return colors;
}
