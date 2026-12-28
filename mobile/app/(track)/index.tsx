import { deleteLocalDiaryEntry } from '../../src/services/offlineMealDb';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
  Alert,
} from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { colors } from '../../src/theme/colors';
import { typography } from '../../src/theme/typography';
import { spacing } from '../../src/theme/spacing';
import { radii } from '../../src/theme/radii';
import { CalorieBudgetCard } from '../../src/components/CalorieBudgetCard';
import { MacroRings } from '../../src/components/MacroRings';
import { MealDiarySection, MealHistoryItem } from '../../src/components/MealDiarySection';
import { MealLoggerModal, MealSlot } from '../../src/components/MealLoggerModal';
import { MealScannerModal } from '../../src/components/MealScannerModal';
import { WaterTracker } from '../../src/components/health/WaterTracker';
import { SugarTrackerCard, SugarData } from '../../src/components/health/SugarTrackerCard';
import { FuelPointsBanner } from '../../src/components/rewards/FuelPointsBanner';
import { AppButton, AppCard, CardSkeleton, StateView } from '../../src/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useHealthSync } from '../../src/hooks/useHealthSync';
import { useDiaryStore, diaryActions } from '../../src/store/diaryStore';
import { useAuthStore } from '../../src/store/useAuthStore';
import { getLocalDateString } from '../../src/utils/date';
import { getAuthToken } from '../../src/services/apiClient';
import { apiRequestWithFallback } from '../../src/services/trackApi';

