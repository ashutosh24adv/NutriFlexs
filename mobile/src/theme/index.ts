import {
  colors,
  darkColors,
  getThemeColors,
  useThemeColors,
  type Colors,
  type ThemeColors,
  type MacroKey,
} from './colors';
import { typography, type Typography } from './typography';
import { spacing, type Spacing } from './spacing';
import { radii, type Radii } from './radii';
import { shadows, type Shadows } from './shadows';

export const theme = {
  colors,
  darkColors,
  typography,
  spacing,
  radii,
  shadows,
} as const;

export type Theme = typeof theme;
export { colors, darkColors, getThemeColors, useThemeColors, typography, spacing, radii, shadows };
export type { Colors, ThemeColors, Typography, Spacing, Radii, Shadows, MacroKey };

export default theme;
