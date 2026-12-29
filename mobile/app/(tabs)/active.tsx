import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useThemeColors } from '../../src/theme/colors';
import ActivityScreen from '../(track)/activity';

/**
 * NutriBooth Active module wrapper:
 * Displays 7-day real Health Connect chart, reuses ActivityScreen (Health Connect,
 * steps, workouts), and integrates contextual fitness coaching.
 */
export default function ActiveTabScreen() {
  const router = useRouter();
  const themeColors = useThemeColors();

  return (
    <View style={[styles.container, { backgroundColor: themeColors.canvas }]}>
      <ActivityScreen />

      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.88}
        onPress={() => router.push('/coach')}
        accessibilityLabel="Open NutriBooth Fitness AI Coach"
        style={[
          styles.coachPill,
          {
            backgroundColor: themeColors.primary,
          },
        ]}
      >
        <Sparkles size={15} color={themeColors.text.inverse} />
        <Text style={[styles.coachPillText, { color: themeColors.text.inverse }]}>Fitness Coach</Text>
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
