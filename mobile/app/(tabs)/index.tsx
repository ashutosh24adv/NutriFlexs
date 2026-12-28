import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Activity,
  ChevronRight,
  Flame,
  Package,
  Sparkles,
  Utensils,
  UtensilsCrossed,
} from 'lucide-react-native';
import { useAuthStore } from '../../src/store/useAuthStore';
import { useDiaryStore } from '../../src/store/diaryStore';
import { useHealthSync } from '../../src/hooks/useHealthSync';
import { apiClient } from '../../src/services/apiClient';
import { useThemeColors } from '../../src/theme/colors';
import { ModuleCard } from '../../src/components/ui/ModuleCard';
import { ProgressBar } from '../../src/components/ui/ProgressBar';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

interface ActiveOrderSummary {
  id: string;
  orderNumber?: string;
  status: string;
  totalAmount?: number;
  outletName?: string;
}

export default function UnifiedHomeScreen() {
  const router = useRouter();
  const themeColors = useThemeColors();
  const { user, isAuthenticated } = useAuthStore();
  const diary = useDiaryStore();
  const { telemetry, activeCalories, hasPermissions, syncNow } = useHealthSync();
  const [refreshing, setRefreshing] = useState(false);
  const [activeOrder, setActiveOrder] = useState<ActiveOrderSummary | null>(null);

  const loadActiveOrder = useCallback(async () => {
    if (!isAuthenticated || user?.isGuest) {
      setActiveOrder(null);
      return;
    }
    try {
      const res = await apiClient.get<{ orders?: any[] }>('/api/mobile/orders', {
        suppressNetworkAlert: true,
      });
      const list = Array.isArray((res as any)?.orders)
        ? (res as any).orders
        : Array.isArray((res?.data as any)?.orders)
        ? (res?.data as any).orders
        : [];
      const live = list.find((o: any) => {
        const s = String(o?.status || '').toUpperCase();
        return (
          s === 'ORDER_PLACED' ||
          s === 'PREPARING' ||
          s === 'READY_FOR_PICKUP' ||
          s === 'CONFIRMED'
        );
      });
      if (live) {
        setActiveOrder({
          id: String(live.id),
          orderNumber: live.orderNumber,
          status: String(live.status || '').replace(/_/g, ' '),
          totalAmount: Number(live.totalAmount ?? 0),
          outletName: live.outlet?.name || live.outlet?.gym?.name,
        });
      } else {
        setActiveOrder(null);
      }
    } catch {
      // Non-blocking on Home
    }
  }, [isAuthenticated, user?.isGuest]);

  useEffect(() => {
    loadActiveOrder();
  }, [loadActiveOrder]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.allSettled([
      loadActiveOrder(),
      syncNow?.().catch(() => {}),
    ]);
    setRefreshing(false);
  }, [loadActiveOrder, syncNow]);

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Athlete';
  const caloriesEaten = Math.round(diary.todayCalories || 0);
  const calorieGoal = Math.round(user?.dailyCalorieGoal || 2200);
  const calorieProgress = calorieGoal > 0 ? Math.min(100, Math.round((caloriesEaten / calorieGoal) * 100)) : 0;

  const proteinEaten = Math.round(diary.todayProtein || 0);
  const proteinGoal = Math.round(user?.proteinGoal || 120);
  const carbsEaten = Math.round(diary.todayCarbs || 0);
  const carbsGoal = Math.round(user?.carbsGoal || 250);
  const fatEaten = Math.round(diary.todayFat || 0);
  const fatGoal = Math.round(user?.fatGoal || 70);

  const steps = hasPermissions ? (telemetry?.steps ?? 0) : null;
  const burnedCalories = hasPermissions ? (activeCalories ?? telemetry?.activeCalories ?? 0) : null;

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: themeColors.canvas }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={themeColors.primary}
          colors={[themeColors.primary]}
        />
      }
    >
      {/* Greeting */}
      <View style={styles.greetingBlock}>
        <Text style={[styles.greetingText, { color: themeColors.text.primary }]}>
          {getGreeting()}, {firstName}
        </Text>
        <Text style={[styles.taglineSub, { color: themeColors.text.secondary }]}>
          Eat Smart. Live Strong.
        </Text>
      </View>

      {/* Active Order Banner (only when a live order exists) */}
      {activeOrder ? (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => router.push(`/orders/${activeOrder.id}` as any)}
          style={[
            styles.activeOrderCard,
            {
              backgroundColor: themeColors.primary,
            },
          ]}
        >
          <View style={styles.activeOrderLeft}>
            <Package size={18} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.activeOrderTitle}>
                Active Order • {activeOrder.status}
              </Text>
              <Text style={styles.activeOrderSub} numberOfLines={1}>
                {activeOrder.outletName || 'NutriBooth Express Kiosk'}
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}

      {/* Daily Nutrition Overview */}
      <View
        style={[
          styles.overviewCard,
          {
            backgroundColor: themeColors.surface,
            borderColor: themeColors.border,
          },
        ]}
      >
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardTitleWrap}>
            <Flame size={16} color={themeColors.primary} />
            <Text style={[styles.cardTitle, { color: themeColors.text.primary }]}>
              Daily Nutrition
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(tabs)/track' as any)}>
            <Text style={[styles.linkText, { color: themeColors.primary }]}>
              Open Track
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.calorieRow}>
          <Text style={[styles.calorieValue, { color: themeColors.text.primary }]}>
            {caloriesEaten.toLocaleString('en-IN')}
          </Text>
          <Text style={[styles.calorieTarget, { color: themeColors.text.secondary }]}>
            / {calorieGoal.toLocaleString('en-IN')} kcal
          </Text>
        </View>

        <ProgressBar
          progress={calorieProgress}
          height={7}
          color={themeColors.primary}
          trackColor={themeColors.brandGreenLight}
        />

        <View style={styles.macrosRow}>
          <View style={styles.macroCol}>
            <Text style={[styles.macroLabel, { color: themeColors.text.secondary }]}>
              Protein
            </Text>
            <Text style={[styles.macroValue, { color: themeColors.text.primary }]}>
              {proteinEaten}/{proteinGoal}g
            </Text>
          </View>
          <View style={styles.macroCol}>
            <Text style={[styles.macroLabel, { color: themeColors.text.secondary }]}>
              Carbs
            </Text>
            <Text style={[styles.macroValue, { color: themeColors.text.primary }]}>
              {carbsEaten}/{carbsGoal}g
            </Text>
          </View>
          <View style={styles.macroCol}>
            <Text style={[styles.macroLabel, { color: themeColors.text.secondary }]}>
              Fat
            </Text>
            <Text style={[styles.macroValue, { color: themeColors.text.primary }]}>
              {fatEaten}/{fatGoal}g
            </Text>
          </View>
        </View>
      </View>

      {/* Activity Overview */}
      <View
        style={[
          styles.overviewCard,
          {
            backgroundColor: themeColors.surface,
            borderColor: themeColors.border,
          },
        ]}
      >
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardTitleWrap}>
            <Activity size={16} color={themeColors.primary} />
            <Text style={[styles.cardTitle, { color: themeColors.text.primary }]}>
              Today&apos;s Activity
            </Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/(tabs)/active' as any)}>
            <Text style={[styles.linkText, { color: themeColors.primary }]}>
              Open Active
            </Text>
          </TouchableOpacity>
        </View>

        {steps !== null || burnedCalories !== null ? (
          <View style={styles.activityStatsRow}>
            <View style={styles.activityStat}>
              <Text style={[styles.statNum, { color: themeColors.text.primary }]}>
                {(steps ?? 0).toLocaleString('en-IN')}
              </Text>
              <Text style={[styles.statLabel, { color: themeColors.text.secondary }]}>
                Steps synced
              </Text>
            </View>
            <View style={styles.activityStat}>
              <Text style={[styles.statNum, { color: themeColors.text.primary }]}>
                {Math.round(burnedCalories ?? 0).toLocaleString('en-IN')} kcal
              </Text>
              <Text style={[styles.statLabel, { color: themeColors.text.secondary }]}>
                Active burn
              </Text>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => router.push('/health-connections')}
          >
            <Text style={[styles.connectPrompt, { color: themeColors.text.secondary }]}>
              {hasPermissions
                ? 'No synced activity recorded yet today. Pull to refresh.'
                : 'Connect Android Health Connect to sync real steps and workouts.'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Three Core NutriBooth Modules */}
      <Text style={[styles.sectionHeading, { color: themeColors.text.primary }]}>
        NutriBooth Modules
      </Text>

      <View style={styles.modulesList}>
        <ModuleCard
          title="NutriBooth Kitchen"
          subtitle="Fresh high-protein meals, bowls & 5-min kiosk pickup"
          metric="Order"
          icon={<UtensilsCrossed size={20} color={themeColors.primary} />}
          onPress={() => router.push('/(tabs)/kitchen' as any)}
        />

        <ModuleCard
          title="NutriBooth Track"
          subtitle="Log meals, search 3,000+ foods & AI nutrition coach"
          metric={`${caloriesEaten} kcal`}
          icon={<Utensils size={20} color={themeColors.primary} />}
          onPress={() => router.push('/(tabs)/track' as any)}
        />

        <ModuleCard
          title="NutriBooth Active"
          subtitle="Steps, workouts, Health Connect & fitness insights"
          metric={steps !== null ? `${steps.toLocaleString('en-IN')} steps` : 'Sync'}
          icon={<Activity size={20} color={themeColors.primary} />}
          onPress={() => router.push('/(tabs)/active' as any)}
        />
      </View>

      {/* Rewards Quick Strip */}
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => router.push('/rewards')}
        style={[
          styles.rewardsCard,
          {
            backgroundColor: themeColors.rewardsGoldBg,
            borderColor: themeColors.rewardsGold,
          },
        ]}
      >
        <View style={styles.rewardsLeft}>
          <Sparkles size={18} color={themeColors.rewardsGold} />
          <View>
            <Text style={[styles.rewardsTitle, { color: themeColors.text.primary }]}>
              NutriBooth Rewards
            </Text>
            <Text style={[styles.rewardsSub, { color: themeColors.text.secondary }]}>
              Daily check-in, meal rewards & discount coupons
            </Text>
          </View>
        </View>
        <ChevronRight size={18} color={themeColors.text.secondary} />
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 28,
    gap: 14,
  },
  greetingBlock: {
    gap: 2,
  },
  greetingText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  taglineSub: {
    fontSize: 13,
    fontWeight: '500',
  },
  activeOrderCard: {
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  activeOrderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  activeOrderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  activeOrderSub: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.86)',
    marginTop: 1,
  },
  overviewCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  linkText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  calorieRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
  },
  calorieValue: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  calorieTarget: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  macrosRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  macroCol: {
    gap: 2,
  },
  macroLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  macroValue: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  activityStatsRow: {
    flexDirection: 'row',
    gap: 24,
  },
  activityStat: {
    gap: 2,
  },
  statNum: {
    fontSize: 18,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 12,
  },
  connectPrompt: {
    fontSize: 13,
    lineHeight: 18,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  modulesList: {
    gap: 10,
  },
  rewardsCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rewardsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  rewardsTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  rewardsSub: {
    fontSize: 12,
    marginTop: 1,
  },
});
