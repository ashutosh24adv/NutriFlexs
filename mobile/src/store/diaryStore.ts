import { useState, useEffect } from 'react';
import { MealHistoryItem, MealDateGroup } from '../components/MealDiarySection';
import { getLocalDiaryEntries, MealSyncStatus } from '../services/offlineMealDb';
import { registerMealSyncCallbacks } from '../services/mealSyncService';

export interface DiaryEntryMeal extends MealHistoryItem {
  dateStr: string; // YYYY-MM-DD
  clientLogId?: string | null;
  serverId?: string | null;
  syncStatus?: MealSyncStatus;
}

export interface DiaryState {
  meals: DiaryEntryMeal[];
  waterMl: number;
  waterGoalMl: number;
}

const INITIAL_STATE: DiaryState = {
  meals: [], // 100% Real - Zero mock fallback meals
  waterMl: 0, // Real starting water
  waterGoalMl: 3000,
};

let state: DiaryState = INITIAL_STATE;
const listeners = new Set<(s: DiaryState) => void>();

function notify() {
  for (const listener of listeners) {
    listener(state);
  }
}

import { getLocalDateString } from '../utils/date';

function getTodayDateStr(): string {
  return getLocalDateString();
}

function formatCategoryFromMealType(raw?: string): MealHistoryItem['category'] {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('breakfast')) return 'Breakfast';
  if (lower.includes('morning')) return 'Morning Snack';
  if (lower.includes('evening')) return 'Evening Snack';
  if (lower.includes('snack')) return 'Snacks';
  if (lower.includes('dinner')) return 'Dinner';
  return 'Lunch';
}

function formatTimeFromIso(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const hours = valid.getHours();
  const minutes = valid.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const formattedHours = hours % 12 || 12;
  return `${formattedHours}:${minutes} ${ampm}`;
}

