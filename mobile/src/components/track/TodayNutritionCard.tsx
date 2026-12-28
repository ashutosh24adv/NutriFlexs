import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { radii } from '../../theme/radii';

export interface MacroProgress {
  current: number;
  target: number;
}

export interface TodayNutritionCardProps {
  consumedCalories: number;
  targetCalories: number;
  remainingCalories: number;
  activeBurned: number;
  protein: MacroProgress;
  carbs: MacroProgress;
  fat: MacroProgress;
  streakDays?: number;
  isLoading?: boolean;
  onPressSetGoal?: () => void;
}

interface MacroItemRow {
  key: string;
  label: string;
  current: number;
  target: number;
  color: string;
  trackBg: string;
}

export const TodayNutritionCard: React.FC<TodayNutritionCardProps> = ({
  consumedCalories,
  targetCalories,
  remainingCalories,
  activeBurned,
  protein,
  carbs,
  fat,
  streakDays = 0,
  isLoading = false,
  onPressSetGoal,
}) => {
  const hasTarget = targetCalories > 0;
  const effectiveBudget = hasTarget ? targetCalories + activeBurned : 0;
  const progressRatio =
    effectiveBudget > 0
      ? Math.min(Math.max(consumedCalories / effectiveBudget, 0), 1)
      : 0;
  const isOverBudget = hasTarget && consumedCalories > effectiveBudget;

  const macroRows: MacroItemRow[] = [
    {
      key: 'protein',
      label: 'Protein',
      current: Math.round(protein.current),
      target: Math.round(protein.target),
      color: colors.primary,
      trackBg: colors.brandGreenLight,
    },
    {
      key: 'carbs',
      label: 'Carbs',
      current: Math.round(carbs.current),
      target: Math.round(carbs.target),
      color: '#F59E0B',
      trackBg: '#FEF3C7',
    },
    {
      key: 'fat',
      label: 'Fat',
      current: Math.round(fat.current),
      target: Math.round(fat.target),
      color: '#EA580C',
      trackBg: '#FFEDD5',
    },
  ];

  return (
    <View style={styles.card}>
      {/* Top Row: Label + Compact Streak (when > 0) or Loading */}
      <View style={styles.topRow}>
        <Text style={styles.sectionTitle}>Today&apos;s Nutrition</Text>

        {isLoading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : streakDays > 0 ? (
          <View style={styles.streakPill}>
            <Ionicons name="flame" size={12} color="#EA580C" />
            <Text style={styles.streakText}>{streakDays}d streak</Text>
          </View>
        ) : null}
      </View>

      {/* Calorie Hero Readout */}
      {hasTarget ? (
        <View style={styles.calorieHeader}>
          <View style={styles.remainingRow}>
            <Text style={[styles.remainingNum, isOverBudget && styles.overText]}>
              {remainingCalories.toLocaleString()}
            </Text>
            <Text style={styles.remainingUnit}> kcal left</Text>
          </View>
          <Text style={styles.eatenSummary}>
            {Math.round(consumedCalories).toLocaleString()} eaten of{' '}
            {Math.round(targetCalories).toLocaleString()} kcal
            {activeBurned > 0 ? ` (+${Math.round(activeBurned)} burned)` : ''}
          </Text>
        </View>
      ) : (
        <View style={styles.noTargetRow}>
          <View>
            <Text style={styles.remainingNum}>
              {Math.round(consumedCalories).toLocaleString()}
              <Text style={styles.remainingUnit}> kcal eaten</Text>
            </Text>
            <Text style={styles.eatenSummary}>
              No daily calorie target configured yet
            </Text>
          </View>
          {onPressSetGoal && (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={onPressSetGoal}
              style={styles.setGoalBtn}
            >
              <Text style={styles.setGoalText}>Set Goal</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Clean Calorie Progress Bar */}
      <View style={styles.calBarTrack}>
        <View
          style={[
            styles.calBarFill,
            {
              width: `${Math.round(progressRatio * 100)}%`,
              backgroundColor: isOverBudget ? colors.status.error : colors.primary,
            },
          ]}
        />
      </View>

      {/* Divider */}
      <View style={styles.divider} />

      {/* 3-Column Compact Macronutrient Summary */}
      <View style={styles.macroGrid}>
        {macroRows.map((m) => {
          const pct =
            m.target > 0
              ? Math.min(Math.max(m.current / m.target, 0), 1)
              : 0;
          return (
            <View key={m.key} style={styles.macroCol}>
              <Text style={styles.macroLabel}>{m.label}</Text>
              <Text style={styles.macroValue}>
                {m.current}
                <Text style={styles.macroTarget}>
                  {m.target > 0 ? `/${m.target}g` : 'g'}
                </Text>
              </Text>
              <View style={[styles.macroTrack, { backgroundColor: m.trackBg }]}>
                <View
                  style={[
                    styles.macroFill,
                    {
                      width: `${Math.round(pct * 100)}%`,
                      backgroundColor: m.color,
                    },
                  ]}
                />
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderRadius: radii.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  streakText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C2410C',
    marginLeft: 3,
  },
  calorieHeader: {
    marginBottom: 10,
  },
  remainingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  remainingNum: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text.primary,
    letterSpacing: -0.5,
  },
  overText: {
    color: colors.status.error,
  },
  remainingUnit: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.secondary,
  },
  eatenSummary: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 2,
  },
  noTargetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  setGoalBtn: {
    backgroundColor: colors.brandGreenLight,
    borderRadius: radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  setGoalText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDeep,
  },
  calBarTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.brandGreenLight,
    overflow: 'hidden',
  },
  calBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 14,
  },
  macroGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  macroCol: {
    flex: 1,
  },
  macroLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text.secondary,
    marginBottom: 2,
  },
  macroValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text.primary,
    marginBottom: 6,
  },
  macroTarget: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text.muted,
  },
  macroTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  macroFill: {
    height: '100%',
    borderRadius: 3,
  },
});
