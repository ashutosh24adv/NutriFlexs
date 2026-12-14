/**
 * NutriFlexs Mobile Design System - Color Palette
 * Unified NutriFlexs brand identity:
 * Primary green (#2F7D16), Deep green (#24630F), Fresh green (#4E9F2F),
 * Light green (#EAF4E3), Soft sage (#F3F7EE), Background (#FCFDFC),
 * Surface (#FFFFFF), Text (#111111 / #4B5563), Border (#E5E7E2).
 */
export const colors = {
  // Core Brand Palette
  primary: '#2F7D16',
  primaryDeep: '#24630F',
  primaryFresh: '#4E9F2F',
  brandGreen: '#2F7D16',
  brandGreenDark: '#24630F',
  brandGreenFresh: '#4E9F2F',
  brandGreenLight: '#EAF4E3',
  brandGreenSoft: '#F3F7EE',

  // Surfaces & Backgrounds
  canvas: '#FCFDFC',
  background: '#FCFDFC',
  surface: '#FFFFFF',
  surfaceMuted: '#F3F7EE',
  border: '#E5E7E2',
  borderSubtle: '#E5E7E2',
  borderDark: '#D1D5DB',

  // Semantic Accent Colors
  amber: '#F59E0B',
  coral: '#EA580C',
  green: '#4E9F2F',

  // Macro Palette
  macros: {
    protein: '#2F7D16',
    carbs: '#F59E0B',
    fat: '#EA580C',
    calories: '#24630F',
  },

  // Typography / Neutral Colors
  text: {
    primary: '#111111',
    secondary: '#4B5563',
    muted: '#6B7280',
    inverse: '#FFFFFF',
    brand: '#2F7D16',
  },

  // Functional Status
  status: {
    success: '#2F7D16',
    successBg: '#EAF4E3',
    warning: '#D97706',
    warningBg: '#FEF3C7',
    error: '#DC2626',
    errorBg: '#FEF2F2',
    info: '#0284C7',
    infoBg: '#E0F2FE',
  },

  // Food Indicators
  veg: '#2F7D16',
  nonVeg: '#EA580C',

  // Interactive
  overlay: 'rgba(17, 17, 17, 0.45)',
  ripple: 'rgba(47, 125, 22, 0.12)',
} as const;

export type Colors = typeof colors;
export type MacroKey = keyof typeof colors.macros;
