import React, { useEffect, useRef } from 'react';
import { Animated, View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';

interface SkeletonProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export const Skeleton: React.FC<SkeletonProps> = React.memo(
  ({ width = '100%', height = 16, borderRadius = 10, style }) => {
    const opacity = useRef(new Animated.Value(0.45)).current;

    useEffect(() => {
      const anim = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, {
            toValue: 0.9,
            duration: 650,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0.45,
            duration: 650,
            useNativeDriver: true,
          }),
        ])
      );
      anim.start();
      return () => {
        anim.stop();
      };
    }, [opacity]);

    return (
      <Animated.View
        style={[
          styles.base,
          { width, height, borderRadius, opacity },
          style,
        ]}
      />
    );
  }
);

export const CardSkeleton: React.FC<{ height?: number; style?: StyleProp<ViewStyle> }> = ({
  height = 110,
  style,
}) => (
  <View style={[styles.cardWrap, { height }, style]}>
    <Skeleton width="42%" height={14} borderRadius={6} />
    <Skeleton width="80%" height={20} borderRadius={8} style={{ marginTop: 10 }} />
    <Skeleton width="60%" height={12} borderRadius={6} style={{ marginTop: 10 }} />
  </View>
);

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.brandGreenLight,
  },
  cardWrap: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    justifyContent: 'center',
  },
});
