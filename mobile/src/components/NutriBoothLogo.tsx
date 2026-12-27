import React from 'react';
import { Image, StyleSheet } from 'react-native';

const HORIZONTAL_LOGO = require('../../assets/nutribooth-logo-transparent.png');
const LOGO_ASPECT_RATIO = 1779 / 368; // Exact trimmed official NutriBooth horizontal logo ratio

export interface NutriBoothLogoProps {
  width?: number;
  style?: any;
}

/**
 * Shared official NutriBooth horizontal logo component.
 * Preserves exact proportions (4.834:1) without cropping or distortion.
 */
export const NutriBoothLogo: React.FC<NutriBoothLogoProps> = ({
  width = 180,
  style,
}) => {
  const height = Math.round(width / LOGO_ASPECT_RATIO);
  return (
    <Image
      source={HORIZONTAL_LOGO}
      style={[styles.logo, { width, height }, style]}
      resizeMode="contain"
    />
  );
};

const styles = StyleSheet.create({
  logo: {
    alignSelf: 'center',
  },
});
