import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import {
  CalendarCheck,
  Utensils,
  Droplets,
  ShoppingBag,
  CheckCircle2,
  Sparkles,
} from 'lucide-react-native';
import type {
  RewardRuleItem,
  SevenDayCheckInItem,
} from '../../services/rewardsService';

interface EarnPointsSectionProps {
  checkedInToday: boolean;
  sevenDayHistory: SevenDayCheckInItem[];
  activities: {
    dailyCheckInCompleted: boolean;
    mealLoggingCompleted: boolean;
    waterGoalCompleted: boolean;
    todayFoodCount: number;
    totalWaterMl: number;
    waterGoalMl: number;
  };
  rules: RewardRuleItem[];
  checkingIn: boolean;
  onDailyCheckIn: () => void;
}

function getRuleIcon(activityType: string) {
  switch (activityType) {
    case 'DAILY_CHECK_IN':
      return CalendarCheck;
    case 'MEAL_LOGGING':
      return Utensils;
    case 'WATER_GOAL':
      return Droplets;
    case 'FOOD_PURCHASE':
      return ShoppingBag;
    default:
      return Sparkles;
  }
}

export const EarnPointsSection: React.FC<EarnPointsSectionProps> = React.memo(
  ({
    checkedInToday,
    sevenDayHistory,
    activities,
    rules,
    checkingIn,
    onDailyCheckIn,
  }) => {
    const checkInRule = rules.find((r) => r.activityType === 'DAILY_CHECK_IN');
    const checkInPoints = checkInRule?.points ?? 5;

    const getActivityMeta = (rule: RewardRuleItem) => {
      if (rule.activityType === 'DAILY_CHECK_IN') {
        return {
          completed: activities.dailyCheckInCompleted,
          statusText: activities.dailyCheckInCompleted ? 'Completed today' : 'Ready to claim',
          pointsLabel: `+${rule.points} FP`,
        };
      }
      if (rule.activityType === 'MEAL_LOGGING') {
        return {
          completed: activities.mealLoggingCompleted,
          statusText: activities.mealLoggingCompleted
            ? `Completed (${activities.todayFoodCount} meal${activities.todayFoodCount === 1 ? '' : 's'} logged)`
            : 'Log a meal in Track tab',
          pointsLabel: `+${rule.points} FP`,
        };
      }
      if (rule.activityType === 'WATER_GOAL') {
        return {
          completed: activities.waterGoalCompleted,
          statusText: activities.waterGoalCompleted
            ? `Goal reached (${activities.totalWaterMl}/${activities.waterGoalMl} ml)`
            : `${activities.totalWaterMl}/${activities.waterGoalMl} ml today`,
          pointsLabel: `+${rule.points} FP`,
        };
      }
      if (rule.activityType === 'FOOD_PURCHASE') {
        const perRupee = rule.rupeesPerPoint || 10;
        return {
          completed: false,
          statusText: 'Auto-credited on paid kiosk orders',
          pointsLabel: `+${rule.points} FP / ₹${perRupee}`,
        };
      }
      return {
        completed: false,
        statusText: rule.enabled ? 'Eligible' : 'Unavailable',
        pointsLabel: `+${rule.points} FP`,
      };
    };

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Earn Points</Text>
        <Text style={styles.sectionSubtitle}>
          Verified nutrition & kiosk actions award FuelPoints automatically.
        </Text>

        {/* Interactive Daily Check-in Card */}
        <View style={styles.checkInCard}>
          <View style={styles.checkInHeader}>
            <View style={styles.checkInTitleWrap}>
              <View style={styles.iconCircle}>
                <CalendarCheck size={18} color="#2F7D16" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.checkInTitle}>Daily Check-In</Text>
                <Text style={styles.checkInSub}>
                  {checkedInToday
                    ? "Today's check-in completed"
                    : `Claim +${checkInPoints} FP for checking in today`}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={checkedInToday || checkingIn || checkInRule?.enabled === false}
              onPress={onDailyCheckIn}
              style={[
                styles.checkInBtn,
                checkedInToday && styles.checkInBtnDone,
                (checkingIn || checkInRule?.enabled === false) && styles.btnDisabled,
              ]}
            >
              {checkingIn ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : checkedInToday ? (
                <View style={styles.btnContent}>
                  <CheckCircle2 size={14} color="#24630F" />
                  <Text style={styles.checkInBtnDoneText}>Checked In</Text>
                </View>
              ) : (
                <Text style={styles.checkInBtnText}>Check In +{checkInPoints} FP</Text>
              )}
            </TouchableOpacity>
          </View>

          {sevenDayHistory.length > 0 ? (
            <View style={styles.streakRow}>
              {sevenDayHistory.map((day) => (
                <View key={day.dateKey} style={styles.dayCol}>
                  <View
                    style={[
                      styles.dayDot,
                      day.checkedIn && styles.dayDotChecked,
                      day.isToday && !day.checkedIn && styles.dayDotToday,
                    ]}
                  >
                    {day.checkedIn ? (
                      <CheckCircle2 size={14} color="#FFFFFF" />
                    ) : (
                      <Text
                        style={[
                          styles.dayDotText,
                          day.isToday && styles.dayDotTodayText,
                        ]}
                      >
                        {day.label.slice(0, 1)}
                      </Text>
                    )}
                  </View>
                  <Text style={[styles.dayLabel, day.isToday && styles.dayLabelToday]}>
                    {day.isToday ? 'Today' : day.label}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* Backend Reward Rules List */}
        {rules.map((rule) => {
          const IconComp = getRuleIcon(rule.activityType);
          const meta = getActivityMeta(rule);
          return (
            <View key={rule.id} style={styles.ruleCard}>
              <View style={styles.ruleLeft}>
                <View
                  style={[
                    styles.ruleIconWrap,
                    meta.completed && styles.ruleIconWrapDone,
                  ]}
                >
                  <IconComp
                    size={17}
                    color={meta.completed ? '#24630F' : '#4B5563'}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.ruleTitle}>{rule.label}</Text>
                  <Text style={styles.ruleDesc}>
                    {rule.description || meta.statusText}
                  </Text>
                  <Text
                    style={[
                      styles.ruleStatus,
                      meta.completed && styles.ruleStatusDone,
                    ]}
                  >
                    {meta.statusText}
                  </Text>
                </View>
              </View>

              <View style={styles.pointsPill}>
                <Text style={styles.pointsPillText}>{meta.pointsLabel}</Text>
              </View>
            </View>
          );
        })}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
  },
  sectionSubtitle: {
    fontSize: 13,
    color: '#4B5563',
    marginTop: 2,
    marginBottom: 12,
  },
  checkInCard: {
    backgroundColor: '#F3F7EE',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 16,
    marginBottom: 10,
  },
  checkInHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  checkInTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkInTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
  },
  checkInSub: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  checkInBtn: {
    backgroundColor: '#2F7D16',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  checkInBtnDone: {
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#2F7D16',
  },
  btnDisabled: {
    opacity: 0.75,
  },
  btnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  checkInBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  checkInBtnDoneText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
  streakRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E7E2',
  },
  dayCol: {
    alignItems: 'center',
    gap: 5,
  },
  dayDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayDotChecked: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  dayDotToday: {
    borderColor: '#2F7D16',
    borderWidth: 1.5,
  },
  dayDotText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4B5563',
  },
  dayDotTodayText: {
    color: '#2F7D16',
    fontWeight: '700',
  },
  dayLabel: {
    fontSize: 10,
    color: '#4B5563',
  },
  dayLabelToday: {
    color: '#24630F',
    fontWeight: '700',
  },
  ruleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  ruleLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    gap: 10,
  },
  ruleIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  ruleIconWrapDone: {
    backgroundColor: '#EAF4E3',
  },
  ruleTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  ruleDesc: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  ruleStatus: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4B5563',
    marginTop: 4,
  },
  ruleStatusDone: {
    color: '#2F7D16',
  },
  pointsPill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pointsPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
});
