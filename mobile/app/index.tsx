import React, { useEffect, useRef } from 'react';
import * as ReactNative from 'react-native';
const {
  View,
  StyleSheet,
  Animated,
  Easing,
  Dimensions,
  AccessibilityInfo,
} = ReactNative;
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authActions } from '../src/store/useAuthStore';
import { initLocalFoodDatabase } from '../src/services/localFoodDb';
import { NutriBoothLogo } from '../src/components/NutriBoothLogo';

const MIN_SPLASH_DURATION_MS = 2500;
const FADE_OUT_DURATION_MS = 300;
const HYDRATION_TIMEOUT_MS = 4500;
const DB_INIT_TIMEOUT_MS = 2500;
const LOGO_ASPECT_RATIO = 1779 / 368;
const MONOGRAM_WIDTH_RATIO = 0.232;

/**
 * Non-blocking background session refresh:
 * Sends GET /api/mobile/auth/me with Bearer token.
 * ONLY clears session and redirects to /welcome on explicit HTTP 401.
 * Never clears cached session on network timeout, 5xx, or offline state.
 */
async function refreshSessionInBackground(
  token: string,
  onUnauthorized: () => void
): Promise<void> {
  try {
    const base = (
      process.env.EXPO_PUBLIC_API_URL || 'https://nutri-flexs.vercel.app'
    ).replace(/\/+$/, '');
    const res = await fetch(`${base}/api/mobile/auth/me`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    if (res.status === 401) {
      await authActions.signOut();
      onUnauthorized();
      return;
    }

    if (res.ok) {
      const data = await res.json();
      if (data?.user) {
        authActions.updateProfile(data.user);
        if (data.nutritionGoal) {
          authActions.updateGoals(data.nutritionGoal);
        }
      }
    }
  } catch {
    // Network offline / timeout: keep cached session
  }
}

export default function BrandIntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const hasNavigatedRef = useRef<boolean>(false);
  const hasStartedRef = useRef<boolean>(false);

  const screenWidth = Dimensions.get('window')?.width || 390;
  const logoWidth = Math.min(Math.round(screenWidth * 0.78), 320);
  const logoHeight = Math.round(logoWidth / LOGO_ASPECT_RATIO);
  const monogramWidth = Math.round(logoWidth * MONOGRAM_WIDTH_RATIO);
  const wordmarkWidth = logoWidth - monogramWidth;
  const initialCenterOffset = Math.round((logoWidth - monogramWidth) / 2);

  const screenOpacityAnim = useRef(new Animated.Value(1)).current;
  const logoOpacityAnim = useRef(new Animated.Value(0)).current;
  const logoScaleAnim = useRef(new Animated.Value(0.9)).current;
  const logoTranslateXAnim = useRef(new Animated.Value(initialCenterOffset)).current;
  const leafHighlightOpacity = useRef(new Animated.Value(0)).current;
  const leafHighlightTranslateY = useRef(new Animated.Value(6)).current;
  const wordmarkMaskOpacity = useRef(new Animated.Value(1)).current;
  const wordmarkMaskTranslateX = useRef(new Animated.Value(0)).current;
  const taglineOpacityAnim = useRef(new Animated.Value(0)).current;
  const taglineTranslateYAnim = useRef(new Animated.Value(6)).current;
  const loaderProgressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;

    let isMounted = true;
    let loaderLoop: ReturnType<typeof Animated.loop> | null = null;
    let introSequence: ReturnType<typeof Animated.sequence> | null = null;
    let fadeOutAnim: ReturnType<typeof Animated.timing> | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const scheduleTimeout = (ms: number, cb: () => void) => {
      const id = setTimeout(cb, ms);
      timers.push(id);
      return id;
    };

    const startLaunch = async () => {
      let reduceMotion = false;
      try {
        reduceMotion = await AccessibilityInfo.isReduceMotionEnabled();
      } catch {
        reduceMotion = false;
      }

      if (!isMounted) return;

      if (reduceMotion) {
        logoOpacityAnim.setValue(1);
        logoScaleAnim.setValue(1);
        logoTranslateXAnim.setValue(0);
        leafHighlightOpacity.setValue(0);
        wordmarkMaskOpacity.setValue(0);
        taglineOpacityAnim.setValue(1);
        taglineTranslateYAnim.setValue(0);
        loaderProgressAnim.setValue(0.5);
      } else {
        // 0-400 ms: NB monogram centered on screen, smooth scale-in & opacity
        // 400-700 ms: Subtle reveal on negative-space sprouting leaf
        // 700-1000 ms: Smoothly reveal NutriBooth wordmark & transition to full logo
        // 1000-1300 ms: Fade in tagline "Real Food. Real Fuel."
        introSequence = Animated.sequence([
          // Stage 1: 0-400 ms
          Animated.parallel([
            Animated.timing(logoOpacityAnim, {
              toValue: 1,
              duration: 400,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(logoScaleAnim, {
              toValue: 1,
              duration: 400,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ]),
          // Stage 2: 400-700 ms (300 ms subtle leaf reveal)
          Animated.parallel([
            Animated.sequence([
              Animated.timing(leafHighlightOpacity, {
                toValue: 0.4,
                duration: 150,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
              }),
              Animated.timing(leafHighlightOpacity, {
                toValue: 0,
                duration: 150,
                easing: Easing.in(Easing.quad),
                useNativeDriver: true,
              }),
            ]),
            Animated.timing(leafHighlightTranslateY, {
              toValue: -4,
              duration: 300,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.sequence([
              Animated.timing(logoScaleAnim, {
                toValue: 1.03,
                duration: 150,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
              }),
              Animated.timing(logoScaleAnim, {
                toValue: 1,
                duration: 150,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }),
            ]),
          ]),
          // Stage 3: 700-1000 ms (300 ms wordmark reveal + glide to full logo)
          Animated.parallel([
            Animated.timing(logoTranslateXAnim, {
              toValue: 0,
              duration: 300,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(wordmarkMaskTranslateX, {
              toValue: wordmarkWidth,
              duration: 300,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(wordmarkMaskOpacity, {
              toValue: 0,
              duration: 260,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
          // Stage 4: 1000-1300 ms (300 ms tagline fade-in)
          Animated.parallel([
            Animated.timing(taglineOpacityAnim, {
              toValue: 1,
              duration: 300,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
            Animated.timing(taglineTranslateYAnim, {
              toValue: 0,
              duration: 300,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ]),
        ]);
        introSequence.start();

        // Subtle minimal green progress indicator near bottom
        loaderLoop = Animated.loop(
          Animated.sequence([
            Animated.timing(loaderProgressAnim, {
              toValue: 1,
              duration: 950,
              easing: Easing.inOut(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(loaderProgressAnim, {
              toValue: 0,
              duration: 950,
              easing: Easing.inOut(Easing.cubic),
              useNativeDriver: true,
            }),
          ])
        );
        loaderLoop.start();
      }

      // Stage 5: 1300-2500 ms Hold complete branding visible while init completes
      const minDelayPromise = new Promise<void>((resolve) => {
        scheduleTimeout(MIN_SPLASH_DURATION_MS, resolve);
      });

      const dbInitPromise = Promise.race([
        initLocalFoodDatabase().catch((err) => {
          console.warn('[BrandIntroScreen] Food DB init error:', err);
        }),
        new Promise<void>((resolve) => scheduleTimeout(DB_INIT_TIMEOUT_MS, resolve)),
      ]);

      const hydrationPromise = (async (): Promise<string> => {
        try {
          const result = await authActions.hydrate();
          if (result && result.isAuthenticated && result.token) {
            const targetRoute = '/(tabs)';

            refreshSessionInBackground(result.token, () => {
              if (isMounted && hasNavigatedRef.current) {
                router.replace('/welcome');
              }
            }).catch(() => {});

            return targetRoute;
          }
        } catch (err) {
          console.warn('[BrandIntroScreen] Cold start hydration error:', err);
        }
        return '/welcome';
      })();

      const authTimeoutPromise = new Promise<string>((resolve) => {
        scheduleTimeout(HYDRATION_TIMEOUT_MS, () => resolve('/welcome'));
      });

      const resolvedRoutePromise = Promise.race([
        hydrationPromise,
        authTimeoutPromise,
      ]);

      try {
        const [, , targetRoute] = await Promise.all([
          minDelayPromise,
          dbInitPromise,
          resolvedRoutePromise,
        ]);
        if (!isMounted || hasNavigatedRef.current) return;

        // Stage 6: 2500-2800 ms Smooth transition into destination screen
        if (reduceMotion) {
          hasNavigatedRef.current = true;
          router.replace(targetRoute as Parameters<typeof router.replace>[0]);
        } else {
          fadeOutAnim = Animated.timing(screenOpacityAnim, {
            toValue: 0,
            duration: FADE_OUT_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          });
          fadeOutAnim.start(() => {
            if (!isMounted || hasNavigatedRef.current) return;
            hasNavigatedRef.current = true;
            router.replace(targetRoute as Parameters<typeof router.replace>[0]);
          });
        }
      } catch {
        if (!isMounted || hasNavigatedRef.current) return;
        hasNavigatedRef.current = true;
        router.replace('/welcome');
      }
    };

    startLaunch();

    return () => {
      isMounted = false;
      timers.forEach((id) => clearTimeout(id));
      introSequence?.stop?.();
      loaderLoop?.stop?.();
      fadeOutAnim?.stop?.();
    };
  }, [
    router,
    wordmarkWidth,
    screenOpacityAnim,
    logoOpacityAnim,
    logoScaleAnim,
    logoTranslateXAnim,
    leafHighlightOpacity,
    leafHighlightTranslateY,
    wordmarkMaskOpacity,
    wordmarkMaskTranslateX,
    taglineOpacityAnim,
    taglineTranslateYAnim,
    loaderProgressAnim,
  ]);

  const indicatorTranslateX = loaderProgressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-22, 22],
  });

  return (
    <Animated.View style={[styles.container, { opacity: screenOpacityAnim }]}>
      <StatusBar style="dark" backgroundColor="#FCFDFC" />

      <View style={styles.centerStage}>
        <Animated.View
          style={[
            styles.logoStage,
            {
              width: logoWidth,
              height: logoHeight,
              opacity: logoOpacityAnim,
              transform: [
                { translateX: logoTranslateXAnim },
                { scale: logoScaleAnim },
              ],
            },
          ]}
        >
          <NutriBoothLogo width={logoWidth} />

          {/* Subtle leaf highlight veil for 400-700 ms negative-space sprout reveal */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.leafVeil,
              {
                left: Math.round(monogramWidth * 0.36),
                top: Math.round(logoHeight * 0.16),
                width: Math.round(monogramWidth * 0.36),
                height: Math.round(logoHeight * 0.56),
                opacity: leafHighlightOpacity,
                transform: [{ translateY: leafHighlightTranslateY }],
              },
            ]}
          />

          {/* Off-white curtain masking wordmark until 700-1000 ms reveal */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.wordmarkMask,
              {
                left: monogramWidth,
                width: wordmarkWidth + 4,
                height: logoHeight + 4,
                opacity: wordmarkMaskOpacity,
                transform: [{ translateX: wordmarkMaskTranslateX }],
              },
            ]}
          />
        </Animated.View>

        <Animated.Text
          style={[
            styles.taglineText,
            {
              opacity: taglineOpacityAnim,
              transform: [{ translateY: taglineTranslateYAnim }],
            },
          ]}
        >
          Eat Smart. Live Strong.
        </Animated.Text>
      </View>

      <Animated.View
        style={[
          styles.loaderWrap,
          {
            opacity: taglineOpacityAnim,
            paddingBottom: Math.max(insets.bottom, 24) + 16,
          },
        ]}
      >
        <View style={styles.loaderTrack}>
          <Animated.View
            style={[
              styles.loaderThumb,
              { transform: [{ translateX: indicatorTranslateX }] },
            ]}
          />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  logoStage: {
    position: 'relative',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leafVeil: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: '#FCFDFC',
  },
  wordmarkMask: {
    position: 'absolute',
    top: -2,
    backgroundColor: '#FCFDFC',
  },
  taglineText: {
    marginTop: 14,
    fontSize: 13,
    fontWeight: '600',
    color: '#4B5563',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  loaderWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderTrack: {
    width: 72,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#EAF4E3',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderThumb: {
    width: 28,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#2F7D16',
  },
});
