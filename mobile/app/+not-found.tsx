import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../src/store/useAuthStore';
import { colors } from '../src/theme/colors';

/**
 * Graceful catch-all route for unmatched deep links or stale navigation paths.
 * Routes authenticated users to their last active mode and guests to /welcome.
 */
export default function NotFoundScreen() {
  const router = useRouter();
  const { isAuthenticated, token, user, lastMode, isLoading } = useAuthStore();

  const isAuthed = Boolean(isAuthenticated && token && user && !user.isGuest);
  const destination = isAuthed
    ? lastMode === 'order'
      ? '/(order)'
      : '/(track)'
    : '/welcome';

  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => {
      router.replace(destination as any);
    }, 150);
    return () => clearTimeout(timer);
  }, [destination, isLoading, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="small" color={colors.primary} style={styles.spinner} />
      <Text style={styles.title}>Redirecting you back to NutriBooth</Text>
      <Text style={styles.subtitle}>
        The page you opened is unavailable or has moved.
      </Text>
      <TouchableOpacity
        accessibilityRole="button"
        style={styles.button}
        onPress={() => router.replace(destination as any)}
        activeOpacity={0.85}
      >
        <Text style={styles.buttonText}>Continue</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  spinner: {
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    color: colors.text.secondary,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 19,
  },
  button: {
    backgroundColor: colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 20,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
