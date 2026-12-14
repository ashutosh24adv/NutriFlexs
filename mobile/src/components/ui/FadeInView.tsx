import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, StyleProp, ViewStyle } from 'react-native';

interface FadeInViewProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  translateY?: number;
  style?: StyleProp<ViewStyle>;
}

export const FadeInView: React.FC<FadeInViewProps> = React.memo(
  ({ children, delay = 0, duration = 220, translateY = 8, style }) => {
    const opacity = useRef(new Animated.Value(0)).current;
    const offset = useRef(new Animated.Value(translateY)).current;

    useEffect(() => {
      let active = true;
      AccessibilityInfo?.isReduceMotionEnabled?.()
        .then((reduced) => {
          if (!active) return;
          if (reduced) {
            opacity.setValue(1);
            offset.setValue(0);
            return;
          }
          Animated.parallel([
            Animated.timing(opacity, {
              toValue: 1,
              duration,
              delay,
              useNativeDriver: true,
            }),
            Animated.timing(offset, {
              toValue: 0,
              duration,
              delay,
              useNativeDriver: true,
            }),
          ]).start();
        })
        .catch(() => {
          opacity.setValue(1);
          offset.setValue(0);
        });

      return () => {
        active = false;
      };
    }, [delay, duration, opacity, offset]);

    return (
      <Animated.View
        style={[
          style,
          {
            opacity,
            transform: [{ translateY: offset }],
          },
        ]}
      >
        {children}
      </Animated.View>
    );
  }
);
