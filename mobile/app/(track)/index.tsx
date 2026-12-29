import { deleteLocalDiaryEntry } from '../../src/services/offlineMealDb';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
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
import { colors, useThemeColors } from '../../src/theme/colors';
import { typography } from '../../src/theme/typography';
import { spacing } from '../../src/theme/spacing';
import { radii } from '../../src/theme/radii';
import { CalorieBudgetCard } from '../../src/components/CalorieBudgetCard';
import { MacroRings } from '../../src/components/MacroRings';
import { MealDiarySection, MealHistoryItem, TimelineSlot } from '../../src/components/MealDiarySection';
import { MealLoggerModal, MealSlot } from '../../src/components/MealLoggerModal';
import { MealScannerModal } from '../../src/components/MealScannerModal';
import { WaterTracker } from '../../src/components/health/WaterTracker';
import { SugarTrackerCard, SugarData } from '../../src/components/health/SugarTrackerCard';
import { FuelPointsBanner } from '../../src/components/rewards/FuelPointsBanner';
import { AppButton, AppCard, CardSkeleton, StateView } from '../../src/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useHealthSync } from '../../src/hooks/useHealthSync';
import { useDiaryStore, diaryActions, LoggedMeal, MealType } from '../../src/store/diaryStore';
import { useAuthStore } from '../../src/store/useAuthStore';
import { getLocalDateString } from '../../src/utils/date';
import { getAuthToken } from '../../src/services/apiClient';
import { apiRequestWithFallback } from '../../src/services/trackApi';

type LoggerMode = 'note' | 'search' | 'custom' | 'quick-add' | 'water';

function toTimelineSlot(slot?: string): TimelineSlot {
  const lower = (slot || '').toLowerCase();
  if (lower.includes('breakfast')) return 'Breakfast';
  if (lower.includes('dinner') || lower.includes('supper')) return 'Dinner';
  if (lower.includes('snack') || lower.includes('workout') || lower.includes('shake')) return 'Snacks';
  return 'Lunch';
}

function mealHistoryToLoggedMeal(item: MealHistoryItem, fallbackDateStr: string): LoggedMeal {
  return {
    ...item,
    dateStr: item.dateStr || fallbackDateStr,
    category: item.category || 'Lunch',
    macros: item.macros || { protein: 0, carbs: 0, fat: 0 },
  };
}

