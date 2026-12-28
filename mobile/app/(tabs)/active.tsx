import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useThemeColors } from '../../src/theme/colors';
import { useHealthSync } from '../../src/hooks/useHealthSync';
import { ActivityChart } from '../../src/components/ui/ActivityChart';
import ActivityScreen from '../(track)/activity';

/**
 * NutriBooth Active module wrapper:
 * Displays 7-day real Health Connect chart, reuses ActivityScreen (Health Connect,
 * steps, workouts), and integrates contextual fitness coaching.
 */
export default function ActiveTabScreen() {
  const router = useRouter();
  const themeColors = useThemeColors();
  const { history7Days, hasPermissions } = useHealthSync();

  return (
    <View style={[styles.container, { backgroundColor: themeColors.canvas }]}>
      <ActivityChart history7Days={history7Days} hasPermissions={hasPermissions} />
      <ActivityScreen />

      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => router.push('/(track)/coach')}
        accessibilityLabel="Open NutriBooth Fitness AI Coach"
        style={[
          styles.coachPill,
          {
            backgroundColor: themeColors.primary,
          },
        ]}
      >
        <Sparkles size={15} color="#A6D86E" />
        <Text style={styles.coachPillText}>Fitness Coach</Text>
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