export default function TrackTodayScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const [activeNotice, setActiveNotice] = useState<string | null>(null);
  const [loggerModalVisible, setLoggerModalVisible] = useState(false);
  const [loggerMode, setLoggerMode] = useState<'search' | 'quick-add' | 'water'>('search');
  const [scannerModalVisible, setScannerModalVisible] = useState(false);
  const [selectedSlotForLog, setSelectedSlotForLog] = useState<MealSlot | undefined>(undefined);

  const authStore = useAuthStore();
  const { user, nutritionGoal, isAuthenticated } = authStore;
  const isGuest = !isAuthenticated || !user || Boolean(user.isGuest);

  const authGoal = nutritionGoal || (authStore as any)?.nutritionGoal || (user as any)?.nutritionGoal || (user as any)?.goals;
  const authCalorieTarget =
    authGoal?.calorieTarget ||
    authGoal?.calories ||
    authGoal?.dailyCalorieGoal ||
    (user as any)?.calorieTarget ||
    (user as any)?.dailyCalorieGoal ||
    (authStore as any)?.calorieTarget;

  const authProteinTarget =
    authGoal?.proteinTarget ||
    authGoal?.protein ||
    authGoal?.proteinGrams ||
    (user as any)?.proteinTarget ||
    (user as any)?.proteinGoal ||
    (authStore as any)?.proteinTarget;

  const authCarbsTarget =
    authGoal?.carbsTarget ||
    authGoal?.carbs ||
    authGoal?.carbsGrams ||
    (user as any)?.carbsTarget ||
    (user as any)?.carbohydrateGoal ||
    (authStore as any)?.carbsTarget;

  const authFatTarget =
    authGoal?.fatsTarget ||
    authGoal?.fat ||
    authGoal?.fatGrams ||
    (user as any)?.fatsTarget ||
    (user as any)?.fatGoal ||
    (authStore as any)?.fatsTarget;

  const authWaterGoal =
    authGoal?.waterGoalMl ||
    authGoal?.water ||
    (user as any)?.waterGoalMl ||
    (authStore as any)?.waterGoalMl;

  // Real native biometric telemetry (active burned adjusts calorie budget)
  const {
    telemetry,
    targets,
  } = useHealthSync();

  // Real logged meals & macro tracking strictly from Zustand / backend
  const {
    todayMeals,
    todayCalories,
    todayProtein,
    todayCarbs,
    todayFat,
    waterMl,
    dateGroups,
    streakDays,
    calculateNutritionScore,
    addMeal,
    addWater,
    setWaterMl,
  } = useDiaryStore();

  const todayDateStr = getLocalDateString();

  // Real hydrated data from GET /api/mobile/nutrition/summary?date=YYYY-MM-DD
  const [remoteSummary, setRemoteSummary] = useState<{
    targets?: {
      calories?: number;
      proteinGrams?: number;
      carbsGrams?: number;
      fatGrams?: number;
      waterMl?: number;
    };
    consumed?: {
      calories?: number;
      protein?: number;
      carbs?: number;
      fat?: number;
    };
    meals?: MealHistoryItem[];
    waterMl?: number;
    streakDays?: number;
    sugar?: SugarData;
  } | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const hasLoadedRef = useRef<boolean>(false);

  const fetchSummary = useCallback(async (isPullRefresh = false) => {
    try {
      const token = await getAuthToken();
      if (!token) {
        setIsInitialLoading(false);
        setRefreshing(false);
        setSummaryError(null);
        return;
      }

      if (!isPullRefresh && !hasLoadedRef.current) {
        setIsInitialLoading(true);
      }
      setSummaryError(null);

      const res = await apiRequestWithFallback(
        `/api/mobile/nutrition/summary?date=${todayDateStr}`,
        { method: 'GET', requireToken: true }
      );
      if (!res) {
        return;
      }

      const data = res.data && typeof res.data === 'object' ? res.data : res;
      const summary = data.summary || data;

      // Normalize targets
      const rawTargets = summary.targets || {};
      const fetchedTargets = {
        calories: rawTargets.calories || rawTargets.calorieTarget || rawTargets.dailyCalorieGoal || authCalorieTarget || 0,
        proteinGrams: rawTargets.proteinGrams || rawTargets.proteinTarget || rawTargets.proteinGoal || authProteinTarget || 0,
        carbsGrams: rawTargets.carbsGrams || rawTargets.carbsTarget || rawTargets.carbohydrateGoal || authCarbsTarget || 0,
        fatGrams: rawTargets.fatGrams || rawTargets.fatsTarget || rawTargets.fatGoal || authFatTarget || 0,
        waterMl: rawTargets.waterMl || rawTargets.waterGoalMl || rawTargets.waterGoal || authWaterGoal || 0,
      };

      // Normalize meals/foodLogs
      const rawFoodLogs = summary.foodLogs || summary.meals || [];
      const mappedMeals: MealHistoryItem[] = rawFoodLogs.map((log: any) => {
        const mealTypeStr = (log.mealType || log.category || 'Lunch').toString();
        const category = mealTypeStr.charAt(0).toUpperCase() + mealTypeStr.slice(1).toLowerCase();
        const loggedDate = log.loggedAt ? new Date(log.loggedAt) : null;
        const timeStr =
          loggedDate && !isNaN(loggedDate.getTime())
            ? loggedDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
            : undefined;
        return {
          id: String(log.id || `m_${Math.random()}`),
          clientLogId: log.clientLogId,
          title: log.foodNameSnapshot || log.foodName || log.name || log.title || 'Logged Meal',
          category: (['Breakfast', 'Lunch', 'Snacks', 'Dinner'].includes(category) ? category : 'Lunch') as any,
          time: timeStr,
          calories: Math.round(log.calories || 0),
          macros: {
            protein: Math.round(log.protein || 0),
            carbs: Math.round(log.carbohydrates || log.carbs || 0),
            fat: Math.round(log.fat || log.fats || 0),
          },
          autoLoggedFromOrder: Boolean(log.orderItemId || log.autoLoggedFromOrder || log.isAutoLogged),
        };
      });

      // Keep diaryStore synchronized with authoritative server meals for today
      diaryActions.syncDayMeals(todayDateStr, mappedMeals);
      if (fetchedTargets.waterMl > 0) {
        diaryActions.setWaterGoalMl(fetchedTargets.waterMl);
      }

      // Normalize sugar summary & targets if present
      const goalSource = summary.goals || summary.nutritionGoal || authGoal || {};
      const sugarBlock = summary.sugar || {};
      const logsWithSugar = Array.isArray(rawFoodLogs)
        ? rawFoodLogs.filter(
            (l: any) =>
              (l.totalSugar !== null && l.totalSugar !== undefined) ||
              (l.addedSugar !== null && l.addedSugar !== undefined) ||
              (l.sugar !== null && l.sugar !== undefined)
          )
        : [];
      const summedTotalSugar = logsWithSugar.reduce(
        (acc: number, l: any) => acc + (Number(l.totalSugar ?? l.sugar ?? l.addedSugar) || 0),
        0
      );
      const summedAddedSugar = logsWithSugar.reduce(
        (acc: number, l: any) => acc + (Number(l.addedSugar) || 0),
        0
      );
      const sugarSummary: SugarData = {
        totalSugar:
          typeof sugarBlock.totalSugar === 'number'
            ? sugarBlock.totalSugar
            : logsWithSugar.length > 0
            ? Math.round(summedTotalSugar * 10) / 10
            : null,
        addedSugar:
          typeof sugarBlock.addedSugar === 'number'
            ? sugarBlock.addedSugar
            : logsWithSugar.length > 0
            ? Math.round(summedAddedSugar * 10) / 10
            : null,
        naturalSugar:
          typeof sugarBlock.naturalSugar === 'number' ? sugarBlock.naturalSugar : null,
        sugarTarget:
          sugarBlock.sugarTarget ??
          rawTargets.sugarTarget ??
          goalSource.sugarTarget ??
          null,
        addedSugarTarget:
          sugarBlock.addedSugarTarget ??
          rawTargets.addedSugarTarget ??
          goalSource.addedSugarTarget ??
          null,
        hasAnySugarData:
          typeof sugarBlock.hasAnySugarData === 'boolean'
            ? sugarBlock.hasAnySugarData
            : logsWithSugar.length > 0,
      };

      // Normalize water
      const waterVal =
        summary.water?.amountMl ??
        summary.water?.currentMl ??
        summary.waterLog?.amountMl ??
        summary.waterLog?.currentMl ??
        summary.waterMl;
      if (typeof waterVal === 'number' && waterVal >= 0) {
        setWaterMl(waterVal);
      }

      // Consumed macros
      const consumed = summary.consumed || {
        calories: mappedMeals.reduce((acc, m) => acc + m.calories, 0),
        protein: mappedMeals.reduce((acc, m) => acc + m.macros.protein, 0),
        carbs: mappedMeals.reduce((acc, m) => acc + m.macros.carbs, 0),
        fat: mappedMeals.reduce((acc, m) => acc + m.macros.fat, 0),
      };

      // Calculate consecutive logged days from backend summary/trends (0 for new users)
      let calculatedStreak = 0;
      if (Array.isArray(summary.trends) && summary.trends.length > 0) {
        const rev = [...summary.trends].reverse();
        for (let i = 0; i < rev.length; i++) {
          const day = rev[i];
          const dayHasLogs = (day.calories && day.calories > 0) || (i === 0 && mappedMeals.length > 0);
          if (dayHasLogs) {
            calculatedStreak++;
          } else if (i === 0) {
            continue;
          } else {
            break;
          }
        }
      } else if (mappedMeals.length > 0) {
        calculatedStreak = 1;
      }

      if (!nutritionGoal && (summary.nutritionGoal || summary.goals)) {
        authStore.updateGoals(summary.nutritionGoal || summary.goals).catch(() => {});
      }

      hasLoadedRef.current = true;
      setRemoteSummary({
        targets: fetchedTargets,
        consumed,
        meals: mappedMeals,
        waterMl: typeof waterVal === 'number' ? waterVal : undefined,
        streakDays: calculatedStreak,
        sugar: sugarSummary,
      });
    } catch (err: any) {
      setSummaryError(err?.message || 'Unable to sync nutrition summary. Pull to retry.');
    } finally {
      setIsInitialLoading(false);
      setRefreshing(false);
    }
  }, [todayDateStr, setWaterMl, authCalorieTarget, authProteinTarget, authCarbsTarget, authFatTarget, authWaterGoal, authGoal, nutritionGoal]);

  useEffect(() => {
    fetchSummary(false);
  }, [fetchSummary]);

  useEffect(() => {
    if (hasLoadedRef.current && (pathname === '/(track)' || pathname === '/(track)/index' || pathname === '/')) {
      fetchSummary(true);
    }
  }, [pathname, fetchSummary]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchSummary(true);
  }, [fetchSummary]);

  const calorieGoal =
    authCalorieTarget ||
    (remoteSummary?.targets?.calories && remoteSummary.targets.calories > 0 ? remoteSummary.targets.calories : null) ||
    (targets.calories && targets.calories > 0 ? targets.calories : null) ||
    0;
  // Merge remote meals with optimistic local todayMeals without duplicating server IDs
  const activeMeals = React.useMemo(() => {
    const remoteList = remoteSummary?.meals || [];
    const seen = new Set(remoteList.map((m) => m.id));
    const merged = [...remoteList];
    for (const m of todayMeals) {
      if (!seen.has(m.id)) {
        merged.push(m);
        seen.add(m.id);
      }
    }
    return merged;
  }, [remoteSummary?.meals, todayMeals]);

  const localCalories = todayMeals.reduce((acc, m) => acc + m.calories, 0);
  const foodCalories = activeMeals.reduce((acc, m) => acc + m.calories, 0) || localCalories || (remoteSummary?.consumed?.calories || 0);

  const burnCalories = telemetry.activeBurned || 0; // strictly real active calories burned
  // Remaining = Goal - Food Logged + Active Calories Burned
  const caloriesRemaining = calorieGoal > 0 ? Math.max(0, calorieGoal - foodCalories + burnCalories) : 0;

  const localCarbs = todayMeals.reduce((acc, m) => acc + m.macros.carbs, 0);
  const carbs = {
    current: activeMeals.reduce((acc, m) => acc + m.macros.carbs, 0) || localCarbs || (remoteSummary?.consumed?.carbs || 0),
    target: authCarbsTarget || (remoteSummary?.targets?.carbsGrams && remoteSummary.targets.carbsGrams > 0 ? remoteSummary.targets.carbsGrams : null) || (targets.carbsGrams && targets.carbsGrams > 0 ? targets.carbsGrams : null) || 0,
  };

  const localProtein = todayMeals.reduce((acc, m) => acc + m.macros.protein, 0);
  const protein = {
    current: activeMeals.reduce((acc, m) => acc + m.macros.protein, 0) || localProtein || (remoteSummary?.consumed?.protein || 0),
    target: authProteinTarget || (remoteSummary?.targets?.proteinGrams && remoteSummary.targets.proteinGrams > 0 ? remoteSummary.targets.proteinGrams : null) || (targets.proteinGrams && targets.proteinGrams > 0 ? targets.proteinGrams : null) || 0,
  };

  const localFat = todayMeals.reduce((acc, m) => acc + m.macros.fat, 0);
  const fat = {
    current: activeMeals.reduce((acc, m) => acc + m.macros.fat, 0) || localFat || (remoteSummary?.consumed?.fat || 0),
    target: authFatTarget || (remoteSummary?.targets?.fatGrams && remoteSummary.targets.fatGrams > 0 ? remoteSummary.targets.fatGrams : null) || (targets.fatGrams && targets.fatGrams > 0 ? targets.fatGrams : null) || 0,
  };
  const waterGoal = authWaterGoal || remoteSummary?.targets?.waterMl || targets.waterMl || 0;

  // Strictly compute streakDays from consecutive logged days (0 Day Streak for new accounts, never hardcoded 5)
  const dynamicStreakDays = React.useMemo(() => {
    // If user has no meals logged today, no active meals, and dateGroups empty, strictly 0
    if (activeMeals.length === 0 && todayMeals.length === 0 && dateGroups.length === 0) {
      return 0;
    }
    if (typeof remoteSummary?.streakDays === 'number') {
      return remoteSummary.streakDays;
    }
    return streakDays || 0;
  }, [remoteSummary, activeMeals.length, todayMeals.length, dateGroups.length, streakDays]);

  const nutritionScore = calculateNutritionScore(calorieGoal, protein.target);

  // Wire water logging (+250ml, +500ml) to POST /api/mobile/nutrition/water with Bearer auth & immediate refresh
  const handleLogWater = async (amount: number) => {
    const currentBase = typeof remoteSummary?.waterMl === 'number' ? Math.max(remoteSummary.waterMl, waterMl) : waterMl;
    const newTotal = Math.max(0, currentBase + amount);
    setWaterMl(newTotal);
    setRemoteSummary((prev) => (prev ? { ...prev, waterMl: newTotal } : prev));

    try {
      const token = await getAuthToken();
      if (!token) {
        setActiveNotice(`Water logged locally: ${(newTotal / 1000).toFixed(2)}L (sign in to sync)`);
        return;
      }

      setActiveNotice(`Hydration logged: +${amount}ml (Total: ${(newTotal / 1000).toFixed(2)}L)`);
      await apiRequestWithFallback('/api/mobile/nutrition/water', {
        method: 'POST',
        body: {
          date: todayDateStr,
          totalMl: newTotal,
          waterMl: newTotal,
          mode: 'set',
        },
        requireToken: true,
      });
    } catch (e) {
      console.warn('[WaterLog] Error syncing water:', e);
      setActiveNotice('Saved water locally. Pull to refresh when online.');
    } finally {
      fetchSummary(true);
    }
  };

  // 4 Primary Quick Action Buttons
  const quickActions = [
    {
      id: 'search',
      label: 'Search',
      icon: 'search-outline' as const,
      color: '#2F7D16',
      onPress: () => {
        setLoggerMode('search');
        setSelectedSlotForLog(undefined);
        setLoggerModalVisible(true);
      },
    },
    {
      id: 'snap',
      label: 'Snap',
      icon: 'camera-outline' as const,
      color: '#2F7D16',
      badge: 'AI',
      onPress: () => {
        setScannerModalVisible(true);
      },
    },
    {
      id: 'quick-add',
      label: 'Quick add',
      icon: 'flash-outline' as const,
      color: '#EA580C',
      onPress: () => {
        setLoggerMode('quick-add');
        setSelectedSlotForLog(undefined);
        setLoggerModalVisible(true);
      },
    },
    {
      id: 'water',
      label: 'Water',
      icon: 'water-outline' as const,
      color: '#0284C7',
      onPress: () => {
        handleLogWater(250);
      },
    },
  ];

  const handleLogNewMeal = (slot?: MealSlot | string) => {
    if (slot && ['Breakfast', 'Lunch', 'Snacks', 'Dinner'].includes(slot as string)) {
      setSelectedSlotForLog(slot as MealSlot);
    } else {
      setSelectedSlotForLog(undefined);
    }
    setLoggerMode('search');
    setLoggerModalVisible(true);
  };

  // Wire delete meal to DELETE /api/mobile/nutrition/food-log/[id]
  const handleMealPress = (meal: MealHistoryItem) => {
    Alert.alert(
      meal.title,
      `${meal.calories} kcal • P: ${meal.macros?.protein}g  C: ${meal.macros?.carbs}g  F: ${meal.macros?.fat}g\n\nManage this logged meal:`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Delete Meal',
          style: 'destructive',
          onPress: async () => {
            // Delete locally first for responsive UI
            diaryActions.deleteMeal(meal.id);
            setRemoteSummary((prev) => {
              if (!prev || !prev.meals) return prev;
              const nextMeals = prev.meals.filter((m) => m.id !== meal.id);
              return {
                ...prev,
                meals: nextMeals,
                consumed: {
                  calories: nextMeals.reduce((s, m) => s + m.calories, 0),
                  protein: nextMeals.reduce((s, m) => s + m.macros.protein, 0),
                  carbs: nextMeals.reduce((s, m) => s + m.macros.carbs, 0),
                  fat: nextMeals.reduce((s, m) => s + m.macros.fat, 0),
                },
              };
            });
            setActiveNotice(`Deleted: ${meal.title}`);

            try {
              const serverId = user?.id ? await deleteLocalDiaryEntry(user.id, meal.id) : null;
              await apiRequestWithFallback(`/api/mobile/nutrition/food-log/${serverId || meal.id}`, {
                method: 'DELETE',
                requireToken: true,
              });
            } catch (err) {
              console.warn('[DeleteMeal] Error syncing delete:', err);
            } finally {
              // Immediately invalidate/refresh summary state
              fetchSummary(true);
            }
          },
        },
      ]
    );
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
        {/* Top Streak & Nutrition Score Bar */}
        <View style={styles.topStatusRow}>
          {/* Streak Badge */}
          <View style={styles.streakBadge}>
            <Ionicons name="flame" size={14} color="#EA580C" style={{ marginRight: 4 }} />
            <Text style={styles.streakText}>
              {dynamicStreakDays > 0 ? `${dynamicStreakDays} Day Streak` : '0 Day Streak'}
            </Text>
          </View>

          {/* Nutrition Score Badge */}
          <View style={styles.scoreBadge}>
            <Ionicons name="ribbon" size={14} color="#2F7D16" style={{ marginRight: 4 }} />
            <Text style={styles.scoreText}>
              {nutritionScore !== null
                ? `Nutrition Score: ${nutritionScore}/100`
                : 'Nutrition Score: --'}
            </Text>
          </View>
        </View>

        {/* Guest Sign-In Banner */}
        {isGuest && (
          <View style={styles.sectionPad}>
            <AppCard variant="sage" padding="sm" style={styles.guestCtaCard}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.guestCtaTitle}>Browsing as Guest</Text>
                <Text style={styles.guestCtaSub}>
                  Sign in to sync your meals, sugar limits, hydration &amp; FuelPoints.
                </Text>
              </View>
              <AppButton
                label="Sign In"
                size="sm"
                variant="primary"
                onPress={() => router.push('/auth/login')}
              />
            </AppCard>
          </View>
        )}

        {/* Notice Banner */}
        {activeNotice && (
          <View style={styles.noticeBanner}>
            <Ionicons name="checkmark-circle" size={16} color="#2F7D16" style={{ marginRight: 8 }} />
            <Text style={styles.noticeText}>{activeNotice}</Text>
            <TouchableOpacity onPress={() => setActiveNotice(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.noticeDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Sync Error Banner */}
        {summaryError && !remoteSummary ? (
          <View style={styles.sectionPad}>
            <StateView
              variant="error"
              title="Couldn't sync today's diary"
              description={summaryError}
              actionLabel="Retry Sync"
              onAction={() => fetchSummary(false)}
            />
          </View>
        ) : null}

        {/* Hero Calorie Budget Circular Progress Ring & Macro Strips */}
        {isInitialLoading && !remoteSummary ? (
          <View style={styles.sectionPad}>
            <CardSkeleton height={160} style={{ marginBottom: 12 }} />
            <CardSkeleton height={95} />
          </View>
        ) : (
          <>
            {/* Remaining = Goal - Food Logged + Active Calories Burned */}
            <CalorieBudgetCard
              consumedCalories={foodCalories}
              targetCalories={calorieGoal}
              remaining={caloriesRemaining}
              activeBurned={burnCalories}
              streakDays={dynamicStreakDays}
              onPress={() => router.push('/(track)/activity')}
            />

            {/* 3-Column Macro Progress Strips */}
            <MacroRings
              carbs={carbs}
              protein={protein}
              fat={fat}
            />
          </>
        )}

        {/* Full-width Solid Forest Green Pill CTA Button: + Log New Meal */}
        <View style={styles.ctaContainer}>
          <AppButton
            label="Log New Meal"
            size="lg"
            fullWidth
            leftIcon={<Ionicons name="add" size={20} color="#FFFFFF" />}
            onPress={() => handleLogNewMeal()}
          />
        </View>

        {/* 4 Crisp Quick Action Buttons: Search, Snap (AI), Quick Add, Water */}
        <View style={styles.quickLogRow}>
          {quickActions.map((act) => (
            <TouchableOpacity
              key={act.id}
              activeOpacity={0.7}
              onPress={act.onPress}
              style={styles.quickLogButton}
            >
              <View style={styles.quickLogIconContainer}>
                <Ionicons name={act.icon} size={20} color={act.color} />
                {act.badge && (
                  <View style={styles.badgePill}>
                    <Text style={styles.badgePillText}>{act.badge}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.quickLogLabel}>{act.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Prominent FuelPoints Rewards Entry */}
        <View style={{ marginHorizontal: 16, marginBottom: 12 }}>
          <FuelPointsBanner />
        </View>

        {/* Live AI Health Coach Entry Card */}
        <View style={styles.sectionPad}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/(track)/coach')}
          >
            <AppCard variant="sage" padding="sm" style={styles.coachEntryCard}>
              <View style={styles.coachEntryLeft}>
                <View style={styles.coachEntryIcon}>
                  <Ionicons name="sparkles" size={18} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.coachEntryTitle}>NutriBooth AI Health Coach</Text>
                  <Text style={styles.coachEntrySub} numberOfLines={1}>
                    {protein.target > 0 && protein.current < protein.target
                      ? `${Math.max(0, protein.target - protein.current)}g protein left • Ask Coach for meal ideas`
                      : 'Ask for personalized meal, macro & recovery advice'}
                  </Text>
                </View>
              </View>
              <View style={styles.coachEntryCta}>
                <Text style={styles.coachEntryCtaText}>Chat</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.primaryDeep} />
              </View>
            </AppCard>
          </TouchableOpacity>
        </View>

        {/* Daily Hydration Water Tracker */}
        <View style={styles.waterSection}>
          <WaterTracker
            currentMl={waterMl}
            goalMl={waterGoal}
            onAddWater={(ml) => {
              handleLogWater(ml);
            }}
          />
        </View>

        {/* Daily Sugar & Added Sugar Tracker */}
        <View style={styles.waterSection}>
          <SugarTrackerCard
            sugar={remoteSummary?.sugar}
            loading={isInitialLoading && !remoteSummary}
            onTargetsUpdated={() => fetchSummary(true)}
          />
        </View>

        {/* Structured Meal History Diary Section with Real Empty States */}
        <MealDiarySection
          meals={activeMeals}
          groups={dateGroups}
          onPressMeal={handleMealPress}
          onAddMeal={(slot) => handleLogNewMeal(slot)}
          onLogMeal={(slot) => handleLogNewMeal(slot)}
          dailyCalorieBudget={calorieGoal}
        />
      </ScrollView>

      {/* Interactive Meal & Water Logger Modal */}
      <MealLoggerModal
        visible={loggerModalVisible}
        onClose={() => setLoggerModalVisible(false)}
        initialMode={loggerMode}
        initialSlot={selectedSlotForLog}
        onMealLogged={(meal) => {
          addMeal({
            id: meal.id,
            clientLogId: meal.clientLogId,
            title: meal.name,
            category: (selectedSlotForLog || meal.slot) as MealHistoryItem['category'],
            calories: meal.calories,
            macros: {
              protein: meal.protein,
              carbs: meal.carbs,
              fat: meal.fat,
            },
          });
          setActiveNotice(`Logged: ${meal.name} (${meal.calories} kcal)`);
          fetchSummary(true);
        }}
        onWaterLogged={(newTotalMl) => {
          setWaterMl(newTotalMl);
          setRemoteSummary((prev) => (prev ? { ...prev, waterMl: newTotalMl } : prev));
          setActiveNotice(`Water updated: ${(newTotalMl / 1000).toFixed(2)}L`);
          fetchSummary(true);
        }}
        initialWaterMl={waterMl}
        waterGoalMl={waterGoal}
      />

      {/* AI Snap-to-Calorie Meal Scanner Modal */}
      <MealScannerModal
        visible={scannerModalVisible}
        onClose={() => setScannerModalVisible(false)}
        onMealLogged={(meal) => {
          setActiveNotice(`AI Logged: ${meal.title} (${meal.calories} kcal)`);
          fetchSummary(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC', // Off-white canvas
  },
  scrollContent: {
    paddingBottom: 90,
  },
  topStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  streakBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FED7AA',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  streakText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#EA580C',
  },
  scoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  scoreText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  guestCtaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  guestCtaTitle: {
    fontSize: 13.5,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  guestCtaSub: {
    fontSize: 11.5,
    color: colors.text.secondary,
    marginTop: 2,
  },
  noticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.medium,
    color: '#2F7D16',
  },
  noticeDismiss: {
    fontSize: typography.sizes.sm,
    color: '#2F7D16',
    paddingLeft: spacing.sm,
  },
  ctaContainer: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  logMealCtaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2F7D16', // Solid Forest Green Pill
    paddingVertical: 14,
    borderRadius: radii.pill,
    shadowColor: '#2F7D16',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 2,
  },
  logMealCtaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: typography.fontFamilies.bold,
    letterSpacing: -0.2,
  },
  quickLogRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  quickLogButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLogIconContainer: {
    width: 48,
    height: 48,
    borderRadius: radii.round,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
    position: 'relative',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  badgePill: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#2F7D16',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: radii.pill,
  },
  badgePillText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  quickLogLabel: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.medium,
    color: '#374151',
    textAlign: 'center',
  },
  waterSection: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  sectionPad: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  coachEntryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  coachEntryLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  coachEntryIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachEntryTitle: {
    fontSize: 13.5,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  coachEntrySub: {
    fontSize: 11.5,
    color: colors.text.secondary,
    marginTop: 2,
  },
  coachEntryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  coachEntryCtaText: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
});