export default function TrackTodayScreen() {
  const themeColors = useThemeColors();
  const router = useRouter();
  const pathname = usePathname();
  const [activeNotice, setActiveNotice] = useState<string | null>(null);
  const [loggerModalVisible, setLoggerModalVisible] = useState(false);
  const [loggerMode, setLoggerMode] = useState<LoggerMode>('note');
  const [loggerInitialNote, setLoggerInitialNote] = useState<string | undefined>(undefined);
  const [editingMeals, setEditingMeals] = useState<LoggedMeal[] | null>(null);
  const [openKitchenInitially, setOpenKitchenInitially] = useState(false);
  const [scannerModalVisible, setScannerModalVisible] = useState(false);
  const [scannerSlot, setScannerSlot] = useState<TimelineSlot | undefined>(undefined);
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
    meals: allStoreMeals,
    todayMeals,
    selectedDateStr,
    waterMl,
    dateGroups,
    streakDays,
    calculateNutritionScore,
    addMeal,
    setWaterMl,
  } = useDiaryStore();

  const todayDateStr = getLocalDateString();
  const activeDateStr = selectedDateStr || todayDateStr;
  const isViewingToday = activeDateStr === todayDateStr;

  // Real hydrated data from GET /api/mobile/nutrition/summary?date=YYYY-MM-DD
  const [remoteSummary, setRemoteSummary] = useState<{
    dateStr?: string;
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
    trendDates?: string[];
  } | null>(null);
  const [remoteLoggedDates, setRemoteLoggedDates] = useState<string[]>([]);
  const [localDateMeals, setLocalDateMeals] = useState<LoggedMeal[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [isDateLoading, setIsDateLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const hasLoadedRef = useRef<boolean>(false);
  const activeRequestDateRef = useRef<string>(activeDateStr);

  const fetchSummary = useCallback(async (isPullRefresh = false, targetDate?: string) => {
    const dateToFetch = targetDate || activeDateStr;
    activeRequestDateRef.current = dateToFetch;

    // Load offline/pending entries immediately for the selected date
    const localPromise = diaryActions.loadDateFromLocal(dateToFetch).then((rows) => {
      if (activeRequestDateRef.current === dateToFetch) {
        setLocalDateMeals(rows || []);
      }
      return rows || [];
    }).catch(() => []);

    try {
      const token = await getAuthToken();
      if (!token) {
        await localPromise;
        setIsInitialLoading(false);
        setIsDateLoading(false);
        setRefreshing(false);
        setSummaryError(null);
        return;
      }

      if (!isPullRefresh) {
        if (!hasLoadedRef.current) {
          setIsInitialLoading(true);
        } else {
          setIsDateLoading(true);
        }
      }
      setSummaryError(null);

      const res = await apiRequestWithFallback(
        `/api/mobile/nutrition/summary?date=${dateToFetch}`,
        { method: 'GET', requireToken: true }
      );
      if (!res || activeRequestDateRef.current !== dateToFetch) {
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

      // Normalize meals/foodLogs (preserving Smart Meal Logger V2 fields)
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
          serverId: log.id ? String(log.id) : null,
          clientLogId: log.clientLogId || null,
          syncStatus: 'synced',
          dateStr: dateToFetch,
          loggedAt: log.loggedAt || undefined,
          foodName: log.foodNameSnapshot || log.foodName || log.name || log.title || undefined,
          foodItemId: log.foodItemId || log.catalogId || null,
          title: log.foodNameSnapshot || log.foodName || log.name || log.title || 'Logged Meal',
          category: (['Breakfast', 'Lunch', 'Snacks', 'Dinner'].includes(category) ? category : 'Lunch') as any,
          time: timeStr,
          quantity: typeof log.quantity === 'number' ? log.quantity : undefined,
          unit: log.unit || undefined,
          gramsCalculated: typeof log.gramsCalculated === 'number' ? log.gramsCalculated : null,
          noteText: log.noteText ?? null,
          photoUri: log.photoUri ?? null,
          mealGroupId: log.mealGroupId ?? null,
          logSource: log.logSource ?? null,
          portionMeta: log.portionMeta ?? null,
          variantHint: log.variantHint ?? null,
          isEstimated: typeof log.isEstimated === 'boolean' ? log.isEstimated : undefined,
          isVerified: typeof log.isVerified === 'boolean' ? log.isVerified : undefined,
          calories: Math.round(log.calories || 0),
          macros: {
            protein: Math.round(log.protein || 0),
            carbs: Math.round(log.carbohydrates || log.carbs || 0),
            fat: Math.round(log.fat || log.fats || 0),
          },
          autoLoggedFromOrder: Boolean(log.orderItemId || log.autoLoggedFromOrder || log.isAutoLogged),
        };
      });

      // Keep diaryStore synchronized with authoritative server meals for this date
      diaryActions.syncDayMeals(dateToFetch, mappedMeals);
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

      // Normalize water (update live store counter when viewing today)
      const waterVal =
        summary.water?.amountMl ??
        summary.water?.currentMl ??
        summary.waterLog?.amountMl ??
        summary.waterLog?.currentMl ??
        summary.waterMl;
      if (typeof waterVal === 'number' && waterVal >= 0 && dateToFetch === todayDateStr) {
        setWaterMl(waterVal);
      }

      // Consumed macros
      const consumed = summary.consumed || {
        calories: mappedMeals.reduce((acc, m) => acc + m.calories, 0),
        protein: mappedMeals.reduce((acc, m) => acc + m.macros.protein, 0),
        carbs: mappedMeals.reduce((acc, m) => acc + m.macros.carbs, 0),
        fat: mappedMeals.reduce((acc, m) => acc + m.macros.fat, 0),
      };

      // Collect dates with logged calories for calendar dots
      const trendDates: string[] = [];
      if (Array.isArray(summary.trends)) {
        for (const day of summary.trends) {
          const dStr = day?.date || day?.dateStr;
          if (typeof dStr === 'string' && day?.calories > 0) {
            trendDates.push(dStr.slice(0, 10));
          }
        }
      }
      if (mappedMeals.length > 0 && !trendDates.includes(dateToFetch)) {
        trendDates.push(dateToFetch);
      }
      if (trendDates.length > 0) {
        setRemoteLoggedDates((prev) => Array.from(new Set([...prev, ...trendDates])));
      }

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
        dateStr: dateToFetch,
        targets: fetchedTargets,
        consumed,
        meals: mappedMeals,
        waterMl: typeof waterVal === 'number' ? waterVal : undefined,
        streakDays: dateToFetch === todayDateStr ? calculatedStreak : undefined,
        sugar: sugarSummary,
        trendDates,
      });
    } catch (err: any) {
      await localPromise;
      if (activeRequestDateRef.current === dateToFetch) {
        setSummaryError(err?.message || 'Unable to sync nutrition summary. Pull to retry.');
      }
    } finally {
      if (activeRequestDateRef.current === dateToFetch) {
        setIsInitialLoading(false);
        setIsDateLoading(false);
        setRefreshing(false);
      }
    }
  }, [activeDateStr, todayDateStr, setWaterMl, authCalorieTarget, authProteinTarget, authCarbsTarget, authFatTarget, authWaterGoal, authGoal, nutritionGoal]);

  useEffect(() => {
    fetchSummary(false, activeDateStr);
  }, [fetchSummary, activeDateStr]);

  useEffect(() => {
    if (hasLoadedRef.current && (pathname === '/track' || pathname === '/(track)' || pathname === '/(track)/index' || pathname === '/')) {
      fetchSummary(true, activeDateStr);
    }
  }, [pathname, fetchSummary, activeDateStr]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    fetchSummary(true, activeDateStr);
  }, [fetchSummary, activeDateStr]);

  const handleDateChange = useCallback((nextDateStr: string) => {
    if (!nextDateStr || nextDateStr === activeDateStr) return;
    diaryActions.setSelectedDate(nextDateStr);
    setSummaryError(null);
  }, [activeDateStr]);

  const calorieGoal =
    authCalorieTarget ||
    (remoteSummary?.targets?.calories && remoteSummary.targets.calories > 0 ? remoteSummary.targets.calories : null) ||
    (targets.calories && targets.calories > 0 ? targets.calories : null) ||
    0;

  // Meals for the currently selected date from Zustand store (includes optimistic + hydrated local V2 metadata)
  const storeMealsForActiveDate = useMemo(
    () => allStoreMeals.filter((m) => m.dateStr === activeDateStr),
    [allStoreMeals, activeDateStr]
  );

  // Merge remote meals (only when matching activeDateStr) with local/optimistic meals without duplicating IDs
  const activeMeals = useMemo(() => {
    const remoteList =
      remoteSummary?.dateStr === activeDateStr && Array.isArray(remoteSummary.meals)
        ? remoteSummary.meals
        : [];
    const storeByKey = new Map<string, LoggedMeal>();
    for (const m of storeMealsForActiveDate) {
      if (m.id) storeByKey.set(m.id, m);
      if (m.clientLogId) storeByKey.set(m.clientLogId, m);
      if (m.serverId) storeByKey.set(m.serverId, m);
    }

    const seen = new Set<string>();
    const merged: MealHistoryItem[] = [];

    for (const rm of remoteList) {
      const localMatch =
        storeByKey.get(rm.id) ||
        (rm.clientLogId ? storeByKey.get(rm.clientLogId) : undefined) ||
        (rm.serverId ? storeByKey.get(rm.serverId) : undefined);
      const enriched: MealHistoryItem = localMatch
        ? {
            ...localMatch,
            ...rm,
            noteText: rm.noteText ?? localMatch.noteText ?? null,
            photoUri: rm.photoUri ?? localMatch.photoUri ?? null,
            mealGroupId: rm.mealGroupId ?? localMatch.mealGroupId ?? null,
            logSource: rm.logSource ?? localMatch.logSource ?? null,
            portionMeta: rm.portionMeta ?? localMatch.portionMeta ?? null,
            variantHint: rm.variantHint ?? localMatch.variantHint ?? null,
            isEstimated: rm.isEstimated ?? localMatch.isEstimated,
            gramsCalculated: rm.gramsCalculated ?? localMatch.gramsCalculated ?? null,
            isVerified: rm.isVerified ?? localMatch.isVerified,
            foodName: rm.foodName || localMatch.foodName,
            foodItemId: rm.foodItemId ?? localMatch.foodItemId ?? null,
            quantity: rm.quantity ?? localMatch.quantity,
            unit: rm.unit || localMatch.unit,
          }
        : rm;
      merged.push(enriched);
      if (enriched.id) seen.add(enriched.id);
      if (enriched.clientLogId) seen.add(enriched.clientLogId);
      if (enriched.serverId) seen.add(enriched.serverId);
    }

    const localCandidates = [...storeMealsForActiveDate, ...localDateMeals];
    for (const m of localCandidates) {
      const alreadySeen =
        (m.id && seen.has(m.id)) ||
        (m.clientLogId && seen.has(m.clientLogId)) ||
        (m.serverId && seen.has(m.serverId));
      if (!alreadySeen) {
        merged.push(m);
        if (m.id) seen.add(m.id);
        if (m.clientLogId) seen.add(m.clientLogId);
        if (m.serverId) seen.add(m.serverId);
      }
    }
    return merged;
  }, [remoteSummary?.dateStr, remoteSummary?.meals, storeMealsForActiveDate, localDateMeals, activeDateStr]);

  const recentDates = useMemo(() => {
    const localDates = diaryActions.recentDiaryDates();
    return Array.from(new Set([...localDates, ...remoteLoggedDates]));
  }, [allStoreMeals, remoteLoggedDates]);

  const summaryMatchesDate = remoteSummary?.dateStr === activeDateStr;
  const foodCalories =
    activeMeals.reduce((acc, m) => acc + (m.calories || 0), 0) ||
    (summaryMatchesDate ? remoteSummary?.consumed?.calories || 0 : 0);

  const burnCalories = isViewingToday ? telemetry.activeBurned || 0 : 0; // strictly real active calories burned
  // Remaining = Goal - Food Logged + Active Calories Burned
  const caloriesRemaining = calorieGoal > 0 ? Math.max(0, calorieGoal - foodCalories + burnCalories) : 0;

  const carbs = {
    current:
      activeMeals.reduce((acc, m) => acc + (m.macros?.carbs || 0), 0) ||
      (summaryMatchesDate ? remoteSummary?.consumed?.carbs || 0 : 0),
    target: authCarbsTarget || (remoteSummary?.targets?.carbsGrams && remoteSummary.targets.carbsGrams > 0 ? remoteSummary.targets.carbsGrams : null) || (targets.carbsGrams && targets.carbsGrams > 0 ? targets.carbsGrams : null) || 0,
  };

  const protein = {
    current:
      activeMeals.reduce((acc, m) => acc + (m.macros?.protein || 0), 0) ||
      (summaryMatchesDate ? remoteSummary?.consumed?.protein || 0 : 0),
    target: authProteinTarget || (remoteSummary?.targets?.proteinGrams && remoteSummary.targets.proteinGrams > 0 ? remoteSummary.targets.proteinGrams : null) || (targets.proteinGrams && targets.proteinGrams > 0 ? targets.proteinGrams : null) || 0,
  };

  const fat = {
    current:
      activeMeals.reduce((acc, m) => acc + (m.macros?.fat || 0), 0) ||
      (summaryMatchesDate ? remoteSummary?.consumed?.fat || 0 : 0),
    target: authFatTarget || (remoteSummary?.targets?.fatGrams && remoteSummary.targets.fatGrams > 0 ? remoteSummary.targets.fatGrams : null) || (targets.fatGrams && targets.fatGrams > 0 ? targets.fatGrams : null) || 0,
  };
  const waterGoal = authWaterGoal || remoteSummary?.targets?.waterMl || targets.waterMl || 0;

  // Strictly compute streakDays from consecutive logged days (0 Day Streak for new accounts, never hardcoded 5)
  const dynamicStreakDays = React.useMemo(() => {
    if (activeMeals.length === 0 && todayMeals.length === 0 && dateGroups.length === 0) {
      return 0;
    }
    if (typeof remoteSummary?.streakDays === 'number') {
      return remoteSummary.streakDays;
    }
    return streakDays || 0;
  }, [remoteSummary, activeMeals.length, todayMeals.length, dateGroups.length, streakDays]);

  const nutritionScore = calculateNutritionScore(calorieGoal, protein.target, foodCalories, protein.current);

  const openLogger = useCallback(
    (mode: LoggerMode = 'note', slot?: MealSlot | string, initialNote?: string) => {
      const normalizedSlot = slot
        ? (['Breakfast', 'Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Snacks'].includes(slot as string)
            ? (slot as MealSlot)
            : toTimelineSlot(slot as string))
        : undefined;
      setLoggerMode(mode);
      setSelectedSlotForLog(normalizedSlot);
      setLoggerInitialNote(initialNote);
      setEditingMeals(null);
      setOpenKitchenInitially(false);
      setLoggerModalVisible(true);
    },
    []
  );

  const openEditor = useCallback((mealsToEdit: MealHistoryItem[]) => {
    if (!mealsToEdit || mealsToEdit.length === 0) return;
    const mapped = mealsToEdit.map((m) => mealHistoryToLoggedMeal(m, activeDateStr));
    setEditingMeals(mapped);
    setSelectedSlotForLog(toTimelineSlot(mapped[0].category));
    setLoggerMode('note');
    setLoggerInitialNote(mapped[0].noteText || undefined);
    setOpenKitchenInitially(false);
    setLoggerModalVisible(true);
  }, [activeDateStr]);

  const openKitchen = useCallback(() => {
    setEditingMeals(null);
    setLoggerInitialNote(undefined);
    setOpenKitchenInitially(true);
    setLoggerMode('note');
    setLoggerModalVisible(true);
  }, []);

  const openScanner = useCallback((slot?: TimelineSlot) => {
    setScannerSlot(slot);
    setScannerModalVisible(true);
  }, []);

  // Wire water logging (+250ml, +500ml) to POST /api/mobile/nutrition/water with Bearer auth & immediate refresh
  const handleLogWater = async (amount: number) => {
    const newTotal = Math.max(0, waterMl + amount);
    setWaterMl(newTotal);
    setRemoteSummary((prev) => (prev ? { ...prev, waterMl: newTotal } : prev));

    try {
      const token = await getAuthToken();
      if (!token) {
        setActiveNotice(`Water logged locally: ${(newTotal / 1000).toFixed(2)}L (sign in to sync)`);
        return;
      }

      setActiveNotice(`Hydration logged: ${amount > 0 ? '+' : ''}${amount}ml (Total: ${(newTotal / 1000).toFixed(2)}L)`);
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
    }
  };

  // 4 Primary Quick Action Buttons
  const quickActions = [
    {
      id: 'search',
      label: 'Search',
      icon: 'search-outline' as const,
      color: themeColors.primary,
      onPress: () => openLogger('search'),
    },
    {
      id: 'snap',
      label: 'Snap',
      icon: 'camera-outline' as const,
      color: themeColors.primary,
      badge: 'AI',
      onPress: () => openScanner(),
    },
    {
      id: 'quick-add',
      label: 'Quick add',
      icon: 'flash-outline' as const,
      color: themeColors.coral,
      onPress: () => openLogger('custom'),
    },
    {
      id: 'water',
      label: 'Water',
      icon: 'water-outline' as const,
      color: themeColors.status.info,
      onPress: () => openLogger('water'),
    },
  ];

  const handleLogNewMeal = (slot?: MealSlot | string) => {
    openLogger('note', slot);
  };

  // Wire single meal delete to DELETE /api/mobile/nutrition/food-log/[id]
  const handleDeleteMeal = useCallback(async (mealId: string, meal?: MealHistoryItem) => {
    diaryActions.deleteMeal(mealId);
    setLocalDateMeals((prev) => prev.filter((m) => m.id !== mealId && m.clientLogId !== mealId && m.serverId !== mealId));
    setRemoteSummary((prev) => {
      if (!prev || !prev.meals) return prev;
      const nextMeals = prev.meals.filter((m) => m.id !== mealId && m.clientLogId !== mealId && m.serverId !== mealId);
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
    if (meal?.title) {
      setActiveNotice(`Deleted: ${meal.title}`);
    }

    try {
      const serverId = user?.id ? await deleteLocalDiaryEntry(user.id, mealId) : null;
      if (!serverId && meal?.clientLogId === mealId && !meal?.serverId) return;
      await apiRequestWithFallback(`/api/mobile/nutrition/food-log/${serverId || meal?.serverId || mealId}`, {
        method: 'DELETE',
        requireToken: true,
      });
    } catch (err) {
      console.warn('[DeleteMeal] Error syncing delete:', err);
    } finally {
      fetchSummary(true, activeDateStr);
    }
  }, [user?.id, fetchSummary, activeDateStr]);

  // Repeat a meal or meal group directly into TODAY
  const handleRepeatMeals = useCallback(async (mealsToRepeat: MealHistoryItem[], targetSlot: TimelineSlot) => {
    if (!mealsToRepeat || mealsToRepeat.length === 0) return;
    try {
      const logged = mealsToRepeat.map((m) => mealHistoryToLoggedMeal(m, activeDateStr));
      await diaryActions.repeatMealGroup(logged, targetSlot as MealType, todayDateStr);
      const totalKcal = Math.round(mealsToRepeat.reduce((s, m) => s + (m.calories || 0), 0));
      setActiveNotice(
        mealsToRepeat.length > 1
          ? `Repeated ${mealsToRepeat.length} items to today's ${targetSlot} (${totalKcal} kcal)`
          : `Repeated "${mealsToRepeat[0].foodName || mealsToRepeat[0].title}" to today's ${targetSlot}`
      );
      if (isViewingToday) {
        fetchSummary(true, todayDateStr);
      } else {
        diaryActions.setSelectedDate(todayDateStr);
      }
    } catch (err: any) {
      setActiveNotice(err?.message || 'Could not repeat meal. Please try again.');
    }
  }, [activeDateStr, todayDateStr, isViewingToday, fetchSummary]);

  // Preserve tap-to-manage Alert fallback with Edit + Delete
  const handleMealPress = (meal: MealHistoryItem) => {
    Alert.alert(
      meal.foodName || meal.title,
      `${meal.calories} kcal • P: ${meal.macros?.protein}g  C: ${meal.macros?.carbs}g  F: ${meal.macros?.fat}g\n\nManage this logged meal:`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Edit Meal',
          onPress: () => openEditor([meal]),
        },
        {
          text: 'Delete Meal',
          style: 'destructive',
          onPress: () => handleDeleteMeal(meal.id, meal),
        },
      ]
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: themeColors.canvas }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[themeColors.primary]}
            tintColor={themeColors.primary}
          />
        }
      >
        {/* Top Streak & Nutrition Score Bar */}
        <View style={styles.topStatusRow}>
          {/* Streak Badge */}
          <View style={styles.streakBadge}>
            <Ionicons name="flame" size={14} color={themeColors.coral} style={{ marginRight: 4 }} />
            <Text style={styles.streakText}>
              {dynamicStreakDays > 0 ? `${dynamicStreakDays} Day Streak` : '0 Day Streak'}
            </Text>
          </View>

          {/* Nutrition Score Badge */}
          <View style={styles.scoreBadge}>
            <Ionicons name="ribbon" size={14} color={themeColors.primary} style={{ marginRight: 4 }} />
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
            <Ionicons name="checkmark-circle" size={16} color={themeColors.primary} style={{ marginRight: 8 }} />
            <Text accessibilityLiveRegion="polite" style={styles.noticeText}>{activeNotice}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={() => setActiveNotice(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.noticeDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Sync Error Banner */}
        {summaryError && !summaryMatchesDate ? (
          <View style={styles.sectionPad}>
            {activeMeals.length > 0 ? (
              <AppCard variant="sage" padding="sm" style={styles.offlineBannerCard}>
                <View style={styles.offlineBannerRow}>
                  <Ionicons
                    name="cloud-offline-outline"
                    size={18}
                    color={themeColors.status.warning}
                    style={{ marginRight: 8 }}
                  />
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.guestCtaTitle}>Showing saved local entries</Text>
                    <Text style={styles.guestCtaSub} numberOfLines={2}>
                      {summaryError}
                    </Text>
                  </View>
                  <AppButton
                    label="Retry"
                    size="sm"
                    variant="secondary"
                    onPress={() => fetchSummary(false, activeDateStr)}
                  />
                </View>
              </AppCard>
            ) : (
              <StateView
                variant="error"
                title={`Couldn't sync ${isViewingToday ? "today's" : activeDateStr} diary`}
                description={summaryError}
                actionLabel="Retry Sync"
                onAction={() => fetchSummary(false, activeDateStr)}
              />
            )}
          </View>
        ) : null}

        {/* Hero Calorie Budget Circular Progress Ring & Macro Strips */}
        {(isInitialLoading && !remoteSummary) || (isDateLoading && !summaryMatchesDate && activeMeals.length === 0) ? (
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
            onPress={() => openLogger('note')}
          />
        </View>

        {/* 4 Crisp Quick Action Buttons: Search, Snap (AI), Quick Add, Water */}
        <View style={styles.quickLogRow}>
          {quickActions.map((act) => (
            <TouchableOpacity
              accessibilityRole="button"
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
            accessibilityRole="button"
            activeOpacity={0.85}
            onPress={() => router.push('/(track)/coach')}
          >
            <AppCard variant="default" padding="sm" style={styles.coachEntryCard}>
              <View style={styles.coachEntryLeft}>
                <View style={styles.coachEntryIcon}>
                  <Ionicons name="sparkles" size={18} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.coachEntryTitle}>NutriBooth AI Health Coach</Text>
                  <Text style={styles.coachEntrySub} numberOfLines={2}>
                    {protein.target > 0 && protein.current < protein.target
                      ? `${Math.max(0, protein.target - protein.current)}g protein left • Ask Coach for meal ideas`
                      : 'Ask for personalized meal, macro & recovery advice'}
                  </Text>
                </View>
              </View>
              <View style={styles.coachEntryCta}>
                <Text style={styles.coachEntryCtaText}>Chat</Text>
                <Ionicons name="chevron-forward" size={14} color={themeColors.primaryDeep} />
              </View>
            </AppCard>
          </TouchableOpacity>
        </View>

        {/* Daily Hydration Water Tracker */}
        <View style={styles.waterSection}>
          <WaterTracker
            currentMl={waterMl}
            goalMl={waterGoal}
            onAddWater={handleLogWater}
            onSetGoal={() => router.push('/(track)/profile')}
          />
        </View>

        {/* Daily Sugar & Added Sugar Tracker */}
        <View style={styles.waterSection}>
          <SugarTrackerCard
            sugar={summaryMatchesDate ? remoteSummary?.sugar : undefined}
            loading={isInitialLoading && !remoteSummary}
            onTargetsUpdated={() => fetchSummary(true, activeDateStr)}
          />
        </View>

        {/* Editorial Food Diary Timeline Section */}
        <MealDiarySection
          meals={activeMeals}
          groups={dateGroups}
          selectedDateStr={activeDateStr}
          onDateChange={handleDateChange}
          recentDates={recentDates}
          isLoadingDate={isDateLoading}
          onRecordMeal={(slot, mode, initialNote) => openLogger(mode || 'note', slot, initialNote)}
          onEditMeals={openEditor}
          onRepeatMeals={handleRepeatMeals}
          onScanMeal={openScanner}
          onOpenKitchen={openKitchen}
          onPressMeal={handleMealPress}
          onAddMeal={(slot) => handleLogNewMeal(slot)}
          onLogMeal={(slot) => handleLogNewMeal(slot)}
          onDeleteMeal={handleDeleteMeal}
          dailyCalorieBudget={calorieGoal}
        />
      </ScrollView>

      {/* Interactive Smart Meal Logger V2 & Water Modal */}
      <MealLoggerModal
        visible={loggerModalVisible}
        onClose={() => {
          setLoggerModalVisible(false);
          setEditingMeals(null);
          setOpenKitchenInitially(false);
          setLoggerInitialNote(undefined);
        }}
        initialMode={loggerMode}
        initialSlot={selectedSlotForLog}
        initialNote={loggerInitialNote}
        initialDateStr={activeDateStr}
        editingMeals={editingMeals}
        openKitchenInitially={openKitchenInitially}
        onRequestPhotoScan={(slot) => {
          setLoggerModalVisible(false);
          setEditingMeals(null);
          setOpenKitchenInitially(false);
          setScannerSlot(toTimelineSlot(slot));
          setScannerModalVisible(true);
        }}
        onSuccess={(info) => {
          if (info) {
            setActiveNotice(
              info.count > 1
                ? `Logged ${info.count} items to ${info.mealType} (${Math.round(info.totalCalories)} kcal)`
                : `Saved ${info.mealType} (${Math.round(info.totalCalories)} kcal)`
            );
            fetchSummary(true, info.dateStr || activeDateStr);
          } else {
            fetchSummary(true, activeDateStr);
          }
        }}
        onMealLogged={(meal) => {
          addMeal({
            id: meal.id,
            clientLogId: meal.clientLogId,
            title: meal.name,
            category: (selectedSlotForLog || meal.slot) as MealHistoryItem['category'],
            dateStr: activeDateStr,
            calories: meal.calories,
            macros: {
              protein: meal.protein,
              carbs: meal.carbs,
              fat: meal.fat,
            },
          });
          setActiveNotice(`Logged: ${meal.name} (${meal.calories} kcal)`);
          fetchSummary(true, activeDateStr);
        }}
        onWaterLogged={(newTotalMl) => {
          setWaterMl(newTotalMl);
          setRemoteSummary((prev) => (prev ? { ...prev, waterMl: newTotalMl } : prev));
          setActiveNotice(`Water updated: ${(newTotalMl / 1000).toFixed(2)}L`);
          fetchSummary(true, activeDateStr);
        }}
        initialWaterMl={waterMl}
        waterGoalMl={waterGoal}
      />

      {/* AI Snap-to-Calorie Meal Scanner Modal */}
      <MealScannerModal
        visible={scannerModalVisible}
        onClose={() => {
          setScannerModalVisible(false);
          setScannerSlot(undefined);
        }}
        onMealLogged={(meal) => {
          setActiveNotice(
            `AI Logged${scannerSlot ? ` (${scannerSlot})` : ''}: ${meal.title} (${meal.calories} kcal)`
          );
          fetchSummary(true, activeDateStr);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  scrollContent: {
    paddingBottom: 96,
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
    backgroundColor: colors.rewardsGoldBg,
    borderWidth: 1,
    borderColor: '#EBD9A8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  streakText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: colors.status.warning,
  },
  scoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  scoreText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: colors.primary,
  },
  guestCtaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  offlineBannerCard: {
    borderColor: '#EBD9A8',
    backgroundColor: colors.rewardsGoldBg,
  },
  offlineBannerRow: {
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
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: colors.border,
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
    color: colors.primary,
  },
  noticeDismiss: {
    fontSize: typography.sizes.sm,
    color: colors.primary,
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
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: radii.pill,
    shadowColor: colors.primaryDeep,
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
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
    position: 'relative',
    shadowColor: colors.primaryDeep,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  badgePill: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: colors.primary,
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
    color: colors.text.primary,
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
