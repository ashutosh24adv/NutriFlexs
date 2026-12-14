import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';
import { radii } from '../../theme/radii';
import { shadows } from '../../theme/shadows';

export interface AppCardProps {
  children: React.ReactNode;
  variant?: 'default' | 'sage' | 'highlight';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

export const AppCard: React.FC<AppCardProps> = React.memo(
  ({ children, variant = 'default', padding = 'md', style }) => {
    return (
      <View
        style={[
          styles.base,
          variant === 'sage' && styles.sage,
          variant === 'highlight' && styles.highlight,
          padding !== 'none' && styles[`pad_${padding}`],
          style,
        ]}
      >
        {children}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.subtle,
  },
  sage: {
    backgroundColor: colors.brandGreenSoft,
  },
  highlight: {
    backgroundColor: colors.brandGreenLight,
    borderColor: colors.primary,
  },
  pad_sm: {
    padding: 12,
  },
  pad_md: {
    padding: 16,
  },
  pad_lg: {
    padding: 20,
  },
});
