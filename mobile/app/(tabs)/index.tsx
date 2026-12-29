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
import Svg, { Circle } from 'react-native-svg';
import {
  Activity,
  ChevronRight,
  Footprints,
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

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatCurrentDate(): string {
  return new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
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
  const { user, isAuthenticated, nutritionGoal } = useAuthStore();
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
  const goal = nutritionGoal || user?.nutritionGoal;
  const calorieGoal = Math.round(goal?.calorieTarget || goal?.dailyCalorieGoal || user?.dailyCalorieGoal || 0);
  const caloriesRemaining = Math.max(0, calorieGoal - caloriesEaten);
  const calorieRatio = calorieGoal > 0 ? Math.min(1, caloriesEaten / calorieGoal) : 0;

  // Calorie progress ring geometry
  const ringSize = 96;
  const strokeWidth = 8;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - calorieRatio);

  const proteinEaten = Math.round(diary.todayProtein || 0);
  const proteinGoal = Math.round(goal?.proteinTarget || goal?.proteinGoal || user?.proteinGoal || 0);
  const carbsEaten = Math.round(diary.todayCarbs || 0);
  const carbsGoal = Math.round(goal?.carbsTarget || goal?.carbohydrateGoal || user?.carbsGoal || 0);
  const fatEaten = Math.round(diary.todayFat || 0);
  const fatGoal = Math.round(goal?.fatsTarget || goal?.fatGoal || user?.fatGoal || 0);

  const steps = hasPermissions ? (telemetry?.steps ?? 0) : null;
  const burnedCalories = hasPermissions ? (activeCalories ?? telemetry?.activeCalories ?? 0) : null;

  const macroRows = [
    { label: 'Protein', eaten: proteinEaten, goal: proteinGoal },
    { label: 'Carbs', eaten: carbsEaten, goal: carbsGoal },
    { label: 'Fat', eaten: fatEaten, goal: fatGoal },
  ];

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
      {/* Greeting + Current Date */}
      <View style={styles.greetingBlock}>
        <Text style={[styles.dateText, { color: themeColors.text.secondary }]}>
          {formatCurrentDate()}
        </Text>
        <Text style={[styles.greetingText, { color: themeColors.text.primary }]}>
          {getGreeting()}, {firstName}
        </Text>
      </View>

      {/* Active Order Banner (only when a live order exists) */}
      {activeOrder ? (
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.85}
          onPress={() => router.push(`/orders/${activeOrder.id}` as any)}
          style={[
            styles.activeOrderCard,
            {
              backgroundColor: themeColors.surface,
              borderColor: themeColors.primary,
            },
          ]}
        >
          <View style={styles.activeOrderLeft}>
            <Package size={18} color={themeColors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.activeOrderTitle, { color: themeColors.text.primary }]}>
                Active Order • {activeOrder.status}
              </Text>
              <Text
                style={[styles.activeOrderSub, { color: themeColors.text.secondary }]}
                numberOfLines={1}
              >
                {activeOrder.outletName || 'NutriBooth Express Kiosk'}
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color={themeColors.primary} />
        </TouchableOpacity>
      ) : null}

      {/* Forest-Green Daily Nutrition Overview Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <Text style={styles.heroLabel}>DAILY NUTRITION</Text>
          <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/(tabs)/track' as any)}>
            <Text style={styles.heroAction}>Open Track →</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.heroBodyRow}>
          {/* Calorie Progress Ring */}
          <View style={styles.ringWrap}>
            <Svg width={ringSize} height={ringSize}>
              <Circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                stroke="rgba(255,255,255,0.18)"
                strokeWidth={strokeWidth}
                fill="none"
              />
              <Circle
                cx={ringSize / 2}
                cy={ringSize / 2}
                r={radius}
                stroke="#A6D86E"
                strokeWidth={strokeWidth}
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                rotation="-90"
                origin={`${ringSize / 2}, ${ringSize / 2}`}
                fill="none"
              />
            </Svg>
            <View style={styles.ringCenter}>
              <Text style={styles.ringValue}>
                {calorieGoal ? caloriesRemaining.toLocaleString('en-IN') : '--'}
              </Text>
              <Text style={styles.ringUnit}>{calorieGoal ? 'kcal left' : 'No goal'}</Text>
            </View>
          </View>

          {/* Macros & Eaten Summary */}
          <View style={styles.heroStatsCol}>
            <Text style={styles.eatenSummary}>
              {caloriesEaten.toLocaleString('en-IN')}{calorieGoal ? ' / ' + calorieGoal.toLocaleString('en-IN') : ''} kcal eaten
            </Text>

            {macroRows.map((m) => {
              const pct = m.goal > 0 ? Math.min(100, Math.round((m.eaten / m.goal) * 100)) : 0;
              return (
                <View key={m.label} style={styles.heroMacroItem}>
                  <View style={styles.heroMacroHeader}>
                    <Text style={styles.heroMacroLabel}>{m.label}</Text>
                    <Text style={styles.heroMacroVal}>
                      {m.eaten}{m.goal ? '/' + m.goal : ''}g
                    </Text>
                  </View>
                  <View style={styles.heroMacroTrack}>
                    <View style={[styles.heroMacroFill, { width: `${pct}%` }]} />
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Step Count Strip from Health Connect */}
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.82}
          onPress={() =>
            router.push('/(tabs)/active' as any)
          }
          style={styles.stepsStrip}
        >
          <View style={styles.stepsLeft}>
            <Footprints size={15} color="#A6D86E" />
            <Text style={styles.stepsText}>
              {steps !== null
                ? `${steps.toLocaleString('en-IN')} steps today • ${Math.round(
                    burnedCalories ?? 0
                  ).toLocaleString('en-IN')} kcal active`
                : 'Connect Health Connect to sync daily steps'}
            </Text>
          </View>
          <ChevronRight size={15} color="rgba(255,255,255,0.75)" />
        </TouchableOpacity>
      </View>

      {/* Three Prominent Module Cards */}
      <Text style={[styles.sectionHeading, { color: themeColors.text.primary }]}>
        Explore NutriBooth
      </Text>

      <View style={styles.modulesList}>
        <ModuleCard
          title="NutriBooth Kitchen"
          subtitle="High-protein meals, bowls & 5-min kiosk pickup"
          metric="Order"
          icon={<UtensilsCrossed size={20} color={themeColors.primary} />}
          onPress={() => router.push('/(tabs)/kitchen' as any)}
        />

        <ModuleCard
          title="NutriBooth Track"
          subtitle="Log meals, search the food catalog & AI nutrition coach"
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
        accessibilityRole="button"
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
  dateText: {
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  greetingText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  activeOrderCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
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
  },
  activeOrderSub: {
    fontSize: 12,
    marginTop: 1,
  },
  heroCard: {
    backgroundColor: '#174A33',
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#A6D86E',
    letterSpacing: 0.8,
  },
  heroAction: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  ringWrap: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  ringUnit: {
    fontSize: 10.5,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.8)',
  },
  heroStatsCol: {
    flex: 1,
    gap: 7,
  },
  eatenSummary: {
    fontSize: 12.5,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
    marginBottom: 2,
  },
  heroMacroItem: {
    gap: 3,
  },
  heroMacroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  heroMacroLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.82)',
  },
  heroMacroVal: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroMacroTrack: {
    height: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  heroMacroFill: {
    height: 5,
    borderRadius: 999,
    backgroundColor: '#A6D86E',
  },
  stepsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  stepsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  stepsText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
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
