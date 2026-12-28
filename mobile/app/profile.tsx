import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ScreenHeader } from '../src/components/ui/ScreenHeader';
import { useThemeColors } from '../src/theme/colors';
import TrackProfileScreen from './(track)/profile';

/**
 * Unified Profile & Settings route opened from the header ProfileAvatar.
 * Reuses the full-featured TrackProfileScreen (subscriptions, orders, Health Connect,
 * notifications, privacy, and sign out).
 */
export default function UnifiedProfileScreen() {
  const themeColors = useThemeColors();

  return (
    <View style={[styles.container, { backgroundColor: themeColors.canvas }]}>
      <ScreenHeader title="Profile & Settings" />
      <TrackProfileScreen />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
