import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Slot, useSegments } from 'expo-router';
import { colors } from '../src/theme/colors';
import { registerForPushNotificationsAsync } from '../src/services/notifications';
import { useAuthStore } from '../src/store/useAuthStore';
import { initLocalFoodDatabase } from '../src/services/localFoodDb';

import { diaryActions } from '../src/store/diaryStore';
import {
  refreshPendingCountsForCurrentUser,
  startMealSyncLifecycle,
  syncPendingMeals,
} from '../src/services/mealSyncService';

function RootShell() {
  const { isAuthenticated, user } = useAuthStore();
  const segments = useSegments();
  const insets = useSafeAreaInsets();

  const firstSegment = String(segments?.[0] || '');
  const isDualModeShell = firstSegment === '(track)' || firstSegment === '(order)';
  const handlesOwnSafeArea =
    isDualModeShell ||
    firstSegment === 'welcome' ||
    firstSegment === 'index' ||
    firstSegment === '';

  useEffect(() => {
    if (process.env.EXPO_PUBLIC_LOCAL_QA === '1') {
      require('../src/services/qaNativeChecks').runNativeChecks();
    } else registerForPushNotificationsAsync().catch((err) => {
      console.warn('[RootLayout] Push notification registration error:', err);
    });

    initLocalFoodDatabase().catch((err) => {
      console.warn('[RootLayout] Food DB init error:', err);
    });
  }, [isAuthenticated]);

  useEffect(() => {
    const stopSyncLifecycle = startMealSyncLifecycle();
    return stopSyncLifecycle;
  }, []);

  useEffect(() => {
    if (isAuthenticated && user?.id && !user.isGuest) {
      diaryActions.hydrateForUser(user.id).catch(() => {});
      refreshPendingCountsForCurrentUser().catch(() => {});
      syncPendingMeals({ forceResetBackoff: true }).catch(() => {});
    } else {
      // Clear in-memory diary on logout without deleting persisted SQLite pending records
      diaryActions.clearInMemory();
      refreshPendingCountsForCurrentUser().catch(() => {});
    }
  }, [isAuthenticated, user?.id, user?.isGuest]);

  return (
    <View
      style={[
        styles.shell,
        {
          backgroundColor: isDualModeShell ? '#2F7D16' : colors.canvas,
          paddingTop: handlesOwnSafeArea ? 0 : insets.top,
        },
      ]}
    >
      {!isDualModeShell && (
        <StatusBar style="dark" backgroundColor={colors.canvas} />
      )}
      <Slot />
    </View>
  );
}

/**
 * Root Mobile App Layout
 * Wraps the entire router tree in SafeAreaProvider and applies top safe-area insets
 * only for standalone routes that do not manage their own header/safe-area container.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <RootShell />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
});
