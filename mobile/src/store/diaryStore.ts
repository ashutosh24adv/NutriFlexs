import { useState, useEffect } from 'react';
import { MealHistoryItem, MealDateGroup } from '../components/MealDiarySection';
import {
  generateClientUuid,
  getLocalDiaryEntries,
  getLocalDiaryEntriesForDate,
  MealSyncStatus,
  OfflineMealRecord,
  updateLocalDiaryEntry,
} from '../services/offlineMealDb';
import {
  enqueueOfflineMeal,
  registerMealSyncCallbacks,
  updateMealOnServer,
} from '../services/mealSyncService';
import { useAuthStore } from './useAuthStore';
import { getLocalDateString } from '../utils/date';

export interface PortionMeta {
  quantity?: number;
  unit?: string;
  utensilType?: string;
  utensilSize?: string;
  fillFraction?: number;
  volumeMl?: number | null;
  grams?: number | null;
  conversionSource?: string;
  isEstimated?: boolean;
  label?: string;
  tadkaLevel?: string | null;
  gheeApplied?: boolean;
  [key: string]: any;
}

export type MealType = MealHistoryItem['category'];

export interface DiaryEntryMeal extends MealHistoryItem {
  dateStr: string; // YYYY-MM-DD
  clientLogId?: string | null;
  serverId?: string | null;
  syncStatus?: MealSyncStatus;
  loggedAt?: string;
  quantity?: number;
  unit?: string;
  foodName?: string;
  foodItemId?: string | null;
  noteText?: string | null;
  photoUri?: string | null;
  mealGroupId?: string | null;
  logSource?: string | null;
  portionMeta?: PortionMeta | null;
  variantHint?: string | null;
  isEstimated?: boolean;
  gramsCalculated?: number | null;
  isVerified?: boolean;
}

export type LoggedMeal = DiaryEntryMeal;

export interface DiaryState {
  meals: DiaryEntryMeal[];
  waterMl: number;
  waterGoalMl: number;
  selectedDateStr: string;
}

function getTodayDateStr(): string {
  return getLocalDateString();
}

function createInitialState(): DiaryState {
  return {
    meals: [], // 100% Real - Zero mock fallback meals
    waterMl: 0, // Real starting water
    waterGoalMl: 3000,
    selectedDateStr: getTodayDateStr(),
  };
}

let state: DiaryState = createInitialState();
let hydrationVersion = 0;
let activeUserId: string | null = null;
const listeners = new Set<(s: DiaryState) => void>();

function notify() {
  for (const listener of listeners) {
    listener(state);
  }
}

