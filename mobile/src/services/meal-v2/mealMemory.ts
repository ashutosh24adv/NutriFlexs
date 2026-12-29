import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  DiaryHistoryEntryLike,
  FillFraction,
  FrequentFoodEntry,
  MealCombo,
  MealComboItem,
  MealMemoryState,
  MealSlot,
  RecentFoodEntry,
  UtensilType,
} from './types';

/**
 * User-scoped Meal Memory persisted in AsyncStorage (`@nutribooth_meal_memory_v2_<userId>`).
 * Tracks recents (max 30), frequents (count + last portion), user-saved combos,
 * and derives real recurring meal combos from actual diary entries (zero fake combos!).
 */

const MAX_RECENTS = 30;
const MAX_COMBOS = 25;

const EMPTY_MEMORY: MealMemoryState = {
  recentFoods: [],
  frequentFoods: {},
  savedCombos: [],
};

function memoryKey(userId?: string | null): string {
  const safeId = (userId || 'anon').trim() || 'anon';
  return `@nutribooth_meal_memory_v2_${safeId}`;
}

function normalizeMealSlot(raw?: string | null): MealSlot {
  const upper = (raw || '').toUpperCase();
  if (upper.includes('BREAKFAST')) return 'BREAKFAST';
  if (upper.includes('DINNER')) return 'DINNER';
  if (upper.includes('SNACK')) return 'SNACKS';
  return 'LUNCH';
}

async function readMemory(userId?: string | null): Promise<MealMemoryState> {
  try {
    const raw = await AsyncStorage.getItem(memoryKey(userId));
    if (!raw) return { recentFoods: [], frequentFoods: {}, savedCombos: [] };
    const parsed = JSON.parse(raw) as Partial<MealMemoryState>;
    return {
      recentFoods: Array.isArray(parsed.recentFoods) ? parsed.recentFoods : [],
      frequentFoods: parsed.frequentFoods && typeof parsed.frequentFoods === 'object' ? parsed.frequentFoods : {},
      savedCombos: Array.isArray(parsed.savedCombos) ? parsed.savedCombos : [],
    };
  } catch {
    return { ...EMPTY_MEMORY, recentFoods: [], frequentFoods: {}, savedCombos: [] };
  }
}

async function writeMemory(userId: string | null | undefined, state: MealMemoryState): Promise<void> {
  await AsyncStorage.setItem(memoryKey(userId), JSON.stringify(state));
}

export interface RecordableLoggedItem {
  catalogId: string;
  foodName: string;
  category?: string;
  unit: UtensilType;
  quantity: number;
  fillFraction?: FillFraction;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export async function recordLoggedItems(
  userId: string | null | undefined,
  items: RecordableLoggedItem[],
  mealType?: MealSlot | string
): Promise<MealMemoryState> {
  const memory = await readMemory(userId);
  const now = new Date().toISOString();
  const mealSlot = normalizeMealSlot(mealType);

  let nextRecents = [...memory.recentFoods];
  const nextFreq: Record<string, FrequentFoodEntry> = { ...memory.frequentFoods };

  for (const item of items) {
    if (!item.catalogId || !item.foodName) continue;
    const fill: FillFraction = item.fillFraction ?? 1;

    const recentEntry: RecentFoodEntry = {
      catalogId: item.catalogId,
      foodName: item.foodName,
      category: item.category,
      loggedAt: now,
      unit: item.unit,
      quantity: item.quantity,
      fillFraction: fill,
      grams: item.grams,
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      mealSlot,
    };

    nextRecents = [
      recentEntry,
      ...nextRecents.filter((r) => r.catalogId !== item.catalogId),
    ].slice(0, MAX_RECENTS);

    const prev = nextFreq[item.catalogId];
    nextFreq[item.catalogId] = {
      catalogId: item.catalogId,
      foodName: item.foodName,
      category: item.category || prev?.category,
      count: (prev?.count || 0) + 1,
      lastLoggedAt: now,
      lastUnit: item.unit,
      lastQuantity: item.quantity,
      lastFillFraction: fill,
      lastGrams: item.grams,
      lastCalories: item.calories,
      lastProtein: item.protein,
      lastCarbs: item.carbs,
      lastFat: item.fat,
      lastMealSlot: mealSlot,
    };
  }

  const nextState: MealMemoryState = {
    recentFoods: nextRecents,
    frequentFoods: nextFreq,
    savedCombos: memory.savedCombos,
  };
  await writeMemory(userId, nextState);
  return nextState;
}

export async function getRecentFoods(
  userId?: string | null,
  limit = 15
): Promise<RecentFoodEntry[]> {
  const memory = await readMemory(userId);
  return memory.recentFoods.slice(0, Math.max(0, limit));
}

export async function getFrequentFoods(
  userId?: string | null,
  limit = 15
): Promise<FrequentFoodEntry[]> {
  const memory = await readMemory(userId);
  return Object.values(memory.frequentFoods)
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.lastLoggedAt.localeCompare(a.lastLoggedAt);
    })
    .slice(0, Math.max(0, limit));
}

