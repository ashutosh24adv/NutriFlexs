import { Platform } from 'react-native';
import { INDIAN_FOOD_CATALOG, FoodCatalogItem, searchLocalFoods } from '../data/indianFoodCatalog';
import { enqueueOfflineMeal } from './mealSyncService';

let dbInstance: import('expo-sqlite').SQLiteDatabase | null = null;
const foodsById = new Map(INDIAN_FOOD_CATALOG.map(food => [food.id, food]));
let initialization: Promise<void> | undefined;

export function initLocalFoodDatabase(): Promise<void> {
  initialization ??= prepareFoodIndex();
  return initialization;
}

async function prepareFoodIndex(): Promise<void> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return;

  try {
    const SQLite = require('expo-sqlite') as typeof import('expo-sqlite');
    const db = await SQLite.openDatabaseAsync('nutriflex_foods_v1.db');
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    // Version 1 cached unverified nutrients. Only index search fields from now on.
    // Bump this version when IDs, names, filters or ranking fields change.
    if (version?.user_version !== 2) {
      await db.withExclusiveTransactionAsync(async transaction => {
        await transaction.execAsync(`
          DROP TABLE IF EXISTS local_foods;
          CREATE TABLE local_foods (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            hindi_name TEXT,
            category TEXT NOT NULL,
            diet_type TEXT NOT NULL,
            is_high_protein INTEGER NOT NULL
          );
        `);
        const chunkSize = 100;
        for (let start = 0; start < INDIAN_FOOD_CATALOG.length; start += chunkSize) {
          const chunk = INDIAN_FOOD_CATALOG.slice(start, start + chunkSize);
          const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
          const params = chunk.flatMap(food => [
            food.id, food.name, food.hindiName ?? '', food.category,
            food.dietType, Number(food.isHighProtein),
          ]);
          await transaction.runAsync(`INSERT INTO local_foods VALUES ${placeholders}`, params);
        }
        await transaction.execAsync('PRAGMA user_version = 2');
      });
    }
    dbInstance = db;
  } catch (err) {
    console.warn('[localFoodDb] Using bundled catalog after SQLite initialization failed:', err);
  }
}

export async function queryFoods(
  query: string,
  options?: { category?: string; dietType?: string; limit?: number }
): Promise<FoodCatalogItem[]> {
  const q = (query || '').trim();
  const limit = options?.limit || 25;

  // 1. Try native SQLite if initialized and active
  if (dbInstance) {
    try {
      let sql = 'SELECT id FROM local_foods WHERE 1=1';
      const params: (string | number)[] = [];

      if (q) {
        sql += ' AND (name LIKE ? OR hindi_name LIKE ?)';
        params.push(`%${q}%`, `%${q}%`);
      }

      if (options?.category && options.category !== 'ALL') {
        sql += ' AND category = ?';
        params.push(options.category);
      }

      if (options?.dietType && options.dietType !== 'ALL') {
        sql += ' AND diet_type = ?';
        params.push(options.dietType);
      }

      sql += ' ORDER BY (name LIKE ?) DESC, is_high_protein DESC LIMIT ?';
      params.push(`${q}%`);
      params.push(limit);

      const rows: { id: string }[] = await dbInstance.getAllAsync(sql, params);
      const foods = rows.map(row => foodsById.get(row.id)).filter((food): food is FoodCatalogItem => !!food);
      if (foods.length) return foods;
    } catch (sqlErr) {
      console.warn('[localFoodDb SQL Query Error, falling back to memory]:', sqlErr);
    }
  }

  return searchLocalFoods(q, options);
}

/**
 * Logs a food item directly to the user's daily meal diary.
 * Works seamlessly online and persists offline.
 */
export async function logFoodItem(params: {
  foodItem: FoodCatalogItem;
  mealType: 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACKS' | string;
  quantity: number;
  unit: string;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  tadkaLevel?: 'NONE' | 'HOMESTYLE' | 'DHABA' | string;
  gheeApplied?: boolean;
}): Promise<{ success: boolean; log?: any; error?: string }> {
  try {
    const record = await enqueueOfflineMeal({
      sugar: params.foodItem.sugar == null
        ? undefined
        : Math.round(params.foodItem.sugar * params.grams / 10) / 10,
      foodItemId: params.foodItem.id,
      foodName: params.foodItem.name,
      mealType: params.mealType,
      quantity: params.quantity,
      unit: params.unit,
      grams: params.grams,
      calories: params.calories,
      protein: params.protein,
      carbs: params.carbs,
      fat: params.fat,
      fiber: params.foodItem.fiber || 0,
      tadkaLevel: params.tadkaLevel,
      gheeApplied: params.gheeApplied,
    });

    return {
      success: true,
      log: {
        id: record.clientLogId,
        clientLogId: record.clientLogId,
        foodName: record.foodName,
        mealType: record.mealType,
        quantity: record.quantity,
        unit: record.unit,
        grams: record.grams,
        calories: record.calories,
        protein: record.protein,
        carbs: record.carbs,
        fat: record.fat,
        loggedAt: record.loggedAt,
        syncStatus: record.syncStatus,
      },
    };
  } catch (err: any) {
    console.warn('[logFoodItem error]:', err);
    return {
      success: false,
      error: err?.message || 'Failed to save meal locally',
    };
  }
}

export async function getSharedFoodDb() {
  await initLocalFoodDatabase();
  return dbInstance;
}
