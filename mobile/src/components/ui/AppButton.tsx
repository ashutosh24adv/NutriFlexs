import React, { useRef } from 'react';
import {
  Animated,
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  StyleProp,
  ViewStyle,
  TextStyle,
  View,
} from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { colors } from '../../theme/colors';
import { radii } from '../../theme/radii';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type AppButtonSize = 'sm' | 'md' | 'lg';

export interface AppButtonProps {
  label: string;
  onPress?: () => void;
  variant?: AppButtonVariant;
  size?: AppButtonSize;
  loading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  fullWidth?: boolean;
}

export const AppButton: React.FC<AppButtonProps> = React.memo(
  ({
    label,
    onPress,
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    leftIcon,
    rightIcon,
    style,
    textStyle,
    fullWidth = false,
  }) => {
    const reduced = useReducedMotion();
    const scale = useRef(new Animated.Value(1)).current;
    const isDisabled = disabled || loading;

    const handlePressIn = () => {
      if (isDisabled || reduced) return;
      Animated.spring(scale, {
        toValue: 0.97,
        useNativeDriver: true,
        speed: 40,
        bounciness: 0,
      }).start();
    };

    const handlePressOut = () => {
      if (reduced) return scale.setValue(1);
      Animated.spring(scale, {
        toValue: 1,
        useNativeDriver: true,
        speed: 40,
        bounciness: 4,
      }).start();
    };

    const spinnerColor =
      variant === 'primary' || variant === 'danger' ? '#FFFFFF' : colors.primary;

    return (
      <Animated.View
        style={[
          fullWidth && { width: '100%' },
          { transform: [{ scale }] },
        ]}
      >
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ busy: loading, disabled: isDisabled }}
          accessibilityLabel={label}
          activeOpacity={0.88}
          disabled={isDisabled}
          onPress={onPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          style={[
            styles.base,
            styles[`size_${size}`],
            styles[`variant_${variant}`],
            isDisabled && styles.disabled,
            style,
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={spinnerColor} />
          ) : (
            <View style={styles.contentRow}>
              {leftIcon ? <View style={styles.iconLeft}>{leftIcon}</View> : null}
              <Text
                style={[
                  styles.labelBase,
                  styles[`labelSize_${size}`],
                  styles[`labelVariant_${variant}`],
                  textStyle,
                ]}
              >
                {label}
              </Text>
              {rightIcon ? <View style={styles.iconRight}>{rightIcon}</View> : null}
            </View>
          )}
        </TouchableOpacity>
      </Animated.View>
    );
  }
);

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  size_sm: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 48,
  },
  size_md: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    minHeight: 48,
  },
  size_lg: {
    paddingHorizontal: 22,
    paddingVertical: 15,
    minHeight: 50,
  },
  variant_primary: {
    backgroundColor: colors.primary,
  },
  variant_secondary: {
    backgroundColor: colors.brandGreenLight,
  },
  variant_outline: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  variant_ghost: {
    backgroundColor: 'transparent',
  },
  variant_danger: {
    backgroundColor: colors.status.error,
  },
  disabled: {
    opacity: 0.55,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLeft: {
    marginRight: 6,
  },
  iconRight: {
    marginLeft: 6,
  },
  labelBase: {
    textAlign: 'center',
    flexShrink: 1,
    fontWeight: '700',
  },
  labelSize_sm: {
    fontSize: 12,
  },
  labelSize_md: {
    fontSize: 14,
  },
  labelSize_lg: {
    fontSize: 15,
  },
  labelVariant_primary: {
    color: '#FFFFFF',
  },
  labelVariant_secondary: {
    color: colors.primaryDeep,
  },
  labelVariant_outline: {
    color: colors.text.primary,
  },
  labelVariant_ghost: {
    color: colors.primary,
  },
  labelVariant_danger: {
    color: '#FFFFFF',
  },
});
