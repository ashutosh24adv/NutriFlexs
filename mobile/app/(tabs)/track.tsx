import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useThemeColors } from '../../src/theme/colors';
import TrackTodayScreen from '../(track)/index';

/**
 * NutriBooth Track module wrapper:
 * Reuses TrackTodayScreen and integrates contextual AI nutrition coaching.
 */
export default function TrackTabScreen() {
  const router = useRouter();
  const themeColors = useThemeColors();

  return (
    <View style={[styles.container, { backgroundColor: themeColors.canvas }]}>
      <TrackTodayScreen />

      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.88}
        onPress={() => router.push('/coach')}
        accessibilityLabel="Open NutriBooth Nutrition AI Coach"
        style={[
          styles.coachPill,
          {
            backgroundColor: themeColors.primary,
          },
        ]}
      >
        <Sparkles size={15} color={themeColors.text.inverse} />
        <Text style={[styles.coachPillText, { color: themeColors.text.inverse }]}>Nutrition AI</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  coachPill: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    zIndex: 20,
    minHeight: 48,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
  },
  coachPillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
