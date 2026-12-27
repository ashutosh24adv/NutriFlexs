import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { radii } from '../../theme/radii';

export interface ActivitySummaryCardProps {
  connected: boolean;
  steps?: number | null;
  activeBurned?: number | null;
  workoutsCount?: number | null;
  sourceName?: string | null;
  onPress: () => void;
}

export const ActivitySummaryCard: React.FC<ActivitySummaryCardProps> = ({
  connected,
  steps,
  activeBurned,
  workoutsCount,
  sourceName,
  onPress,
}) => {
  const hasSteps = typeof steps === 'number' && steps > 0;
  const hasBurned = typeof activeBurned === 'number' && activeBurned > 0;
  const hasWorkouts = typeof workoutsCount === 'number' && workoutsCount > 0;
  const hasAnyMetric = hasSteps || hasBurned || hasWorkouts;

  if (!connected) {
    return (
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={onPress}
        style={styles.connectCard}
      >
        <View style={styles.connectLeft}>
          <View style={styles.iconCircle}>
            <Ionicons name="fitness-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.connectTextCol}>
            <Text style={styles.connectTitle}>Connect Health Connect</Text>
            <Text style={styles.connectSub}>
              Sync steps, active calories & workouts
            </Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={17} color={colors.text.muted} />
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      style={styles.card}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Ionicons name="fitness-outline" size={15} color={colors.primary} />
          <Text style={styles.headerTitle}>Daily Activity</Text>
        </View>
        <View style={styles.headerRight}>
          <Text style={styles.sourceText}>
            {sourceName || 'Health Connect'}
          </Text>
          <Ionicons name="chevron-forward" size={14} color={colors.text.muted} />
        </View>
      </View>

      {hasAnyMetric ? (
        <View style={styles.metricsRow}>
          {hasSteps && (
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>{steps!.toLocaleString()}</Text>
              <Text style={styles.metricLbl}>Steps</Text>
            </View>
          )}
          {hasBurned && (
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>
                {Math.round(activeBurned!).toLocaleString()} kcal
              </Text>
              <Text style={styles.metricLbl}>Active Burn</Text>
            </View>
          )}
          {hasWorkouts && (
            <View style={styles.metricItem}>
              <Text style={styles.metricVal}>{workoutsCount}</Text>
              <Text style={styles.metricLbl}>
                {workoutsCount === 1 ? 'Workout' : 'Workouts'}
              </Text>
            </View>
          )}
        </View>
      ) : (
        <Text style={styles.emptyText}>
          Connected • No activity recorded yet today
        </Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  connectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  connectLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 8,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.brandGreenLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  connectTextCol: {
    flex: 1,
  },
  connectTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: colors.text.primary,
  },
  connectSub: {
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: 1,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
    marginLeft: 6,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sourceText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: colors.text.muted,
    marginRight: 2,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 18,
  },
  metricItem: {
    minWidth: 72,
  },
  metricVal: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text.primary,
  },
  metricLbl: {
    fontSize: 11.5,
    color: colors.text.muted,
    marginTop: 1,
  },
  emptyText: {
    fontSize: 12.5,
    color: colors.text.muted,
  },
});
