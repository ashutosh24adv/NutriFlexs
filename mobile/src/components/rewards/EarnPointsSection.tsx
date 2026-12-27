import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  CheckCircle2,
  Clock,
  Droplets,
  ShoppingBag,
  Sparkles,
  UserCheck,
  Utensils,
} from 'lucide-react-native';
import type { RewardRuleItem, RewardsDashboardData } from '../../services/rewardsService';

interface EarnPointsSectionProps {
  activities: RewardsDashboardData['activities'];
  rules: RewardRuleItem[];
}

function getRuleIcon(activityType: string) {
  switch (activityType) {
    case 'MEAL_LOG':
      return Utensils;
    case 'WATER_GOAL':
      return Droplets;
    case 'ORDER_PURCHASE':
    case 'FIRST_ORDER':
      return ShoppingBag;
    case 'PROFILE_COMPLETE':
      return UserCheck;
    default:
      return Sparkles;
  }
}

type RuleStatus = 'COMPLETED' | 'AVAILABLE' | 'PENDING';

/**
 * Compact list of FuelPoints earning activities with clear Completed,
 * Available, and Pending states. Daily Check-In is rendered separately in
 * DailyCheckInCard.
 */
export const EarnPointsSection: React.FC<EarnPointsSectionProps> = React.memo(
  ({ activities, rules }) => {
    const visibleRules = rules.filter((r) => r.activityType !== 'DAILY_CHECK_IN');

    const getRowMeta = (
      rule: RewardRuleItem
    ): { status: RuleStatus; subtitle: string; pointsLabel: string } => {
      const pointsLabel =
        rule.activityType === 'ORDER_PURCHASE'
          ? `+${rule.points} FP / ₹10`
          : `+${rule.points} FP`;

      if (!rule.enabled) {
        return {
          status: 'PENDING',
          subtitle: rule.description || 'Currently paused',
          pointsLabel,
        };
      }

      switch (rule.activityType) {
        case 'MEAL_LOG':
          return {
            status: activities.mealLoggingCompleted ? 'COMPLETED' : 'AVAILABLE',
            subtitle: activities.mealLoggingCompleted
              ? `Logged ${activities.todayFoodCount || 1} meal today`
              : rule.description || 'Log at least one meal today',
            pointsLabel,
          };
        case 'WATER_GOAL':
          return {
            status: activities.waterGoalCompleted ? 'COMPLETED' : 'AVAILABLE',
            subtitle: activities.waterGoalCompleted
              ? 'Hydration logged today'
              : rule.description || 'Log your daily hydration',
            pointsLabel,
          };
        case 'PROFILE_COMPLETE':
          return {
            status: 'AVAILABLE',
            subtitle: rule.description || 'Complete your nutrition profile',
            pointsLabel,
          };
        case 'ORDER_PURCHASE':
          return {
            status: 'AVAILABLE',
            subtitle: rule.description || 'Earn automatically on paid food orders',
            pointsLabel,
          };
        default:
          return {
            status: 'AVAILABLE',
            subtitle: rule.description || 'Eligible account activity',
            pointsLabel,
          };
      }
    };

    if (visibleRules.length === 0) {
      return null;
    }

    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Earn FuelPoints</Text>

        <View style={styles.listCard}>
          {visibleRules.map((rule, idx) => {
            const IconComp = getRuleIcon(rule.activityType);
            const meta = getRowMeta(rule);
            const isLast = idx === visibleRules.length - 1;
            const isDone = meta.status === 'COMPLETED';
            const isPending = meta.status === 'PENDING';

            return (
              <View
                key={rule.id}
                style={[styles.row, !isLast && styles.rowDivider]}
              >
                <View
                  style={[
                    styles.iconWrap,
                    isDone && styles.iconWrapDone,
                  ]}
                >
                  <IconComp
                    size={16}
                    color={isDone ? '#24630F' : isPending ? '#9CA3AF' : '#4B5563'}
                  />
                </View>

                <View style={styles.textCol}>
                  <Text style={styles.title}>{rule.label}</Text>
                  <Text style={styles.subtitle} numberOfLines={1}>
                    {meta.subtitle}
                  </Text>
                </View>

                <View style={styles.rightCol}>
                  <Text style={styles.pointsText}>{meta.pointsLabel}</Text>
                  {isDone ? (
                    <View style={styles.doneBadge}>
                      <CheckCircle2 size={11} color="#24630F" />
                      <Text style={styles.doneBadgeText}>Completed</Text>
                    </View>
                  ) : isPending ? (
                    <View style={styles.pendingBadge}>
                      <Clock size={11} color="#4B5563" />
                      <Text style={styles.pendingBadgeText}>Pending</Text>
                    </View>
                  ) : (
                    <View style={styles.availableBadge}>
                      <Text style={styles.availableBadgeText}>Available</Text>
                    </View>
                  )}
                </View>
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
    marginBottom: 18,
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
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 11,
    minHeight: 58,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7E2',
  },
  iconWrap: {
    width: 34,
    height: 34,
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
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111111',
  },
  subtitle: {
    fontSize: 11.5,
    color: '#4B5563',
    marginTop: 2,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  pointsText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#24630F',
  },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EAF4E3',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  doneBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#24630F',
  },
  availableBadge: {
    backgroundColor: '#F3F7EE',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  availableBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#2F7D16',
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F3F4F6',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pendingBadgeText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#4B5563',
  },
});