export const diaryActions = {
  addMeal: (meal: {
    id?: string;
    clientLogId?: string | null;
    serverId?: string | null;
    syncStatus?: MealSyncStatus;
    title: string;
    category?: MealHistoryItem['category'];
    calories: number;
    macros: { protein: number; carbs: number; fat: number };
    autoLoggedFromOrder?: boolean;
    dateStr?: string;
    loggedAt?: string;
  }) => {
    const today = getTodayDateStr();
    const timeStr = formatTimeFromIso(meal.loggedAt);
    const id =
      meal.clientLogId ||
      meal.id ||
      `m_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    const newMeal: DiaryEntryMeal = {
      id,
      clientLogId: meal.clientLogId || null,
      serverId: meal.serverId || null,
      syncStatus: meal.syncStatus || 'pending',
      category: meal.category || 'Lunch',
      categoryLabel: `${meal.category || 'Lunch'} • ${timeStr}`,
      time: timeStr,
      title: meal.title,
      calories: Math.max(0, meal.calories),
      macros: {
        protein: Math.max(0, meal.macros.protein),
        carbs: Math.max(0, meal.macros.carbs),
        fat: Math.max(0, meal.macros.fat),
      },
      autoLoggedFromOrder: !!meal.autoLoggedFromOrder,
      dateStr: meal.dateStr || today,
    };

    // Prevent duplicate entries by clientLogId / id
    const filtered = state.meals.filter(
      (m) => m.id !== id && (!meal.clientLogId || m.clientLogId !== meal.clientLogId)
    );

    state = {
      ...state,
      meals: [newMeal, ...filtered],
    };
    notify();
    return id;
  },

  replaceMealId: (oldId: string, newId: string) => {
    if (!oldId || !newId || oldId === newId) return;
    let changed = false;
    const nextMeals = state.meals.map((m) => {
      if (m.id === oldId) {
        changed = true;
        return { ...m, id: newId };
      }
      return m;
    });
    if (changed) {
      state = { ...state, meals: nextMeals };
      notify();
    }
  },

  syncDayMeals: (dateStr: string, serverMeals: MealHistoryItem[]) => {
    const serverIds = new Set(serverMeals.flatMap((m) => [m.id, m.clientLogId]));
    const otherDayMeals = state.meals.filter((m) => m.dateStr !== dateStr);
    // Keep only offline-local entries not yet assigned a server UUID and not matching a freshly synced server item
    const localOfflineMeals = state.meals.filter(
      (m) => m.dateStr === dateStr && !serverIds.has(m.id) &&
        (m.id.startsWith('local_') || (!!m.clientLogId && !serverIds.has(m.clientLogId) && !m.serverId))
    );
    const syncedEntries: DiaryEntryMeal[] = serverMeals.map((m) => ({
      ...m,
      dateStr,
    }));

    state = {
      ...state,
      meals: [...syncedEntries, ...localOfflineMeals, ...otherDayMeals],
    };
    notify();
  },

  hydrateForUser: async (userId: string) => {
    if (!userId) {
      state = { ...INITIAL_STATE };
      notify();
      return;
    }
    try {
      const rows = await getLocalDiaryEntries(userId);
      const mapped: DiaryEntryMeal[] = rows.map((r) => {
        const cat = formatCategoryFromMealType(r.mealType);
        const timeStr = formatTimeFromIso(r.loggedAt);
        const hasQtyInName = r.foodName.includes('(');
        const title = hasQtyInName
          ? r.foodName
          : `${r.foodName} (${r.quantity}× ${r.unit || 'serving'})`;
        return {
          id: r.clientLogId,
          clientLogId: r.clientLogId,
          serverId: r.serverId || null,
          syncStatus: r.syncStatus,
          category: cat,
          categoryLabel: `${cat} • ${timeStr}`,
          time: timeStr,
          title,
          calories: Math.round(r.calories),
          macros: {
            protein: Math.round(r.protein * 10) / 10,
            carbs: Math.round(r.carbs * 10) / 10,
            fat: Math.round(r.fat * 10) / 10,
          },
          autoLoggedFromOrder: Boolean(r.autoLoggedFromOrder),
          dateStr: r.dateKey,
        };
      });
      state = {
        ...state,
        meals: mapped,
      };
      notify();
    } catch (err) {
      console.warn('[diaryActions.hydrateForUser error]:', err);
    }
  },

  clearAll: () => {
    state = { ...INITIAL_STATE };
    notify();
  },
  clearInMemory: () => {
    state = { ...INITIAL_STATE };
    notify();
  },

  markSynced: (clientLogId: string, serverId?: string | null) => {
    let changed = false;
    const nextMeals = state.meals.map((m) => {
      if (m.clientLogId === clientLogId || m.id === clientLogId) {
        changed = true;
        return {
          ...m,
          syncStatus: 'synced' as MealSyncStatus,
          id: serverId || m.id,
          serverId: serverId || m.serverId,
        };
      }
      return m;
    });
    if (changed) {
      state = { ...state, meals: nextMeals };
      notify();
    }
  },

  markSyncFailed: (clientLogId: string) => {
    let changed = false;
    const nextMeals = state.meals.map((m) => {
      if (m.clientLogId === clientLogId || m.id === clientLogId) {
        changed = true;
        return { ...m, syncStatus: 'failed' as MealSyncStatus };
      }
      return m;
    });
    if (changed) {
      state = { ...state, meals: nextMeals };
      notify();
    }
  },

  deleteMeal: (id: string) => {
    state = {
      ...state,
      meals: state.meals.filter(
        (m) => m.id !== id && m.clientLogId !== id && m.serverId !== id
      ),
    };
    notify();
  },

  addWater: (ml: number) => {
    state = {
      ...state,
      waterMl: Math.max(0, state.waterMl + ml),
    };
    notify();
  },

  setWaterMl: (ml: number) => {
    state = {
      ...state,
      waterMl: Math.max(0, ml),
    };
    notify();
  },

  setWaterGoalMl: (goalMl: number) => {
    state = {
      ...state,
      waterGoalMl: Math.max(500, goalMl),
    };
    notify();
  },

  resetToday: () => {
    const today = getTodayDateStr();
    state = {
      ...state,
      meals: state.meals.filter((m) => m.dateStr !== today),
      waterMl: 0,
    };
    notify();
  },
};

export function useDiaryStore() {
  const [currentState, setCurrentState] = useState<DiaryState>(state);

  useEffect(() => {
    listeners.add(setCurrentState);
    return () => {
      listeners.delete(setCurrentState);
    };
  }, []);

  const todayStr = getTodayDateStr();
  const todayMeals = currentState.meals.filter((m) => m.dateStr === todayStr);

  const todayCalories = todayMeals.reduce((acc, m) => acc + m.calories, 0);
  const todayProtein = todayMeals.reduce((acc, m) => acc + m.macros.protein, 0);
  const todayCarbs = todayMeals.reduce((acc, m) => acc + m.macros.carbs, 0);
  const todayFat = todayMeals.reduce((acc, m) => acc + m.macros.fat, 0);

  // Group meals by date for MealDiarySection
  const dateGroups: MealDateGroup[] = [];
  const groupedByDate: Record<string, DiaryEntryMeal[]> = {};

  for (const meal of currentState.meals) {
    if (!groupedByDate[meal.dateStr]) {
      groupedByDate[meal.dateStr] = [];
    }
    groupedByDate[meal.dateStr].push(meal);
  }

  const sortedDates = Object.keys(groupedByDate).sort((a, b) => b.localeCompare(a));
  for (const d of sortedDates) {
    const mealsForDate = groupedByDate[d];
    const totalCal = mealsForDate.reduce((sum, m) => sum + m.calories, 0);
    const isToday = d === todayStr;
    const dateLabel = isToday ? 'Today' : d;
    dateGroups.push({
      date: dateLabel,
      totalCalories: totalCal,
      meals: mealsForDate,
    });
  }

  // 7-day capsule bar chart builder
  const get7DayHistory = () => {
    const days: {
      day: string;
      dateStr: string;
      protein: number;
      carbs: number;
      fat: number;
      calories: number;
      isToday: boolean;
    }[] = [];

    const now = new Date();
    // 7 days ending today
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const iso = getLocalDateString(d);
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
      const mealsForDay = currentState.meals.filter((m) => m.dateStr === iso);

      const protein = mealsForDay.reduce((acc, m) => acc + m.macros.protein, 0);
      const carbs = mealsForDay.reduce((acc, m) => acc + m.macros.carbs, 0);
      const fat = mealsForDay.reduce((acc, m) => acc + m.macros.fat, 0);
      const calories = mealsForDay.reduce((acc, m) => acc + m.calories, 0);

      days.push({
        day: dayName,
        dateStr: iso,
        protein,
        carbs,
        fat,
        calories,
        isToday: iso === todayStr,
      });
    }

    return days;
  };

  // Streak count: number of consecutive days backwards with at least 1 meal
  let streakDays = 0;
  const now = new Date();
  for (let i = 0; i < 30; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const iso = getLocalDateString(d);
    const hasMeals = currentState.meals.some((m) => m.dateStr === iso);
    if (hasMeals) {
      streakDays++;
    } else if (i > 0) {
      // If today has no meals yet, don't break streak if yesterday had meals
      break;
    }
  }

  // Dynamic nutrition score (0-100) from macro adherence
  const calculateNutritionScore = (targetCalories: number = 2000, targetProtein: number = 120): number | null => {
    if (todayMeals.length === 0) {
      return null;
    }
    const calRatio = Math.min(todayCalories / Math.max(1, targetCalories), 1.2);
    const calScore = calRatio <= 1 ? calRatio * 50 : Math.max(0, (2 - calRatio) * 50);

    const proRatio = Math.min(todayProtein / Math.max(1, targetProtein), 1.2);
    const proScore = proRatio <= 1 ? proRatio * 50 : Math.max(0, (2 - proRatio) * 50);

    return Math.min(100, Math.round(calScore + proScore));
  };

  return {
    ...currentState,
    ...diaryActions,
    todayMeals,
    todayCalories,
    todayProtein,
    todayCarbs,
    todayFat,
    dateGroups,
    get7DayHistory,
    streakDays,
    calculateNutritionScore,
  };
}

registerMealSyncCallbacks({
  onMealSynced: (clientLogId, serverId) => {
    diaryActions.markSynced(clientLogId, serverId);
  },
  onMealFailed: (clientLogId) => {
    diaryActions.markSyncFailed(clientLogId);
  },
});

