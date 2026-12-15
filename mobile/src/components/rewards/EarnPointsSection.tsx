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
import type { RewardRuleItem } from '../../services/rewardsService';

interface EarnPointsSectionProps {
  checkedInToday: boolean;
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
  ({ checkedInToday, activities, rules, checkingIn, onDailyCheckIn }) => {
    const getRowMeta = (rule: RewardRuleItem) => {
      if (rule.activityType === 'DAILY_CHECK_IN') {
        return {
          completed: checkedInToday || activities.dailyCheckInCompleted,
          subtitle:
            checkedInToday || activities.dailyCheckInCompleted
              ? 'Checked in today'
              : `Tap to claim +${rule.points} FP today`,
          pointsLabel: `+${rule.points} FP`,
          interactive: true,
        };
      }
      if (rule.activityType === 'MEAL_LOGGING') {
        return {
          completed: activities.mealLoggingCompleted,
          subtitle: activities.mealLoggingCompleted
            ? `Completed (${activities.todayFoodCount} meal${activities.todayFoodCount === 1 ? '' : 's'})`
            : 'Log a meal in Track',
          pointsLabel: `+${rule.points} FP`,
          interactive: false,
        };
      }
      if (rule.activityType === 'WATER_GOAL') {
        return {
          completed: activities.waterGoalCompleted,
          subtitle: activities.waterGoalCompleted
            ? 'Daily hydration goal reached'
            : `${activities.totalWaterMl}/${activities.waterGoalMl} ml today`,
          pointsLabel: `+${rule.points} FP`,
          interactive: false,
        };
      }
      if (rule.activityType === 'FOOD_PURCHASE') {
        const perRupee = rule.rupeesPerPoint || 10;
        return {
          completed: false,
          subtitle: `Auto-earned on paid kiosk orders`,
          pointsLabel: `+${rule.points} FP/₹${perRupee}`,
          interactive: false,
        };
      }
      return {
        completed: false,
        subtitle: rule.description || 'Eligible activity',
        pointsLabel: `+${rule.points} FP`,
        interactive: false,
      };
    };

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Earn Points</Text>

        <View style={styles.listCard}>
          {rules.map((rule, idx) => {
            const IconComp = getRuleIcon(rule.activityType);
            const meta = getRowMeta(rule);
            const isLast = idx === rules.length - 1;

            return (
              <View
                key={rule.id}
                style={[styles.row, !isLast && styles.rowDivider]}
              >
                <View
                  style={[
                    styles.iconWrap,
                    meta.completed && styles.iconWrapDone,
                  ]}
                >
                  <IconComp
                    size={17}
                    color={meta.completed ? '#24630F' : '#4B5563'}
                  />
                </View>

                <View style={styles.textCol}>
                  <Text style={styles.title}>{rule.label}</Text>
                  <Text
                    style={[
                      styles.subtitle,
                      meta.completed && styles.subtitleDone,
                    ]}
                    numberOfLines={1}
                  >
                    {meta.subtitle}
                  </Text>
                </View>

                {meta.interactive ? (
                  meta.completed ? (
                    <View style={styles.doneBadge}>
                      <CheckCircle2 size={13} color="#24630F" />
                      <Text style={styles.doneBadgeText}>Done</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={checkingIn || !rule.enabled}
                      onPress={onDailyCheckIn}
                      style={[
                        styles.checkInBtn,
                        (checkingIn || !rule.enabled) && styles.btnDisabled,
                      ]}
                    >
                      {checkingIn ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={styles.checkInBtnText}>
                          Check In +{rule.points}
                        </Text>
                      )}
                    </TouchableOpacity>
                  )
                ) : meta.completed ? (
                  <View style={styles.doneBadge}>
                    <CheckCircle2 size={13} color="#24630F" />
                    <Text style={styles.doneBadgeText}>{meta.pointsLabel}</Text>
                  </View>
                ) : (
                  <View style={styles.pointsPill}>
                    <Text style={styles.pointsPillText}>{meta.pointsLabel}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111111',
    marginBottom: 10,
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
    gap: 12,
    minHeight: 60,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7E2',
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapDone: {
    backgroundColor: '#EAF4E3',
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  subtitle: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  subtitleDone: {
    color: '#2F7D16',
    fontWeight: '600',
  },
  checkInBtn: {
    backgroundColor: '#2F7D16',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  btnDisabled: {
    opacity: 0.65,
  },
  checkInBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EAF4E3',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  doneBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
  pointsPill: {
    backgroundColor: '#F3F7EE',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pointsPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#24630F',
  },
});