export async function getSavedCombos(userId?: string | null): Promise<MealCombo[]> {
  const memory = await readMemory(userId);
  return memory.savedCombos;
}

export async function saveMealCombo(
  userId: string | null | undefined,
  combo: Omit<MealCombo, 'id' | 'totalCalories' | 'totalProtein' | 'totalCarbs' | 'totalFat' | 'useCount' | 'lastUsedAt'> & {
    id?: string;
    useCount?: number;
  }
): Promise<MealCombo> {
  const memory = await readMemory(userId);
  const id = combo.id || `combo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const totals = combo.items.reduce(
    (acc, it) => ({
      cal: acc.cal + (Number.isFinite(it.calories) ? it.calories : 0),
      p: acc.p + (Number.isFinite(it.protein) ? it.protein : 0),
      c: acc.c + (Number.isFinite(it.carbs) ? it.carbs : 0),
      f: acc.f + (Number.isFinite(it.fat) ? it.fat : 0),
    }),
    { cal: 0, p: 0, c: 0, f: 0 }
  );

  const saved: MealCombo = {
    id,
    name: combo.name.trim() || 'Saved Meal',
    mealSlot: combo.mealSlot,
    items: combo.items,
    totalCalories: Math.round(totals.cal),
    totalProtein: Math.round(totals.p * 10) / 10,
    totalCarbs: Math.round(totals.c * 10) / 10,
    totalFat: Math.round(totals.f * 10) / 10,
    useCount: combo.useCount ?? 1,
    lastUsedAt: new Date().toISOString(),
    source: combo.source || 'user_saved',
  };

  const nextCombos = [saved, ...memory.savedCombos.filter((c) => c.id !== id)].slice(0, MAX_COMBOS);
  await writeMemory(userId, { ...memory, savedCombos: nextCombos });
  return saved;
}

export async function deleteMealCombo(userId: string | null | undefined, comboId: string): Promise<void> {
  const memory = await readMemory(userId);
  const nextCombos = memory.savedCombos.filter((c) => c.id !== comboId);
  await writeMemory(userId, { ...memory, savedCombos: nextCombos });
}

export async function markComboUsed(userId: string | null | undefined, comboId: string): Promise<void> {
  const memory = await readMemory(userId);
  const nextCombos = memory.savedCombos.map((c) =>
    c.id === comboId
      ? { ...c, useCount: (c.useCount || 0) + 1, lastUsedAt: new Date().toISOString() }
      : c
  );
  await writeMemory(userId, { ...memory, savedCombos: nextCombos });
}

/**
 * Derives recurring multi-item meals strictly from real logged diary entries.
 * Groups entries by `mealGroupId` (if present) or `(dateStr, mealSlot)`, and only
 * returns combinations that have >= 2 items AND occurred at least twice (never fabricates fake combos!).
 */
export function suggestCombosFromHistory(
  entries: DiaryHistoryEntryLike[],
  limit = 4
): MealCombo[] {
  if (!Array.isArray(entries) || entries.length === 0) return [];

  const buckets = new Map<string, { mealSlot: MealSlot; dateStr: string; items: DiaryHistoryEntryLike[] }>();

  for (const e of entries) {
    const label = (e.title || e.foodName || '').trim();
    if (!label) continue;
    const mealSlot = normalizeMealSlot(e.mealType || e.category);
    const dateStr = e.dateStr || (e.loggedAt ? e.loggedAt.slice(0, 10) : 'unknown');
    const bucketKey = e.mealGroupId ? `grp:${e.mealGroupId}` : `slot:${dateStr}:${mealSlot}`;
    const existing = buckets.get(bucketKey);
    if (existing) {
      existing.items.push(e);
    } else {
      buckets.set(bucketKey, { mealSlot, dateStr, items: [e] });
    }
  }

  // Signature-count identical recurring multi-item meals
  const bySignature = new Map<
    string,
    { count: number; lastDate: string; mealSlot: MealSlot; items: MealComboItem[] }
  >();

  for (const bucket of buckets.values()) {
    if (bucket.items.length < 2) continue;
    const names = bucket.items
      .map((i) => (i.title || i.foodName || '').trim().toLowerCase())
      .filter(Boolean)
      .sort();
    if (names.length < 2) continue;

    const sig = `${bucket.mealSlot}::${names.join('|')}`;
    const comboItems: MealComboItem[] = bucket.items.map((i) => ({
      catalogId: i.catalogId || i.id || (i.title || i.foodName || 'item').toLowerCase(),
      foodName: (i.title || i.foodName || 'Food').trim(),
      quantity: typeof i.quantity === 'number' && i.quantity > 0 ? i.quantity : 1,
      unit: (i.unit as UtensilType) || 'g',
      fillFraction: 1,
      grams: typeof i.grams === 'number' && Number.isFinite(i.grams) ? i.grams : 0,
      calories: typeof i.calories === 'number' && Number.isFinite(i.calories) ? i.calories : 0,
      protein: typeof i.protein === 'number' && Number.isFinite(i.protein) ? i.protein : 0,
      carbs: typeof i.carbs === 'number' && Number.isFinite(i.carbs) ? i.carbs : 0,
      fat: typeof i.fat === 'number' && Number.isFinite(i.fat) ? i.fat : 0,
    }));

    const prev = bySignature.get(sig);
    if (prev) {
      prev.count += 1;
      if (bucket.dateStr > prev.lastDate) {
        prev.lastDate = bucket.dateStr;
      }
    } else {
      bySignature.set(sig, {
        count: 1,
        lastDate: bucket.dateStr,
        mealSlot: bucket.mealSlot,
        items: comboItems,
      });
    }
  }

  return Array.from(bySignature.entries())
    .filter(([, v]) => v.count >= 2)
    .sort((a, b) => b[1].count - a[1].count || b[1].lastDate.localeCompare(a[1].lastDate))
    .slice(0, Math.max(0, limit))
    .map(([sig, v], idx) => {
      const totals = v.items.reduce(
        (acc, it) => ({
          cal: acc.cal + it.calories,
          p: acc.p + it.protein,
          c: acc.c + it.carbs,
          f: acc.f + it.fat,
        }),
        { cal: 0, p: 0, c: 0, f: 0 }
      );
      const shortNames = v.items.slice(0, 2).map((i) => i.foodName).join(' + ');
      const suffix = v.items.length > 2 ? ` +${v.items.length - 2}` : '';
      return {
        id: `hist_${idx}_${sig.slice(0, 12)}`,
        name: `${shortNames}${suffix}`,
        mealSlot: v.mealSlot,
        items: v.items,
        totalCalories: Math.round(totals.cal),
        totalProtein: Math.round(totals.p * 10) / 10,
        totalCarbs: Math.round(totals.c * 10) / 10,
        totalFat: Math.round(totals.f * 10) / 10,
        useCount: v.count,
        lastUsedAt: v.lastDate,
        source: 'history_suggested' as const,
      };
    });
}
