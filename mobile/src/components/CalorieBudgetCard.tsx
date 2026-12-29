import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { radii } from '../theme/radii';

export interface CalorieBudgetCardProps {
  consumedCalories?: number;
  consumed?: number;
  activeBurned?: number;
  burnCalories?: number;
  targetCalories?: number;
  target?: number;
  remaining?: number;
  streakDays?: number;
  onPress?: () => void;
}

/**
 * CalorieBudgetCard - Hero circular progress ring for NutriFlex Health mode.
 * Specification:
 * - Solid #2F7D16 forest green stroke on #E5E7E2 track using react-native-svg (strokeLinecap="round").
 * - Center readout: Bold kcal left.
 * - Flanked on left by consumed calories and on right by target calories.
 * - Flat colors, off-white canvas and clean white card with 1px border.
 */
export const CalorieBudgetCard: React.FC<CalorieBudgetCardProps> = ({
  consumedCalories,
  consumed,
  activeBurned,
  burnCalories,
  targetCalories,
  target,
  remaining: remainingProp,
  streakDays = 0,
  onPress,
}) => {
  const finalConsumed = consumedCalories ?? consumed ?? 0;
  const finalActiveBurned = activeBurned ?? burnCalories ?? 0;
  const finalTarget = targetCalories ?? target ?? 0;
  const hasTarget = finalTarget > 0;
  const overBudget = hasTarget && finalConsumed > finalTarget + finalActiveBurned;
  const finalRemaining =
    remainingProp !== undefined
      ? (hasTarget ? remainingProp : 0)
      : (hasTarget ? Math.max(0, finalTarget - finalConsumed + finalActiveBurned) : 0);

  // SVG Ring dimensions
  const size = 156;
  const strokeWidth = 14;
  const center = size / 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  // Fraction consumed (0 to 1)
  const progress = finalTarget > 0 ? Math.min(Math.max(finalConsumed / finalTarget, 0), 1) : 0;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: !onPress }}
      activeOpacity={onPress ? 0.85 : 1}
      onPress={onPress}
      disabled={!onPress}
      style={styles.card}
    >
      {/* Top Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleWithDot}>
          <View style={styles.activeDot} />
          <Text style={styles.cardTitle}>Daily Calorie Budget</Text>
        </View>
        <View style={styles.headerRightGroup}>
          {streakDays > 0 && (
            <View style={styles.streakPill}>
              <Text style={styles.streakText}>🔥 {streakDays}d streak</Text>
            </View>
          )}
          <View style={[styles.onTrackPill, overBudget && { backgroundColor: '#FDE9E5' }]}>
            <Text style={[styles.onTrackText, overBudget && { color: '#962E1D' }]}>
              {!hasTarget
                ? 'Set Goals'
                : finalConsumed === 0
                ? 'Ready to Log'
                : finalConsumed <= finalTarget + finalActiveBurned
                ? 'On Track'
                : 'Over Budget'}
            </Text>
          </View>
        </View>
      </View>

      {/* Hero Circular Ring Flanked by Consumed and Target */}
      <View style={styles.heroRow}>
        {/* Left Flank: Consumed */}
        <View style={styles.flankCol}>
          <Text style={styles.flankLabel}>Consumed</Text>
          <Text style={styles.flankValue}>{finalConsumed.toLocaleString()}</Text>
          <Text style={styles.flankUnit}>kcal</Text>
        </View>

        {/* Center Circular Progress Ring */}
        <View style={styles.ringContainer}>
          <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
            {/* Background Track (#E5E7E2) */}
            <Circle
              cx={center}
              cy={center}
              r={radius}
              stroke="#EAF4E3"
              strokeWidth={strokeWidth}
              fill="none"
            />
            {/* Progress Arc (#2F7D16 NutriBooth Green) */}
            <Circle
              cx={center}
              cy={center}
              r={radius}
              stroke="#2F7D16"
              strokeWidth={strokeWidth}
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>

          {/* Center Readout */}
          <View style={styles.centerReadout}>
            <Text style={styles.centerNumber}>{hasTarget ? finalRemaining.toLocaleString() : '--'}</Text>
            <Text style={styles.centerLabel}>{hasTarget ? 'kcal left' : 'no goal set'}</Text>
          </View>
        </View>

        {/* Right Flank: Target */}
        <View style={styles.flankCol}>
          <Text style={styles.flankLabel}>Target</Text>
          <Text style={styles.flankValue}>{hasTarget ? finalTarget.toLocaleString() : '--'}</Text>
          {hasTarget && <Text style={styles.flankUnit}>kcal</Text>}
        </View>
      </View>

      {/* Refined Quiet Subtext Footer */}
      <View style={styles.footerFormula}>
        {hasTarget ? (
          <Text style={styles.formulaEquation}>
            Base budget: <Text style={styles.formulaBold}>{finalTarget.toLocaleString()} kcal</Text>
            {'  •  '}
            <Text style={styles.formulaBold}>
              {finalActiveBurned > 0 ? `${finalActiveBurned.toLocaleString()} kcal` : '0'}
            </Text>{' '}
            burned
          </Text>
        ) : (
          <Text style={styles.formulaEquation}>
            Set daily targets in Profile to compute personalized budget
          </Text>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  titleWithDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: radii.round,
    backgroundColor: '#2F7D16',
  },
  cardTitle: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: '#111111',
    letterSpacing: -0.2,
  },
  headerRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  streakPill: {
    backgroundColor: '#FFEDD5',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  streakText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: '#EA580C',
  },
  onTrackPill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  onTrackText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: '#24630F',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  flankCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  flankLabel: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: typography.weights.medium,
    marginBottom: 4,
  },
  flankValue: {
    fontSize: 20,
    fontWeight: typography.weights.bold,
    color: '#111111',
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  flankUnit: {
    fontSize: 11,
    color: '#606D7B',
    fontWeight: typography.weights.medium,
    marginTop: 2,
  },
  ringContainer: {
    width: 156,
    height: 156,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  centerReadout: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerNumber: {
    fontSize: 28,
    fontWeight: typography.weights.bold,
    color: '#111111',
    letterSpacing: -0.5,
  },
  centerLabel: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: '#6B7280',
    marginTop: 2,
  },
  footerFormula: {
    marginTop: spacing.md,
    paddingTop: spacing.sm + 4,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  formulaEquation: {
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
    letterSpacing: -0.1,
  },
  formulaBold: {
    fontWeight: typography.weights.semiBold,
    color: '#374151',
  },
  formulaHighlight: {
    fontWeight: typography.weights.bold,
    color: '#2F7D16',
  },
});
