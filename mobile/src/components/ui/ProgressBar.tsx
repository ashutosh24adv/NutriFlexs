import React, { useEffect, useRef } from 'react';
import { Animated, View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';

interface ProgressBarProps {
  progress: number; // 0 to 100
  height?: number;
  color?: string;
  trackColor?: string;
  style?: StyleProp<ViewStyle>;
}

export const ProgressBar: React.FC<ProgressBarProps> = React.memo(
  ({
    progress,
    height = 7,
    color = colors.primary,
    trackColor = colors.brandGreenLight,
    style,
  }) => {
    const clamped = Math.min(100, Math.max(0, progress));
    const anim = useRef(new Animated.Value(clamped)).current;

    useEffect(() => {
      Animated.timing(anim, {
        toValue: clamped,
        duration: 320,
        useNativeDriver: false,
      }).start();
    }, [clamped, anim]);

    const width = anim.interpolate({
      inputRange: [0, 100],
      outputRange: ['0%', '100%'],
    });

    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
        style={[styles.track, { height, backgroundColor: trackColor }, style]}
      >
        <Animated.View style={[styles.fill, { width, backgroundColor: color }]} />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  track: {
    width: '100%',
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
});
