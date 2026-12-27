import React, { useEffect, useRef } from 'react';
import * as ReactNative from 'react-native';
const {
  View,
  Text,
  StyleSheet,
  Platform,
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

const MIN_SPLASH_DURATION_MS = 2000;
const FADE_OUT_DURATION_MS = 350;
const HYDRATION_TIMEOUT_MS = 4500;
const DB_INIT_TIMEOUT_MS = 2500;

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

  const screenWidth = Dimensions.get('window')?.width || 390;
  const logoWidth = Math.min(Math.round(screenWidth * 0.74), 320);

  const screenOpacityAnim = useRef(new Animated.Value(1)).current;
  const logoOpacityAnim = useRef(new Animated.Value(0)).current;
  const logoScaleAnim = useRef(new Animated.Value(0.92)).current;
  const taglineOpacityAnim = useRef(new Animated.Value(0)).current;
  const loaderProgressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let isMounted = true;
    let loaderLoop: any = null;
    let introSequence: any = null;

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
        taglineOpacityAnim.setValue(1);
        loaderProgressAnim.setValue(0.5);
      } else {
        // 0-400ms: Smooth logo reveal (opacity 0->1, scale 0.92->1)
        // 400-700ms: Subtle tagline reveal
        introSequence = Animated.sequence([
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
          Animated.timing(taglineOpacityAnim, {
            toValue: 1,
            duration: 300,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]);
        introSequence.start();

        // Minimal green animated loading bar near bottom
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

      // 700-2000ms: Hold branding visible while hydration & DB init run
      const minDelayPromise = new Promise<void>((resolve) => {
        setTimeout(resolve, MIN_SPLASH_DURATION_MS);
      });

      const dbInitPromise = Promise.race([
        initLocalFoodDatabase().catch((err) => {
          console.warn('[BrandIntroScreen] Food DB init error:', err);
        }),
        new Promise<void>((resolve) => setTimeout(resolve, DB_INIT_TIMEOUT_MS)),
      ]);

      const hydrationPromise = (async (): Promise<string> => {
        try {
          const result = await authActions.hydrate();
          if (result && result.isAuthenticated && result.token) {
            const rawMode = (result.lastMode || '').toLowerCase();
            const targetRoute =
              rawMode === 'order' || rawMode === '/(order)' ? '/(order)' : '/(track)';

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
        setTimeout(() => resolve('/welcome'), HYDRATION_TIMEOUT_MS);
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

        // 2000-2350ms: Smooth fade-out into destination screen
        if (reduceMotion) {
          hasNavigatedRef.current = true;
          router.replace(targetRoute as Parameters<typeof router.replace>[0]);
        } else {
          Animated.timing(screenOpacityAnim, {
            toValue: 0,
            duration: FADE_OUT_DURATION_MS,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start(() => {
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
      introSequence?.stop?.();
      loaderLoop?.stop?.();
    };
  }, [
    router,
    screenOpacityAnim,
    logoOpacityAnim,
    logoScaleAnim,
    taglineOpacityAnim,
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
          style={{
            opacity: logoOpacityAnim,
            transform: [{ scale: logoScaleAnim }],
          }}
        >
          <NutriBoothLogo width={logoWidth} />
        </Animated.View>

        <Animated.Text
          style={[styles.taglineText, { opacity: taglineOpacityAnim }]}
        >
          Real Food. Real Fuel.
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
