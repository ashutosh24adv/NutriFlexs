import React, { useEffect } from 'react';
import { StyleSheet, SafeAreaView, Platform, StatusBar as RNStatusBar } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Slot } from 'expo-router';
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

/**
 * Root Mobile App Layout
 * Strictly renders SafeAreaView, StatusBar, and Slot.
 * HeaderBand and FolderTabs are mounted strictly in the (order) and (track) sub-layouts,
 * keeping splash, welcome, auth, and onboarding screens clean.
 */
export default function RootLayout() {
  const { isAuthenticated, user } = useAuthStore();

  useEffect(() => {
    // Configure channels and register push token on launch and authentication state change
    registerForPushNotificationsAsync().catch((err) => {
      console.warn('[RootLayout] Push notification registration error:', err);
    });

    // Initialize 3,000+ item local SQLite food database in background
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
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" backgroundColor={colors.canvas} />
      <Slot />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.canvas, // Off-white #FCFDFC
    paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) : 0,
  },
});
