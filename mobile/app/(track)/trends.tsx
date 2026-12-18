import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { colors } from '../../src/theme/colors';
import { typography } from '../../src/theme/typography';
import { spacing } from '../../src/theme/spacing';
import { radii } from '../../src/theme/radii';
import { StackedBarChart, DailyMacroData } from '../../src/components/StackedBarChart';
import { MealLoggerModal } from '../../src/components/MealLoggerModal';
import { AppButton, AppCard, CardSkeleton, ProgressBar, StateView } from '../../src/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useDiaryStore } from '../../src/store/diaryStore';
import { useHealthSync } from '../../src/services/useHealthSync';
import { getLocalDateString } from '../../src/utils/date';
import { getAuthToken } from '../../src/services/apiClient';
import { apiRequestWithFallback } from '../../src/services/trackApi';

type TimeframeOption = '1d' | '1w' | '1m' | '1y' | 'All Time';
const TIMEFRAME_OPTIONS: TimeframeOption[] = ['1d', '1w', '1m', '1y', 'All Time'];

export default function TrackTrendsScreen() {
  const [selectedTimeframe, setSelectedTimeframe] = useState<TimeframeOption>('1d');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loggerModalVisible, setLoggerModalVisible] = useState(false);

  const { targets } = useHealthSync();
  const [remoteTargets, setRemoteTargets] = useState<{ calories: number; proteinGrams: number } | null>(null);
  const [remoteTrends, setRemoteTrends] = useState<DailyMacroData[] | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [trendsError, setTrendsError] = useState<string | null>(null);
  const hasLoadedRef = useRef<boolean>(false);

  const {
    todayMeals,
    todayCalories,
    todayProtein,
    todayCarbs,
    todayFat,
    get7DayHistory,
    calculateNutritionScore,
    addMeal,
    setWaterMl,
    waterMl,
  } = useDiaryStore();

  const todayDateStr = getLocalDateString();

  // Fetch real 7-day bars from GET /api/mobile/nutrition/summary?date=YYYY-MM-DD
  const fetchSummary = useCallback(async (isPullRefresh = false) => {
    try {
      const token = await getAuthToken();
      if (!token) {
        setIsInitialLoading(false);
        setRefreshing(false);
        setTrendsError(null);
        return;
      }

      if (!isPullRefresh && !hasLoadedRef.current) {
        setIsInitialLoading(true);
      }
      setTrendsError(null);

      const res = await apiRequestWithFallback(
        `/api/mobile/nutrition/summary?date=${todayDateStr}`,
        { method: 'GET', requireToken: true }
      );
      if (!res) return;

      const data = res.data && typeof res.data === 'object' ? res.data : res;
      const summary = data.summary || data;

      if (summary.targets) {
        setRemoteTargets({
          calories: summary.targets.calories || summary.targets.dailyCalorieGoal || 0,
          proteinGrams: summary.targets.proteinGrams || summary.targets.proteinGoal || 0,
        });
      }

      const rawTrends = summary.trends || summary.history || summary.sevenDayTrends;
      if (Array.isArray(rawTrends) && rawTrends.length > 0) {
        const mapped: DailyMacroData[] = rawTrends.map((t: any) => {
          const dateStr = t.date || t.dateStr || '';
          let dayName = t.day || t.dayName;
          if (!dayName && dateStr) {
            const d = new Date(dateStr);
            if (!isNaN(d.getTime())) {
              dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
            }
          }
          return {
            day: dayName || 'Day',
            dateStr,
            protein: Math.round(t.protein || 0),
            carbs: Math.round(t.carbohydrates || t.carbs || 0),
            fat: Math.round(t.fat || t.fats || 0),
            calories: Math.round(t.calories || 0),
            isToday: Boolean(t.isToday ?? (dateStr === todayDateStr)),
          };
        });
        setRemoteTrends(mapped);
      }
      hasLoadedRef.current = true;
    } catch (e: any) {
      setTrendsError(e?.message || 'Unable to sync weekly trends. Pull down to retry.');
    } finally {
      setIsInitialLoading(false);
      setRefreshing(false);
    }
  }, [todayDateStr]);

  useEffect(() => {
    fetchSummary(false);
  }, [fetchSummary]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchSummary(true);
  }, [fetchSummary]);

  const targetCalories = remoteTargets?.calories || targets.calories || 0;
  const targetProtein = remoteTargets?.proteinGrams || targets.proteinGrams || 0;

  // Real 7-day bars fetched from backend summary, with fallback to real local history
  const weekData = remoteTrends && remoteTrends.length > 0 ? remoteTrends : get7DayHistory();
  const hasLoggedData = todayMeals.length > 0 || weekData.some((d) => d.calories > 0);
  const nutritionScore = calculateNutritionScore(targetCalories, targetProtein);

  // Dynamic macro adherence percentages
  const proteinPct = Math.min(100, Math.round((todayProtein / Math.max(1, targetProtein)) * 100));
  const caloriePct = Math.min(100, Math.round((todayCalories / Math.max(1, targetCalories)) * 100));
  const balancePct = hasLoggedData
    ? Math.min(100, Math.max(10, Math.round((proteinPct * 0.6) + (caloriePct * 0.4))))
    : 0;

  // Real hit rate calculation across 7 days
  const proteinHitDays = weekData.filter((d) => d.protein >= targetProtein * 0.75).length;
  const calorieHitDays = weekData.filter(
    (d) => d.calories >= targetCalories * 0.75 && d.calories <= targetCalories * 1.15
  ).length;

  const handleLogMeal = () => {
    setLoggerModalVisible(true);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Weekly Trends</Text>
          <Text style={styles.subtitle}>Calorie balance & macro consistency</Text>
        </View>

        {/* Timeframe Filter Pills */}
        <View style={styles.timeframeRow}>
          {TIMEFRAME_OPTIONS.map((tf) => {
            const isActive = selectedTimeframe === tf;
            return (
              <TouchableOpacity
                key={tf}
                activeOpacity={0.7}
                onPress={() => setSelectedTimeframe(tf)}
                style={[
                  styles.timeframePill,
                  isActive && styles.timeframePillActive,
                ]}
              >
                <Text
                  style={[
                    styles.timeframeText,
                    isActive && styles.timeframeTextActive,
                  ]}
                >
                  {tf}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Status Toast/Message */}
        {statusMessage && (
          <View style={styles.toastBanner}>
            <Text style={styles.toastText}>{statusMessage}</Text>
            <TouchableOpacity onPress={() => setStatusMessage(null)}>
              <Text style={styles.toastDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Error State */}
        {trendsError && !remoteTrends ? (
          <View style={styles.sectionPad}>
            <StateView
              variant="error"
              title="Couldn't load weekly trends"
              description={trendsError}
              actionLabel="Retry"
              onAction={() => fetchSummary(false)}
            />
          </View>
        ) : null}

        {/* Loading Skeleton */}
        {isInitialLoading && !remoteTrends ? (
          <View style={styles.sectionPad}>
            <CardSkeleton height={145} style={{ marginBottom: 12 }} />
            <CardSkeleton height={200} />
          </View>
        ) : (
          <>
            {/* Dynamic Nutrition Score Hero Card */}
            <AppCard padding="lg" style={styles.scoreHeroCard}>
              <View style={styles.scoreHeaderRow}>
                <View style={styles.scoreTitleGroup}>
                  <View style={styles.awardCircle}>
                    <Ionicons name="ribbon" size={20} color="#2F7D16" />
                  </View>
                  <View>
                    <Text style={styles.scoreHeroTitle}>Nutrition Score</Text>
                    <Text style={styles.scoreSubtext}>
                      {nutritionScore !== null
                        ? `Adherence based on today's logged meals`
                        : 'Log your first meal to unlock score'}
                    </Text>
                  </View>
                </View>
                <View style={styles.scoreNumberContainer}>
                  <Text style={styles.scoreBig}>
                    {nutritionScore !== null ? nutritionScore : '--'}
                  </Text>
                  <Text style={styles.scoreOutOf}>/100</Text>
                </View>
              </View>

              {/* Metric Sub-bars */}
              <View style={styles.breakdownRow}>
                <View style={styles.breakdownItem}>
                  <Text style={styles.breakdownLabel}>Protein</Text>
                  <Text style={styles.breakdownValue}>{hasLoggedData ? `${proteinPct}%` : '0%'}</Text>
                  <ProgressBar
                    progress={hasLoggedData ? proteinPct : 0}
                    height={6}
                    color="#2F7D16"
                    trackColor="#E5E7E2"
                  />
                </View>
                <View style={styles.breakdownItem}>
                  <Text style={styles.breakdownLabel}>Calories</Text>
                  <Text style={styles.breakdownValue}>{hasLoggedData ? `${caloriePct}%` : '0%'}</Text>
                  <ProgressBar
                    progress={hasLoggedData ? caloriePct : 0}
                    height={6}
                    color="#F59E0B"
                    trackColor="#E5E7E2"
                  />
                </View>
                <View style={styles.breakdownItem}>
                  <Text style={styles.breakdownLabel}>Macro Balance</Text>
                  <Text style={styles.breakdownValue}>{hasLoggedData ? `${balancePct}%` : '0%'}</Text>
                  <ProgressBar
                    progress={hasLoggedData ? balancePct : 0}
                    height={6}
                    color="#EA580C"
                    trackColor="#E5E7E2"
                  />
                </View>
              </View>
            </AppCard>

            {/* Clean Empty State Card when no logs exist yet */}
            {!hasLoggedData && (
              <View style={styles.sectionPad}>
                <StateView
                  variant="empty"
                  icon={<Ionicons name="bar-chart-outline" size={24} color="#2F7D16" />}
                  title="No Trend Data Yet"
                  description="Log your meals today to unlock your 7-day macro distribution, protein target hit rate, and consistency charts."
                  actionLabel="Log Today's First Meal"
                  onAction={handleLogMeal}
                />
              </View>
            )}

            {/* 7-Day Stacked Capsule Pill Bar Chart built strictly from real logs */}
            <StackedBarChart
              title="7-Day Stacked Macro Breakdown"
              data={weekData}
            />

            {/* Consistency Stat Cards */}
            <View style={styles.statCardsRow}>
              {/* Protein Target Hit Rate */}
              <AppCard padding="md" style={styles.statCard}>
                <View style={styles.statCardHeader}>
                  <Ionicons name="checkmark-circle" size={16} color="#2F7D16" />
                  <Text style={styles.statCardTitle}>Protein Hit Rate</Text>
                </View>
                <Text style={styles.statLarge}>{proteinHitDays} / 7 Days</Text>
                <Text style={styles.statSubtext}>
                  {hasLoggedData ? `Target: ${targetProtein}g daily` : 'No logs recorded'}
                </Text>
              </AppCard>

              {/* Calorie Consistency */}
              <AppCard padding="md" style={styles.statCard}>
                <View style={styles.statCardHeader}>
                  <Ionicons name="trending-up" size={16} color="#2F7D16" />
                  <Text style={styles.statCardTitle}>Calorie Target</Text>
                </View>
                <Text style={styles.statLarge}>{calorieHitDays} / 7 Days</Text>
                <Text style={styles.statSubtext}>
                  {hasLoggedData ? `Target: ${targetCalories} kcal` : 'No logs recorded'}
                </Text>
              </AppCard>
            </View>
          </>
        )}

        {/* Full-width Solid Forest Green Pill CTA Button: + Log New Meal */}
        <View style={styles.ctaContainer}>
          <AppButton
            label="Log New Meal"
            size="lg"
            fullWidth
            leftIcon={<Ionicons name="add" size={18} color="#FFFFFF" />}
            onPress={handleLogMeal}
          />
        </View>

        {/* Interactive Meal & Water Logger Modal */}
        <MealLoggerModal
          visible={loggerModalVisible}
          onClose={() => setLoggerModalVisible(false)}
          onMealLogged={(meal) => {
            addMeal({
              title: meal.name,
              category: meal.slot,
              calories: meal.calories,
              macros: {
                protein: meal.protein,
                carbs: meal.carbs,
                fat: meal.fat,
              },
            });
            setStatusMessage(`Logged ${meal.name} (${meal.calories} kcal)`);
            fetchSummary(true);
          }}
          onWaterLogged={(newTotalMl) => {
            setWaterMl(newTotalMl);
            setStatusMessage(`Water logged: ${(newTotalMl / 1000).toFixed(2)}L`);
            fetchSummary(true);
          }}
          initialWaterMl={waterMl}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC', // Off-white canvas
  },
  scrollContent: {
    paddingBottom: 80,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  title: {
    fontSize: typography.sizes.xl,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 2,
  },
  timeframeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    marginVertical: spacing.md,
    gap: 8,
  },
  timeframePill: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  timeframePillActive: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  timeframeText: {
    fontSize: 12,
    fontFamily: typography.fontFamilies.medium,
    color: '#4B5563',
  },
  timeframeTextActive: {
    fontFamily: typography.fontFamilies.bold,
    color: '#FFFFFF',
  },
  toastBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.lg,
    borderRadius: radii.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  toastText: {
    fontSize: typography.sizes.xs,
    color: '#2F7D16',
    fontFamily: typography.fontFamilies.medium,
  },
  toastDismiss: {
    fontSize: typography.sizes.sm,
    color: '#2F7D16',
    fontFamily: typography.fontFamilies.bold,
    marginLeft: 8,
  },
  scoreHeroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  scoreHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  scoreTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  awardCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.round,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreHeroTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  scoreSubtext: {
    fontSize: 11,
    color: '#6B7280',
    fontFamily: typography.fontFamilies.medium,
  },
  scoreNumberContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  scoreBig: {
    fontSize: 32,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  scoreOutOf: {
    fontSize: 13,
    fontFamily: typography.fontFamilies.bold,
    color: '#9CA3AF',
    marginLeft: 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: spacing.xs,
  },
  breakdownItem: {
    flex: 1,
  },
  breakdownLabel: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
    marginBottom: 2,
  },
  breakdownValue: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginBottom: 4,
  },
  breakdownBarTrack: {
    height: 6,
    backgroundColor: '#E5E7E2',
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  breakdownBarFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  statCardsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.md,
  },
  statCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  statCardTitle: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
  },
  statLarge: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginVertical: 2,
  },
  statSubtext: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#9CA3AF',
  },
  ctaContainer: {
    paddingHorizontal: spacing.lg,
    marginVertical: spacing.md,
  },
  logMealCtaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2F7D16',
    paddingVertical: 14,
    borderRadius: radii.pill,
  },
  logMealCtaText: {
    color: '#FFFFFF',
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
  },
  emptyStateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: spacing.xl,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyStateTitle: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginBottom: 4,
  },
  emptyStateSubtitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  emptyStateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2F7D16',
    paddingVertical: 10,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
  },
  emptyStateButtonText: {
    color: '#FFFFFF',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
  },
  sectionPad: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
});