function safeUuid(): string {
  if (typeof generateClientUuid === 'function') {
    return generateClientUuid();
  }
  return `m_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
}

function getCurrentUserId(): string | null {
  try {
    const authUser = useAuthStore.getState?.()?.user;
    if (authUser?.id && !authUser.isGuest) return authUser.id;
  } catch {}
  return activeUserId;
}

function parsePortionMeta(raw?: string | null): PortionMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as PortionMeta) : null;
  } catch {
    return null;
  }
}

function mapOfflineRecordToDiaryMeal(r: OfflineMealRecord): DiaryEntryMeal {
  const cat = formatCategoryFromMealType(r.mealType);
  const timeStr = formatTimeFromIso(r.loggedAt);
  const hasQtyInName = r.foodName.includes('(');
  const title = hasQtyInName
    ? r.foodName
    : `${r.foodName} (${r.quantity}× ${r.unit || 'serving'})`;
  const portionMeta = parsePortionMeta(r.portionMetaJson);
  return {
    id: r.serverId || r.clientLogId,
    clientLogId: r.clientLogId,
    serverId: r.serverId || null,
    syncStatus: r.syncStatus,
    category: cat,
    categoryLabel: `${cat} • ${timeStr}`,
    time: timeStr,
    title,
    foodName: r.foodName,
    foodItemId: r.foodItemId ?? null,
    quantity: r.quantity,
    unit: r.unit,
    gramsCalculated: r.grams ?? null,
    loggedAt: r.loggedAt,
    calories: Math.round(r.calories),
    macros: {
      protein: Math.round(r.protein * 10) / 10,
      carbs: Math.round(r.carbs * 10) / 10,
      fat: Math.round(r.fat * 10) / 10,
    },
    autoLoggedFromOrder: Boolean(r.autoLoggedFromOrder),
    dateStr: r.dateKey,
    noteText: r.noteText ?? null,
    photoUri: r.photoUri ?? null,
    mealGroupId: r.mealGroupId ?? null,
    logSource: r.logSource ?? null,
    portionMeta,
    variantHint: r.variantHint ?? null,
    isEstimated: portionMeta?.isEstimated,
  };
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
  setSelectedDate: (dateStr: string) => {
    if (!dateStr || typeof dateStr !== 'string') return;
    if (state.selectedDateStr === dateStr) return;
    state = {
      ...state,
      selectedDateStr: dateStr,
    };
    notify();
  },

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
    quantity?: number;
    unit?: string;
    foodName?: string;
    foodItemId?: string | null;
    noteText?: string | null;
    photoUri?: string | null;
    mealGroupId?: string | null;
    logSource?: string | null;
    portionMeta?: PortionMeta | null;
    variantHint?: string | null;
    isEstimated?: boolean;
    gramsCalculated?: number | null;
    isVerified?: boolean;
  }) => {
    const today = getTodayDateStr();
    const loggedAt = meal.loggedAt || new Date().toISOString();
    const timeStr = formatTimeFromIso(loggedAt);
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
      loggedAt,
      title: meal.title,
      foodName: meal.foodName,
      foodItemId: meal.foodItemId ?? null,
      quantity: meal.quantity,
      unit: meal.unit,
      calories: Math.max(0, meal.calories),
      macros: {
        protein: Math.max(0, meal.macros.protein),
        carbs: Math.max(0, meal.macros.carbs),
        fat: Math.max(0, meal.macros.fat),
      },
      autoLoggedFromOrder: !!meal.autoLoggedFromOrder,
      dateStr: meal.dateStr || today,
      noteText: meal.noteText ?? null,
      photoUri: meal.photoUri ?? null,
      mealGroupId: meal.mealGroupId ?? null,
      logSource: meal.logSource ?? null,
      portionMeta: meal.portionMeta ?? null,
      variantHint: meal.variantHint ?? null,
      isEstimated: meal.isEstimated,
      gramsCalculated: meal.gramsCalculated ?? null,
      isVerified: meal.isVerified,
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

  addMealBatch: async (
    meals: Omit<LoggedMeal, 'id' | 'syncStatus'>[],
    mealGroupId?: string
  ): Promise<LoggedMeal[]> => {
    if (!meals || meals.length === 0) return [];
    const groupId = mealGroupId || safeUuid();
    const userId = getCurrentUserId();
    const nowIso = new Date().toISOString();
    const seenClientIds = new Set<string>();

    const created: LoggedMeal[] = meals.map((meal) => {
      const candidateId = meal.clientLogId || '';
      const clientLogId =
        candidateId && !seenClientIds.has(candidateId) ? candidateId : safeUuid();
      seenClientIds.add(clientLogId);

      const loggedAt = meal.loggedAt || nowIso;
      const dateStr = meal.dateStr || state.selectedDateStr || getTodayDateStr();
      const category = meal.category || 'Lunch';
      const timeStr = meal.time || formatTimeFromIso(loggedAt);

      return {
        ...meal,
        id: clientLogId,
        clientLogId,
        serverId: meal.serverId ?? null,
        syncStatus: (userId && userId !== 'guest' ? 'pending' : 'synced') as MealSyncStatus,
        category,
        categoryLabel: meal.categoryLabel || `${category} • ${timeStr}`,
        time: timeStr,
        loggedAt,
        dateStr,
        mealGroupId: meal.mealGroupId || groupId,
        calories: Math.max(0, meal.calories),
        macros: {
          protein: Math.max(0, meal.macros.protein),
          carbs: Math.max(0, meal.macros.carbs),
          fat: Math.max(0, meal.macros.fat),
        },
        autoLoggedFromOrder: Boolean(meal.autoLoggedFromOrder),
      };
    });

    const newIds = new Set(created.map((m) => m.clientLogId));
    const retained = state.meals.filter(
      (m) => !newIds.has(m.id) && (!m.clientLogId || !newIds.has(m.clientLogId))
    );
    state = {
      ...state,
      meals: [...created, ...retained],
    };
    notify();

    if (typeof enqueueOfflineMeal === 'function') {
      for (const item of created) {
        const portionMetaJson = item.portionMeta ? JSON.stringify(item.portionMeta) : null;
        await enqueueOfflineMeal({
          clientLogId: item.clientLogId || undefined,
          loggedAt: item.loggedAt,
          foodItemId: item.foodItemId ?? null,
          foodName: item.foodName || item.title,
          mealType: String(item.category || 'LUNCH'),
          quantity: item.quantity ?? item.portionMeta?.quantity ?? 1,
          unit: item.unit || item.portionMeta?.unit || 'serving',
          grams: item.gramsCalculated ?? item.portionMeta?.grams ?? null,
          calories: item.calories,
          protein: item.macros.protein,
          carbs: item.macros.carbs,
          fat: item.macros.fat,
          tadkaLevel: item.portionMeta?.tadkaLevel ?? null,
          gheeApplied: item.portionMeta?.gheeApplied ?? false,
          dateKey: item.dateStr,
          noteText: item.noteText ?? null,
          photoUri: item.photoUri ?? null,
          mealGroupId: item.mealGroupId ?? groupId,
          logSource: item.logSource ?? null,
          portionMetaJson,
          variantHint: item.variantHint ?? null,
        });
      }
    }

    return created;
  },

  updateMeal: async (id: string, patch: Partial<LoggedMeal>): Promise<void> => {
    if (!id) return;
    const existing = state.meals.find(
      (m) => m.id === id || m.clientLogId === id || m.serverId === id
    );
    if (!existing) return;

    const nextCategory = patch.category ?? existing.category;
    const nextLoggedAt = patch.loggedAt ?? existing.loggedAt;
    const nextTime =
      patch.time ?? (patch.loggedAt ? formatTimeFromIso(patch.loggedAt) : existing.time);
    const nextCategoryLabel =
      patch.categoryLabel ??
      (patch.category || patch.loggedAt
        ? `${nextCategory} • ${nextTime || formatTimeFromIso(nextLoggedAt)}`
        : existing.categoryLabel);
    const nextMacros = patch.macros
      ? {
          protein: Math.max(0, patch.macros.protein),
          carbs: Math.max(0, patch.macros.carbs),
          fat: Math.max(0, patch.macros.fat),
        }
      : existing.macros;
    const nextPortionMeta =
      patch.portionMeta !== undefined ? patch.portionMeta : existing.portionMeta;

    const updated: DiaryEntryMeal = {
      ...existing,
      ...patch,
      id: existing.id,
      clientLogId: existing.clientLogId,
      serverId: existing.serverId,
      category: nextCategory,
      categoryLabel: nextCategoryLabel,
      time: nextTime,
      loggedAt: nextLoggedAt,
      calories: patch.calories !== undefined ? Math.max(0, patch.calories) : existing.calories,
      macros: nextMacros,
      portionMeta: nextPortionMeta,
    };

    state = {
      ...state,
      meals: state.meals.map((m) => (m.id === existing.id ? updated : m)),
    };
    notify();

    const userId = getCurrentUserId();
    const localKey = existing.clientLogId || existing.id;
    if (userId && typeof updateLocalDiaryEntry === 'function') {
      const localPatch: Partial<OfflineMealRecord> = {};
      if (patch.foodName !== undefined || patch.title !== undefined) {
        localPatch.foodName = patch.foodName ?? patch.title;
      }
      if (patch.category !== undefined) localPatch.mealType = String(patch.category).toUpperCase();
      if (patch.quantity !== undefined) localPatch.quantity = patch.quantity;
      if (patch.unit !== undefined) localPatch.unit = patch.unit;
      if (patch.gramsCalculated !== undefined) localPatch.grams = patch.gramsCalculated;
      if (patch.calories !== undefined) localPatch.calories = Math.max(0, patch.calories);
      if (patch.macros !== undefined) {
        localPatch.protein = nextMacros.protein;
        localPatch.carbs = nextMacros.carbs;
        localPatch.fat = nextMacros.fat;
      }
      if (patch.dateStr !== undefined) localPatch.dateKey = patch.dateStr;
      if (patch.loggedAt !== undefined) localPatch.loggedAt = patch.loggedAt;
      if (patch.noteText !== undefined) localPatch.noteText = patch.noteText;
      if (patch.photoUri !== undefined) localPatch.photoUri = patch.photoUri;
      if (patch.mealGroupId !== undefined) localPatch.mealGroupId = patch.mealGroupId;
      if (patch.logSource !== undefined) localPatch.logSource = patch.logSource;
      if (patch.portionMeta !== undefined) {
        localPatch.portionMetaJson = patch.portionMeta ? JSON.stringify(patch.portionMeta) : null;
      }
      if (patch.variantHint !== undefined) localPatch.variantHint = patch.variantHint;
      await updateLocalDiaryEntry(localKey, localPatch, userId).catch((err) => {
        console.warn('[diaryActions.updateMeal] local update failed:', err);
      });
    }

    if (existing.serverId && typeof updateMealOnServer === 'function') {
      const result = await updateMealOnServer(existing.serverId, {
        foodNameSnapshot: patch.foodName ?? patch.title,
        mealType: patch.category !== undefined ? String(patch.category).toUpperCase() : undefined,
        quantity: patch.quantity,
        unit: patch.unit,
        gramsCalculated: patch.gramsCalculated,
        calories: patch.calories !== undefined ? Math.max(0, patch.calories) : undefined,
        protein: patch.macros !== undefined ? nextMacros.protein : undefined,
        carbohydrates: patch.macros !== undefined ? nextMacros.carbs : undefined,
        fat: patch.macros !== undefined ? nextMacros.fat : undefined,
        loggedAt: patch.loggedAt,
        dateKey: patch.dateStr,
      });

      const targetStatus: MealSyncStatus = result.ok
        ? 'synced'
        : result.offline
          ? 'pending'
          : 'failed';

      if (!result.ok && !result.offline) {
        console.warn('[diaryActions.updateMeal] server update failed:', result.error);
      }

      if (userId && typeof updateLocalDiaryEntry === 'function') {
        await updateLocalDiaryEntry(localKey, { syncStatus: targetStatus }, userId).catch(() => {});
      }

      state = {
        ...state,
        meals: state.meals.map((m) =>
          m.id === existing.id ? { ...m, syncStatus: targetStatus } : m
        ),
      };
      notify();
    }
  },

  repeatMealGroup: async (
    meals: LoggedMeal[],
    targetMealType: MealType,
    targetDateStr?: string
  ): Promise<LoggedMeal[]> => {
    if (!meals || meals.length === 0) return [];
    const dateStr = targetDateStr || state.selectedDateStr || getTodayDateStr();
    const nowIso = new Date().toISOString();
    const newGroupId = safeUuid();

    const cloned: Omit<LoggedMeal, 'id' | 'syncStatus'>[] = meals.map((m) => ({
      title: m.title,
      foodName: m.foodName,
      foodItemId: m.foodItemId ?? null,
      subtitle: m.subtitle,
      servingDesc: m.servingDesc,
      portion: m.portion,
      quantity: m.quantity,
      unit: m.unit,
      category: targetMealType,
      categoryLabel: `${targetMealType} • ${formatTimeFromIso(nowIso)}`,
      time: formatTimeFromIso(nowIso),
      loggedAt: nowIso,
      dateStr,
      calories: m.calories,
      macros: { ...m.macros },
      autoLoggedFromOrder: false,
      clientLogId: safeUuid(),
      serverId: null,
      mealGroupId: newGroupId,
      noteText: m.noteText ?? null,
      photoUri: m.photoUri ?? null,
      logSource: 'repeat',
      portionMeta: m.portionMeta ? { ...m.portionMeta } : null,
      variantHint: m.variantHint ?? null,
      isEstimated: m.isEstimated,
      gramsCalculated: m.gramsCalculated ?? null,
      isVerified: m.isVerified,
    }));

    return diaryActions.addMealBatch(cloned, newGroupId);
  },

  loadDateFromLocal: async (dateStr: string): Promise<LoggedMeal[]> => {
    if (!dateStr) return [];
    const userId = getCurrentUserId();
    if (!userId || typeof getLocalDiaryEntriesForDate !== 'function') {
      return state.meals.filter((m) => m.dateStr === dateStr);
    }
    try {
      const rows = await getLocalDiaryEntriesForDate(dateStr, userId);
      const mapped = rows.map(mapOfflineRecordToDiaryMeal);
      const mappedIds = new Set(mapped.flatMap((m) => [m.id, m.clientLogId, m.serverId].filter(Boolean)));
      const otherDays = state.meals.filter((m) => m.dateStr !== dateStr);
      const keptUnsynced = state.meals.filter(
        (m) =>
          m.dateStr === dateStr &&
          !mappedIds.has(m.id) &&
          (!m.clientLogId || !mappedIds.has(m.clientLogId)) &&
          m.syncStatus !== 'synced'
      );
      state = {
        ...state,
        meals: [...mapped, ...keptUnsynced, ...otherDays],
      };
      notify();
      return [...mapped, ...keptUnsynced];
    } catch (err) {
      console.warn('[diaryActions.loadDateFromLocal error]:', err);
      return state.meals.filter((m) => m.dateStr === dateStr);
    }
  },

  recentDiaryDates: (): string[] => {
    const unique = new Set<string>();
    for (const m of state.meals) {
      if (m.dateStr) unique.add(m.dateStr);
    }
    return Array.from(unique).sort((a, b) => b.localeCompare(a));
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
    const existingById = new Map<string, DiaryEntryMeal>();
    for (const m of state.meals) {
      if (m.dateStr !== dateStr) continue;
      if (m.id) existingById.set(m.id, m);
      if (m.clientLogId) existingById.set(m.clientLogId, m);
      if (m.serverId) existingById.set(m.serverId, m);
    }
    // Keep only offline-local entries not yet assigned a server UUID and not matching a freshly synced server item
    const localOfflineMeals = state.meals.filter(
      (m) => m.dateStr === dateStr && !serverIds.has(m.id) &&
        (m.id.startsWith('local_') || (!!m.clientLogId && !serverIds.has(m.clientLogId) && !m.serverId))
    );
    const syncedEntries: DiaryEntryMeal[] = serverMeals.map((m) => {
      const prev =
        existingById.get(m.id) || (m.clientLogId ? existingById.get(m.clientLogId) : undefined);
      const serverRich = m as Partial<DiaryEntryMeal>;
      return {
        ...prev,
        ...m,
        dateStr,
        noteText: serverRich.noteText ?? prev?.noteText ?? null,
        photoUri: serverRich.photoUri ?? prev?.photoUri ?? null,
        mealGroupId: serverRich.mealGroupId ?? prev?.mealGroupId ?? null,
        logSource: serverRich.logSource ?? prev?.logSource ?? null,
        portionMeta: serverRich.portionMeta ?? prev?.portionMeta ?? null,
        variantHint: serverRich.variantHint ?? prev?.variantHint ?? null,
        isEstimated: serverRich.isEstimated ?? prev?.isEstimated,
        gramsCalculated: serverRich.gramsCalculated ?? prev?.gramsCalculated ?? null,
        isVerified: serverRich.isVerified ?? prev?.isVerified,
      };
    });

    state = {
      ...state,
      meals: [...syncedEntries, ...localOfflineMeals, ...otherDayMeals],
    };
    notify();
  },

  hydrateForUser: async (userId: string) => {
    const version = ++hydrationVersion;
    activeUserId = userId || null;
    if (!userId) {
      state = createInitialState();
      notify();
      return;
    }
    try {
      const rows = await getLocalDiaryEntries(userId);
      if (version !== hydrationVersion) return;
      const mapped: DiaryEntryMeal[] = rows.map(mapOfflineRecordToDiaryMeal);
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
    hydrationVersion++;
    activeUserId = null;
    state = createInitialState();
    notify();
  },
  clearInMemory: () => {
    hydrationVersion++;
    activeUserId = null;
    state = createInitialState();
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
  const calculateNutritionScore = (targetCalories: number = 2000, targetProtein: number = 120, calories = todayCalories, protein = todayProtein): number | null => {
    if (!(targetCalories > 0 && targetProtein > 0) || !(calories > 0 || protein > 0)) {
      return null;
    }
    const calRatio = Math.max(0, calories / Math.max(1, targetCalories));
    const calScore = calRatio <= 1 ? calRatio * 50 : Math.max(0, (2 - calRatio) * 50);

    const proRatio = Math.max(0, protein / Math.max(1, targetProtein));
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

