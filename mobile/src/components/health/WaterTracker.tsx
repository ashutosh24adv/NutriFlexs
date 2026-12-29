import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { typography } from '../../theme/typography';
import { radii } from '../../theme/radii';
import { ProgressBar } from '../ui/ProgressBar';
import { getAuthToken } from '../../services/apiClient';
import { getLocalDateString } from '../../utils/date';
import { getCandidateApiUrls } from '../../config/api';

export interface WaterTrackerProps {
  currentMl?: number;
  goalMl?: number;
  onLogWater?: (amountMl: number) => void;
  onAddWater?: (amountMl: number) => void | Promise<void>;
  onSetGoal?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * WaterTracker - Sleek, compact daily hydration widget inspired by HealthifyMe.
 * Specification:
 * - Compact height card (~90-110px).
 * - Header: Soft blue droplet icon circle + "Water Intake" title + "Daily Hydration" subtitle + Percentage badge pill.
 * - Middle: "0 / 3,000 ml" bold readout + "3,000 ml left" muted + continuous 6px rounded progress bar (#E0F2FE track, #0369A1 fill).
 * - Bottom: Two clean 1-tap quick add buttons side by side: "+ 250 ml (Glass)" & "+ 500 ml (Bottle)".
 * - Strictly preserves all props and standalone backend persistence logic.
 */
export const WaterTracker: React.FC<WaterTrackerProps> = ({
  currentMl = 0,
  goalMl = 0,
  onLogWater,
  onAddWater,
  onSetGoal,
  style,
}) => {
  const [saving, setSaving] = useState(false);
  const [consumedMl, setConsumedMl] = useState(currentMl);

  useEffect(() => {
    setConsumedMl(currentMl);
  }, [currentMl]);

  const handleAdd = async (amount: number) => {
    if (saving) return;
    const nextVal = Math.max(0, consumedMl + amount);
    setConsumedMl(nextVal);

    // If a parent handler is provided, delegate to it and DO NOT send a duplicate HTTP request
    if (onAddWater) {
      setSaving(true);
      try {
        await onAddWater(amount);
      } finally {
        setSaving(false);
      }
      return;
    }
    if (onLogWater) {
      onLogWater(amount);
      return;
    }

    // Direct server persistence with Bearer token only if standalone (no parent handler)
    try {
      const token = await getAuthToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const todayStr = getLocalDateString();
      const urls = getCandidateApiUrls('/api/mobile/nutrition/water');
      for (const u of urls) {
        try {
          const res = await fetch(u, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              date: todayStr,
              amountMl: amount,
              waterMl: nextVal,
            }),
          });
          if (res.ok) break;
        } catch {}
      }
    } catch (e) {
      console.warn('[WaterTracker] Backend water sync error:', e);
    }
  };

  const hasGoal = Number.isFinite(goalMl) && goalMl > 0;
  const progressPercent = hasGoal ? (consumedMl / goalMl) * 100 : 0;
  const remainingMl = Math.max(0, goalMl - consumedMl);

  return (
    <View style={[styles.card, style]}>
      {/* Top Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.iconCircle}>
            <Ionicons name="water" size={15} color="#0369A1" />
          </View>
          <View style={styles.titleContainer}>
            <Text style={styles.cardTitle}>Water Intake</Text>
            <Text style={styles.cardSubtitle}>Daily Hydration</Text>
          </View>
        </View>

        {hasGoal ? (
          <View style={styles.percentBadge}>
            <Text style={styles.percentText}>{Math.round(progressPercent)}%</Text>
          </View>
        ) : onSetGoal ? (
          <TouchableOpacity accessibilityRole="button" onPress={onSetGoal} hitSlop={10}>
            <Text style={styles.quickAddText}>Set daily goal</Text>
          </TouchableOpacity>
        ) : (
          <Text style={styles.remainingText}>No daily goal set</Text>
        )}
      </View>

      <View style={styles.readoutRow}>
        <Text accessibilityLiveRegion="polite" style={styles.currentText}>
          {consumedMl.toLocaleString()}
          <Text style={styles.goalText}>{hasGoal ? ` / ${goalMl.toLocaleString()} ml` : ' ml'}</Text>
        </Text>
        {hasGoal && (
          <Text style={styles.remainingText}>
            {remainingMl > 0 ? `${remainingMl.toLocaleString()} ml left` : 'Goal achieved! 🎉'}
          </Text>
        )}
      </View>

      {hasGoal && (
        <ProgressBar
          progress={progressPercent}
          height={6}
          color="#0369A1"
          trackColor="#E0F2FE"
          style={{ marginBottom: 10 }}
        />
      )}

      <View style={styles.quickAddRow}>
        {consumedMl >= 250 && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Remove 250 millilitres of water"
            disabled={saving}
            onPress={() => handleAdd(-250)}
            style={styles.quickAddBtn}
          >
            <Text style={styles.quickAddText}>− 250 ml</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          disabled={saving}
          activeOpacity={0.7}
          onPress={() => handleAdd(250)}
          style={styles.quickAddBtn}
        >
          <Ionicons name="water-outline" size={14} color="#0369A1" style={styles.btnIcon} />
          <Text style={styles.quickAddText}>
            + 250 ml <Text style={styles.quickAddSubtext}>(Glass)</Text>
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          disabled={saving}
          activeOpacity={0.7}
          onPress={() => handleAdd(500)}
          style={styles.quickAddBtn}
        >
          <Ionicons name="water" size={14} color="#0369A1" style={styles.btnIcon} />
          <Text style={styles.quickAddText}>
            + 500 ml <Text style={styles.quickAddSubtext}>(Bottle)</Text>
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default WaterTracker;

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingVertical: 12,
    paddingHorizontal: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: radii.round,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleContainer: {
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#111111',
    letterSpacing: -0.2,
    lineHeight: 18,
  },
  cardSubtitle: {
    fontSize: 11,
    fontWeight: typography.weights.medium,
    color: '#64748B',
    lineHeight: 14,
  },
  percentBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  percentText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: '#0369A1',
  },
  readoutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 6,
  },
  readoutLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  currentText: {
    fontSize: 16,
    fontWeight: typography.weights.bold,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  goalText: {
    fontSize: 13,
    fontWeight: typography.weights.medium,
    color: '#64748B',
  },
  remainingText: {
    fontSize: 12,
    fontWeight: typography.weights.medium,
    color: '#64748B',
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: '#E0F2FE',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#0369A1',
    borderRadius: 3,
  },
  quickAddRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickAddBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 10,
    minHeight: 48,
    paddingVertical: 7,
    paddingHorizontal: 4,
  },
  btnIcon: {
    marginRight: 5,
  },
  quickAddText: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: '#0369A1',
    flexShrink: 1,
    letterSpacing: -0.1,
  },
  quickAddSubtext: {
    fontSize: 11,
    fontWeight: typography.weights.regular,
    color: '#0369A1',
  },
});
