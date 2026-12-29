import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CalendarCheck, Check } from 'lucide-react-native';
import type { SevenDayCheckInItem } from '../../services/rewardsService';

interface DailyCheckInCardProps {
  checkedInToday: boolean;
  pointsToday: number;
  sevenDayHistory: SevenDayCheckInItem[];
  checkingIn: boolean;
  onDailyCheckIn: () => void;
}

/**
 * Compact 7-day check-in tracker with a single check-in CTA and subtle
 * server-confirmed completion animation.
 */
export const DailyCheckInCard: React.FC<DailyCheckInCardProps> = React.memo(
  ({ checkedInToday, pointsToday, sevenDayHistory, checkingIn, onDailyCheckIn }) => {
    const scaleAnim = useRef(new Animated.Value(1)).current;
    const prevCheckedIn = useRef(checkedInToday);

    useEffect(() => {
      if (!prevCheckedIn.current && checkedInToday) {
        Animated.sequence([
          Animated.spring(scaleAnim, {
            toValue: 1.03,
            useNativeDriver: true,
            friction: 5,
            tension: 180,
          }),
          Animated.spring(scaleAnim, {
            toValue: 1,
            useNativeDriver: true,
            friction: 6,
            tension: 140,
          }),
        ]).start();
      }
      prevCheckedIn.current = checkedInToday;
    }, [checkedInToday, scaleAnim]);

    const completedDays = sevenDayHistory.filter((day) => day.checkedIn).length;

    return (
      <Animated.View style={[styles.card, { transform: [{ scale: scaleAnim }] }]}>
        <View style={styles.headerRow}>
          <View style={styles.titleRow}>
            <View style={styles.iconBox}>
              <CalendarCheck size={16} color="#24630F" />
            </View>
            <View>
              <Text style={styles.title}>Daily Check-In</Text>
              <Text style={styles.subtitle}>
                {checkedInToday
                  ? `${completedDays}/7 days this week • Checked in today`
                  : `Claim +${pointsToday} FP for checking in today`}
              </Text>
            </View>
          </View>

          {checkedInToday ? (
            <View style={styles.claimedPill}>
              <Check size={13} color="#24630F" strokeWidth={2.5} />
              <Text style={styles.claimedText}>Claimed</Text>
            </View>
          ) : (
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.85}
              accessibilityState={{ disabled: checkingIn, busy: checkingIn }}
              disabled={checkingIn}
              onPress={onDailyCheckIn}
              style={[styles.checkInBtn, checkingIn && styles.btnDisabled]}
            >
              {checkingIn ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.checkInBtnText}>Check In +{pointsToday}</Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.daysRow}>
          {sevenDayHistory.map((day) => {
            const isDone = day.checkedIn;
            const isToday = day.isToday;
            return (
              <View key={day.dateKey} style={styles.dayCol}>
                <View
                  style={[
                    styles.dayCircle,
                    isDone && styles.dayCircleDone,
                    !isDone && isToday && styles.dayCircleToday,
                  ]}
                >
                  {isDone ? (
                    <Check size={13} color="#FFFFFF" strokeWidth={2.6} />
                  ) : (
                    <Text
                      style={[
                        styles.dayPts,
                        isToday && styles.dayPtsToday,
                      ]}
                    >
                      +{pointsToday}
                    </Text>
                  )}
                </View>
                <Text
                  style={[
                    styles.dayLabel,
                    isToday && styles.dayLabelToday,
                  ]}
                >
                  {day.isToday ? 'Today' : day.label}
                </Text>
              </View>
            );
          })}
        </View>
      </Animated.View>
    );
  }
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 14,
    marginBottom: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
  },
  subtitle: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 1,
  },
  checkInBtn: {
    backgroundColor: '#2F7D16',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnDisabled: {
    opacity: 0.65,
  },
  checkInBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  claimedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF4E3',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  claimedText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
  daysRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
  },
  dayCol: {
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  dayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F7EE',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCircleDone: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  dayCircleToday: {
    borderColor: '#2F7D16',
    borderWidth: 1.5,
    backgroundColor: '#EAF4E3',
  },
  dayPts: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4B5563',
  },
  dayPtsToday: {
    color: '#24630F',
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4B5563',
  },
  dayLabelToday: {
    color: '#24630F',
    fontWeight: '700',
  },
});
