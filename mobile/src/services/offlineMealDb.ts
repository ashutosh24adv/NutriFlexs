/**
 * Persistent SQLite Offline Meal Queue & Local Diary Cache
 *
 * Reuses the existing `nutriflex_foods_v1.db` SQLite database from `localFoodDb.ts`
 * so all food catalog and offline meal diary data live in a single durable store.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { getSharedFoodDb } from './localFoodDb';

export type MealSyncStatus = 'pending' | 'syncing' | 'synced' | 'failed';

export interface OfflineMealRecord {
  clientLogId: string;
  serverId?: string | null;
  userId: string;
  foodItemId?: string | null;
  foodName: string;
  mealType: string;
  quantity: number;
  unit: string;
  grams?: number | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  tadkaLevel?: string | null;
  gheeApplied?: boolean;
  dateKey: string;
  timezone: string;
  loggedAt: string;
  createdAt: string;
  syncStatus: MealSyncStatus;
  retryCount: number;
  nextRetryAt: number;
  lastError?: string | null;
  autoLoggedFromOrder?: boolean;
  noteText?: string | null;
  photoUri?: string | null;
  mealGroupId?: string | null;
  logSource?: string | null;
  portionMetaJson?: string | null;
  variantHint?: string | null;
}

export type LocalDiaryEntry = OfflineMealRecord;
export type PendingMealPayload = OfflineMealRecord;

const V2_OPTIONAL_COLUMNS: Array<[string, string]> = [
  ['note_text', 'TEXT'],
  ['photo_uri', 'TEXT'],
  ['meal_group_id', 'TEXT'],
  ['log_source', 'TEXT'],
  ['portion_meta_json', 'TEXT'],
  ['variant_hint', 'TEXT'],
];

async function ensureTableColumns(
  db: any,
  tableName: string,
  columns: Array<[string, string]>
): Promise<void> {
  if (typeof db.getAllAsync !== 'function') return;
  const info = (await db.getAllAsync(`PRAGMA table_info(${tableName});`)) as Array<{ name: string }>;
  const existing = new Set((info || []).map((col) => col.name));
  for (const [colName, colType] of columns) {
    if (!existing.has(colName)) {
      await db.execAsync(`ALTER TABLE ${tableName} ADD COLUMN ${colName} ${colType};`);
    }
  }
}

let tablesReady = false;
let tablesPromise: Promise<void> | null = null;

export function generateClientUuid(): string {
  try {
    const g: any = typeof globalThis !== 'undefined' ? globalThis : {};
    if (g.crypto && typeof g.crypto.randomUUID === 'function') {
      return g.crypto.randomUUID();
    }
  } catch {}
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

export async function ensureOfflineMealTables(): Promise<any | null> {
  const db = await getSharedFoodDb();
  if (!db) return null;

  if (tablesReady) return db;
  if (tablesPromise) {
    await tablesPromise;
    return db;
  }

  tablesPromise = (async () => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS pending_meal_queue (
        client_log_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        food_item_id TEXT,
        food_name TEXT NOT NULL,
        meal_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT NOT NULL,
        grams REAL,
        calories REAL NOT NULL,
        protein REAL NOT NULL,
        carbs REAL NOT NULL,
        fat REAL NOT NULL,
        fiber REAL DEFAULT 0,
        sugar REAL DEFAULT 0,
        tadka_level TEXT,
        ghee_applied INTEGER DEFAULT 0,
        date_key TEXT NOT NULL,
        timezone TEXT NOT NULL,
        logged_at TEXT NOT NULL,
        created_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        next_retry_at INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_pending_meal_user_status
        ON pending_meal_queue(user_id, sync_status, next_retry_at);

      CREATE TABLE IF NOT EXISTS local_diary_entries (
        client_log_id TEXT PRIMARY KEY,
        server_id TEXT,
        user_id TEXT NOT NULL,
        food_name TEXT NOT NULL,
        meal_type TEXT NOT NULL,
        quantity REAL NOT NULL,
        unit TEXT NOT NULL,
        grams REAL,
        calories REAL NOT NULL,
        protein REAL NOT NULL,
        carbs REAL NOT NULL,
        fat REAL NOT NULL,
        fiber REAL DEFAULT 0,
        sugar REAL DEFAULT 0,
        date_key TEXT NOT NULL,
        logged_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'pending',
        auto_logged_from_order INTEGER DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_local_diary_user_date
        ON local_diary_entries(user_id, date_key);
    `);

    // Safe additive V2 column migrations (no-op if columns already exist)
    await ensureTableColumns(db, 'local_diary_entries', V2_OPTIONAL_COLUMNS);
    await ensureTableColumns(db, 'pending_meal_queue', V2_OPTIONAL_COLUMNS);

    // Recover any records interrupted mid-upload during an app crash/restart
    await db.runAsync(
      `UPDATE pending_meal_queue SET sync_status = 'pending', next_retry_at = 0 WHERE sync_status = 'syncing';`
    );
    await db.runAsync(
      `UPDATE local_diary_entries SET sync_status = 'pending' WHERE sync_status = 'syncing';`
    );

    tablesReady = true;
  })().finally(() => {
    tablesPromise = null;
  });

  await tablesPromise;
  return db;
}

async function runInTransaction(db: any, fn: () => Promise<void>): Promise<void> {
  if (typeof db.withTransactionAsync === 'function') {
    await db.withTransactionAsync(fn);
    return;
  }
  await db.execAsync('BEGIN IMMEDIATE TRANSACTION;');
  try {
    await fn();
    await db.execAsync('COMMIT;');
  } catch (err) {
    await db.execAsync('ROLLBACK;').catch(() => {});
    throw err;
  }
}

const FALLBACK_QUEUE_KEY = (userId: string) => `nutriflex_offline_queue_${userId}`;
const FALLBACK_DIARY_KEY = (userId: string) => `nutriflex_offline_diary_${userId}`;

function mapQueueRow(r: any): OfflineMealRecord {
  return {
    clientLogId: r.client_log_id,
    userId: r.user_id,
    foodItemId: r.food_item_id || null,
    foodName: r.food_name,
    mealType: r.meal_type,
    quantity: Number(r.quantity) || 1,
    unit: r.unit || 'serving',
    grams: r.grams !== null && r.grams !== undefined ? Number(r.grams) : null,
    calories: Number(r.calories) || 0,
    protein: Number(r.protein) || 0,
    carbs: Number(r.carbs) || 0,
    fat: Number(r.fat) || 0,
    fiber: Number(r.fiber) || 0,
    sugar: r.sugar == null ? undefined : Number(r.sugar),
    tadkaLevel: r.tadka_level || null,
    gheeApplied: r.ghee_applied === 1,
    dateKey: r.date_key,
    timezone: r.timezone || 'Asia/Kolkata',
    loggedAt: r.logged_at,
    createdAt: r.created_at,
    syncStatus: (r.sync_status || 'pending') as MealSyncStatus,
    retryCount: Number(r.retry_count) || 0,
    nextRetryAt: Number(r.next_retry_at) || 0,
    lastError: r.last_error || null,
    noteText: r.note_text ?? null,
    photoUri: r.photo_uri ?? null,
    mealGroupId: r.meal_group_id ?? null,
    logSource: r.log_source ?? null,
    portionMetaJson: r.portion_meta_json ?? null,
    variantHint: r.variant_hint ?? null,
  };
}

function mapDiaryRow(r: any): OfflineMealRecord {
  return {
    clientLogId: r.client_log_id,
    serverId: r.server_id || null,
    userId: r.user_id,
    foodName: r.food_name,
    mealType: r.meal_type,
    quantity: Number(r.quantity) || 1,
    unit: r.unit || 'serving',
    grams: r.grams !== null && r.grams !== undefined ? Number(r.grams) : null,
    calories: Number(r.calories) || 0,
    protein: Number(r.protein) || 0,
    carbs: Number(r.carbs) || 0,
    fat: Number(r.fat) || 0,
    fiber: Number(r.fiber) || 0,
    sugar: r.sugar == null ? undefined : Number(r.sugar),
    dateKey: r.date_key,
    timezone: 'Asia/Kolkata',
    loggedAt: r.logged_at,
    createdAt: r.logged_at,
    syncStatus: (r.sync_status || 'pending') as MealSyncStatus,
    retryCount: 0,
    nextRetryAt: 0,
    autoLoggedFromOrder: r.auto_logged_from_order === 1,
    noteText: r.note_text ?? null,
    photoUri: r.photo_uri ?? null,
    mealGroupId: r.meal_group_id ?? null,
    logSource: r.log_source ?? null,
    portionMetaJson: r.portion_meta_json ?? null,
    variantHint: r.variant_hint ?? null,
  };
}

/**
 * Atomically persists a meal to both the pending sync queue and local diary cache.
 */
export async function enqueueMealTransactional(
  record: OfflineMealRecord
): Promise<void> {
  const db = await ensureOfflineMealTables();
  if (db) {
    await runInTransaction(db, async () => {
      await db.runAsync(
        `INSERT OR REPLACE INTO pending_meal_queue (
          client_log_id, user_id, food_item_id, food_name, meal_type, quantity, unit, grams,
          calories, protein, carbs, fat, fiber, sugar, tadka_level, ghee_applied,
          date_key, timezone, logged_at, created_at, sync_status, retry_count, next_retry_at, last_error,
          note_text, photo_uri, meal_group_id, log_source, portion_meta_json, variant_hint
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          record.clientLogId,
          record.userId,
          record.foodItemId || null,
          record.foodName,
          record.mealType,
          record.quantity,
          record.unit,
          record.grams ?? null,
          record.calories,
          record.protein,
          record.carbs,
          record.fat,
          record.fiber ?? 0,
          record.sugar ?? null,
          record.tadkaLevel || null,
          record.gheeApplied ? 1 : 0,
          record.dateKey,
          record.timezone,
          record.loggedAt,
          record.createdAt,
          'pending',
          0,
          0,
          null,
          record.noteText ?? null,
          record.photoUri ?? null,
          record.mealGroupId ?? null,
          record.logSource ?? null,
          record.portionMetaJson ?? null,
          record.variantHint ?? null,
        ]
      );

      await db.runAsync(
        `INSERT OR REPLACE INTO local_diary_entries (
          client_log_id, server_id, user_id, food_name, meal_type, quantity, unit, grams,
          calories, protein, carbs, fat, fiber, sugar, date_key, logged_at, sync_status, auto_logged_from_order,
          note_text, photo_uri, meal_group_id, log_source, portion_meta_json, variant_hint
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          record.clientLogId,
          null,
          record.userId,
          record.foodName,
          record.mealType,
          record.quantity,
          record.unit,
          record.grams ?? null,
          record.calories,
          record.protein,
          record.carbs,
          record.fat,
          record.fiber ?? 0,
          record.sugar ?? null,
          record.dateKey,
          record.loggedAt,
          'pending',
          0,
          record.noteText ?? null,
          record.photoUri ?? null,
          record.mealGroupId ?? null,
          record.logSource ?? null,
          record.portionMetaJson ?? null,
          record.variantHint ?? null,
        ]
      );
    });
    return;
  }

  // AsyncStorage fallback (e.g. web runtime) — preserve clientLogId uniqueness
  const rawQ = await AsyncStorage.getItem(FALLBACK_QUEUE_KEY(record.userId));
  const q: OfflineMealRecord[] = rawQ ? JSON.parse(rawQ) : [];
  const nextQ = q.filter((m) => m.clientLogId !== record.clientLogId);
  nextQ.push(record);
  await AsyncStorage.setItem(FALLBACK_QUEUE_KEY(record.userId), JSON.stringify(nextQ));

  const rawD = await AsyncStorage.getItem(FALLBACK_DIARY_KEY(record.userId));
  const d: OfflineMealRecord[] = rawD ? JSON.parse(rawD) : [];
  const nextD = d.filter((m) => m.clientLogId !== record.clientLogId);
  nextD.unshift(record);
  await AsyncStorage.setItem(FALLBACK_DIARY_KEY(record.userId), JSON.stringify(nextD));
}

export async function getPendingMealsForUser(
  userId: string,
  onlyDueNow: boolean = false
): Promise<OfflineMealRecord[]> {
  if (!userId) return [];
  const db = await ensureOfflineMealTables();
  if (db) {
    const now = Date.now();
    const sql = onlyDueNow
      ? `SELECT * FROM pending_meal_queue WHERE user_id = ? AND sync_status IN ('pending', 'failed') AND next_retry_at <= ? ORDER BY created_at ASC;`
      : `SELECT * FROM pending_meal_queue WHERE user_id = ? ORDER BY created_at ASC;`;
    const params = onlyDueNow ? [userId, now] : [userId];
    const rows = (await db.getAllAsync(sql, params)) as any[];
    return (rows || []).map(mapQueueRow);
  }

  const rawQ = await AsyncStorage.getItem(FALLBACK_QUEUE_KEY(userId));
  const list: OfflineMealRecord[] = rawQ ? JSON.parse(rawQ) : [];
  if (!onlyDueNow) return list;
  const now = Date.now();
  return list.filter(
    (m) => (m.syncStatus === 'pending' || m.syncStatus === 'failed') && m.nextRetryAt <= now
  );
}

export async function markMealSyncing(
  clientLogId: string,
  userId: string
): Promise<void> {
  const db = await ensureOfflineMealTables();
  if (db) {
    await runInTransaction(db, async () => {
      await db.runAsync(
        `UPDATE pending_meal_queue SET sync_status = 'syncing' WHERE client_log_id = ? AND user_id = ?;`,
        [clientLogId, userId]
      );
      await db.runAsync(
        `UPDATE local_diary_entries SET sync_status = 'syncing' WHERE client_log_id = ? AND user_id = ?;`,
        [clientLogId, userId]
      );
    });
  }
}

export async function markMealSynced(
  clientLogId: string,
  userId: string,
  serverId?: string | null
): Promise<void> {
  const db = await ensureOfflineMealTables();
  if (db) {
    await runInTransaction(db, async () => {
      await db.runAsync(
        `DELETE FROM pending_meal_queue WHERE client_log_id = ? AND user_id = ?;`,
        [clientLogId, userId]
      );
      await db.runAsync(
        `UPDATE local_diary_entries SET sync_status = 'synced', server_id = COALESCE(?, server_id) WHERE client_log_id = ? AND user_id = ?;`,
        [serverId || null, clientLogId, userId]
      );
    });
    return;
  }

  const rawQ = await AsyncStorage.getItem(FALLBACK_QUEUE_KEY(userId));
  const q: OfflineMealRecord[] = rawQ ? JSON.parse(rawQ) : [];
  await AsyncStorage.setItem(
    FALLBACK_QUEUE_KEY(userId),
    JSON.stringify(q.filter((m) => m.clientLogId !== clientLogId))
  );

  const rawD = await AsyncStorage.getItem(FALLBACK_DIARY_KEY(userId));
  const d: OfflineMealRecord[] = rawD ? JSON.parse(rawD) : [];
  await AsyncStorage.setItem(
    FALLBACK_DIARY_KEY(userId),
    JSON.stringify(
      d.map((m) =>
        m.clientLogId === clientLogId
          ? { ...m, syncStatus: 'synced', serverId: serverId || m.serverId }
          : m
      )
    )
  );
}

export async function markMealFailed(
  clientLogId: string,
  userId: string,
  errorMessage: string,
  retryCount: number,
  nextRetryAt: number
): Promise<void> {
  const db = await ensureOfflineMealTables();
  if (db) {
    await runInTransaction(db, async () => {
      await db.runAsync(
        `UPDATE pending_meal_queue SET sync_status = 'failed', retry_count = ?, next_retry_at = ?, last_error = ? WHERE client_log_id = ? AND user_id = ?;`,
        [retryCount, nextRetryAt, errorMessage, clientLogId, userId]
      );
      await db.runAsync(
        `UPDATE local_diary_entries SET sync_status = 'failed' WHERE client_log_id = ? AND user_id = ?;`,
        [clientLogId, userId]
      );
    });
    return;
  }

  const rawQ = await AsyncStorage.getItem(FALLBACK_QUEUE_KEY(userId));
  const q: OfflineMealRecord[] = rawQ ? JSON.parse(rawQ) : [];
  await AsyncStorage.setItem(
    FALLBACK_QUEUE_KEY(userId),
    JSON.stringify(
      q.map((m) =>
        m.clientLogId === clientLogId
          ? { ...m, syncStatus: 'failed', retryCount, nextRetryAt, lastError: errorMessage }
          : m
      )
    )
  );
}

export async function resetBackoffForUser(userId: string): Promise<void> {
  if (!userId) return;
  const db = await ensureOfflineMealTables();
  if (db) {
    await db.runAsync(
      `UPDATE pending_meal_queue SET next_retry_at = 0 WHERE user_id = ? AND sync_status IN ('pending', 'failed');`,
      [userId]
    );
  }
}

export async function getLocalDiaryEntries(userId: string): Promise<OfflineMealRecord[]> {
  if (!userId) return [];
  const db = await ensureOfflineMealTables();
  if (db) {
    const rows = (await db.getAllAsync(
      `SELECT * FROM local_diary_entries WHERE user_id = ? ORDER BY logged_at DESC LIMIT 200;`,
      [userId]
    )) as any[];
    return (rows || []).map(mapDiaryRow);
  }

  const rawD = await AsyncStorage.getItem(FALLBACK_DIARY_KEY(userId));
  return rawD ? JSON.parse(rawD) : [];
}

/**
 * Fetches local diary entries for a single calendar date (YYYY-MM-DD),
 * scoped strictly to the given userId.
 */
export async function getLocalDiaryEntriesForDate(
  dateStr: string,
  userId?: string | null
): Promise<LocalDiaryEntry[]> {
  if (!userId || !dateStr) return [];
  const db = await ensureOfflineMealTables();
  if (db) {
    const rows = (await db.getAllAsync(
      `SELECT * FROM local_diary_entries WHERE user_id = ? AND date_key = ? ORDER BY logged_at DESC;`,
      [userId, dateStr]
    )) as any[];
    return (rows || []).map(mapDiaryRow);
  }

  const rawD = await AsyncStorage.getItem(FALLBACK_DIARY_KEY(userId));
  const all: LocalDiaryEntry[] = rawD ? JSON.parse(rawD) : [];
  return all
    .filter((row) => row.dateKey === dateStr)
    .sort((a, b) => (b.loggedAt || '').localeCompare(a.loggedAt || ''));
}

/**
 * Fetches local diary entries across an inclusive date range (YYYY-MM-DD),
 * scoped strictly to the given userId (used for date navigation & meal memory).
 */
export async function getLocalDiaryEntriesRange(
  startDateStr: string,
  endDateStr: string,
  userId?: string | null
): Promise<LocalDiaryEntry[]> {
  if (!userId || !startDateStr || !endDateStr) return [];
  const db = await ensureOfflineMealTables();
  if (db) {
    const rows = (await db.getAllAsync(
      `SELECT * FROM local_diary_entries WHERE user_id = ? AND date_key >= ? AND date_key <= ? ORDER BY logged_at DESC;`,
      [userId, startDateStr, endDateStr]
    )) as any[];
    return (rows || []).map(mapDiaryRow);
  }

  const rawD = await AsyncStorage.getItem(FALLBACK_DIARY_KEY(userId));
  const all: LocalDiaryEntry[] = rawD ? JSON.parse(rawD) : [];
  return all
    .filter((row) => row.dateKey >= startDateStr && row.dateKey <= endDateStr)
    .sort((a, b) => (b.loggedAt || '').localeCompare(a.loggedAt || ''));
}

const UPDATE_COLUMN_MAP: Array<[keyof LocalDiaryEntry, string, (val: any) => any]> = [
  ['foodName', 'food_name', (v) => v],
  ['mealType', 'meal_type', (v) => (typeof v === 'string' ? v.toUpperCase() : v)],
  ['quantity', 'quantity', (v) => v],
  ['unit', 'unit', (v) => v],
  ['grams', 'grams', (v) => v ?? null],
  ['calories', 'calories', (v) => v],
  ['protein', 'protein', (v) => v],
  ['carbs', 'carbs', (v) => v],
  ['fat', 'fat', (v) => v],
  ['fiber', 'fiber', (v) => v ?? 0],
  ['sugar', 'sugar', (v) => v ?? null],
  ['dateKey', 'date_key', (v) => v],
  ['loggedAt', 'logged_at', (v) => v],
  ['syncStatus', 'sync_status', (v) => v],
  ['serverId', 'server_id', (v) => v ?? null],
  ['autoLoggedFromOrder', 'auto_logged_from_order', (v) => (v ? 1 : 0)],
  ['noteText', 'note_text', (v) => v ?? null],
  ['photoUri', 'photo_uri', (v) => v ?? null],
  ['mealGroupId', 'meal_group_id', (v) => v ?? null],
  ['logSource', 'log_source', (v) => v ?? null],
  ['portionMetaJson', 'portion_meta_json', (v) => v ?? null],
  ['variantHint', 'variant_hint', (v) => v ?? null],
];

const QUEUE_UPDATABLE_COLUMNS = new Set([
  'food_name',
  'meal_type',
  'quantity',
  'unit',
  'grams',
  'calories',
  'protein',
  'carbs',
  'fat',
  'fiber',
  'sugar',
  'date_key',
  'logged_at',
  'sync_status',
  'note_text',
  'photo_uri',
  'meal_group_id',
  'log_source',
  'portion_meta_json',
  'variant_hint',
]);

/**
 * Updates an existing local diary entry (matched by clientLogId or serverId)
 * and keeps any matching pending_meal_queue record in sync.
 * Handles both SQLite and AsyncStorage fallback with strict user isolation.
 */
export async function updateLocalDiaryEntry(
  id: string,
  patch: Partial<LocalDiaryEntry>,
  userId?: string | null
): Promise<LocalDiaryEntry | null> {
  if (!id || !userId) return null;

  const normalizedPatch: Partial<LocalDiaryEntry> = { ...patch };
  if (typeof normalizedPatch.mealType === 'string') {
    normalizedPatch.mealType = normalizedPatch.mealType.toUpperCase();
  }

  const db = await ensureOfflineMealTables();
  if (db) {
    const existing = (await db.getFirstAsync(
      `SELECT * FROM local_diary_entries WHERE user_id = ? AND (client_log_id = ? OR server_id = ?);`,
      [userId, id, id]
    )) as any | null;

    if (!existing) return null;

    const diaryAssignments: string[] = [];
    const diaryValues: any[] = [];
    const queueAssignments: string[] = [];
    const queueValues: any[] = [];

    for (const [key, column, transform] of UPDATE_COLUMN_MAP) {
      if (Object.prototype.hasOwnProperty.call(normalizedPatch, key) && normalizedPatch[key] !== undefined) {
        const value = transform(normalizedPatch[key]);
        diaryAssignments.push(`${column} = ?`);
        diaryValues.push(value);
        if (QUEUE_UPDATABLE_COLUMNS.has(column)) {
          queueAssignments.push(`${column} = ?`);
          queueValues.push(value);
        }
      }
    }

    if (diaryAssignments.length === 0) {
      return mapDiaryRow(existing);
    }

    await runInTransaction(db, async () => {
      await db.runAsync(
        `UPDATE local_diary_entries SET ${diaryAssignments.join(', ')} WHERE client_log_id = ? AND user_id = ?;`,
        [...diaryValues, existing.client_log_id, userId]
      );
      if (queueAssignments.length > 0) {
        await db.runAsync(
          `UPDATE pending_meal_queue SET ${queueAssignments.join(', ')} WHERE client_log_id = ? AND user_id = ?;`,
          [...queueValues, existing.client_log_id, userId]
        );
      }
    });

    const updated = (await db.getFirstAsync(
      `SELECT * FROM local_diary_entries WHERE client_log_id = ? AND user_id = ?;`,
      [existing.client_log_id, userId]
    )) as any | null;

    return updated ? mapDiaryRow(updated) : null;
  }

  // AsyncStorage fallback
  const rawD = await AsyncStorage.getItem(FALLBACK_DIARY_KEY(userId));
  const diary: LocalDiaryEntry[] = rawD ? JSON.parse(rawD) : [];
  const idx = diary.findIndex((row) => row.clientLogId === id || row.serverId === id);
  if (idx === -1) return null;

  const targetClientLogId = diary[idx].clientLogId;
  const updatedEntry: LocalDiaryEntry = {
    ...diary[idx],
    ...normalizedPatch,
    clientLogId: targetClientLogId,
    userId,
  };
  diary[idx] = updatedEntry;

  const rawQ = await AsyncStorage.getItem(FALLBACK_QUEUE_KEY(userId));
  const queue: LocalDiaryEntry[] = rawQ ? JSON.parse(rawQ) : [];
  const nextQueue = queue.map((row) =>
    row.clientLogId === targetClientLogId
      ? { ...row, ...normalizedPatch, clientLogId: targetClientLogId, userId }
      : row
  );

  await AsyncStorage.multiSet([
    [FALLBACK_DIARY_KEY(userId), JSON.stringify(diary)],
    [FALLBACK_QUEUE_KEY(userId), JSON.stringify(nextQueue)],
  ]);

  return updatedEntry;
}

/**
 * Reconciles remote backend food logs into local_diary_entries without overwriting
 * pending/failed offline entries or creating duplicates.
 */
export async function reconcileRemoteDiaryEntries(
  userId: string,
  dateKey: string,
  remoteLogs: Array<{
    id: string;
    clientLogId?: string | null;
    foodName: string;
    mealType: string;
    quantity?: number;
    unit?: string;
    grams?: number | null;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    loggedAt?: string;
    isAutoLogged?: boolean;
  }>
): Promise<void> {
  if (!userId) return;
  const db = await ensureOfflineMealTables();
  if (!db) return;

  await runInTransaction(db, async () => {
    for (const log of remoteLogs) {
      const key = log.clientLogId || log.id;
      // Check if an entry already exists by clientLogId or server_id
      const existing = await db.getFirstAsync(
        `SELECT client_log_id, sync_status FROM local_diary_entries WHERE user_id = ? AND (client_log_id = ? OR server_id = ?);`,
        [userId, key, log.id]
      );

      if (existing) {
        await db.runAsync(
          `UPDATE local_diary_entries SET server_id = ?, sync_status = 'synced' WHERE client_log_id = ? AND user_id = ?;`,
          [log.id, existing.client_log_id, userId]
        );
        // Also ensure it is removed from pending_meal_queue if backend already has it
        await db.runAsync(
          `DELETE FROM pending_meal_queue WHERE client_log_id = ? AND user_id = ?;`,
          [existing.client_log_id, userId]
        );
      } else {
        await db.runAsync(
          `INSERT OR IGNORE INTO local_diary_entries (
            client_log_id, server_id, user_id, food_name, meal_type, quantity, unit, grams,
            calories, protein, carbs, fat, fiber, sugar, date_key, logged_at, sync_status, auto_logged_from_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 'synced', ?);`,
          [
            key,
            log.id,
            userId,
            log.foodName,
            log.mealType,
            log.quantity || 1,
            log.unit || 'serving',
            log.grams ?? null,
            log.calories,
            log.protein,
            log.carbs,
            log.fat,
            dateKey,
            log.loggedAt || new Date().toISOString(),
            log.isAutoLogged ? 1 : 0,
          ]
        );
      }
    }
  });
}

export async function deleteLocalDiaryEntry(
  userId: string,
  idOrClientLogId: string
): Promise<string | null> {
  if (!userId || !idOrClientLogId) return null;
  const db = await ensureOfflineMealTables();
  if (db) {
    const existing = (await db.getFirstAsync(
      `SELECT client_log_id, server_id FROM local_diary_entries WHERE user_id = ? AND (client_log_id = ? OR server_id = ?);`,
      [userId, idOrClientLogId, idOrClientLogId]
    )) as { client_log_id: string; server_id?: string | null } | null;

    await runInTransaction(db, async () => {
      if (existing) {
        await db.runAsync(
          `DELETE FROM pending_meal_queue WHERE client_log_id = ? AND user_id = ?;`,
          [existing.client_log_id, userId]
        );
        await db.runAsync(
          `DELETE FROM local_diary_entries WHERE client_log_id = ? AND user_id = ?;`,
          [existing.client_log_id, userId]
        );
      } else {
        await db.runAsync(
          `DELETE FROM pending_meal_queue WHERE client_log_id = ? AND user_id = ?;`,
          [idOrClientLogId, userId]
        );
        await db.runAsync(
          `DELETE FROM local_diary_entries WHERE client_log_id = ? AND user_id = ?;`,
          [idOrClientLogId, userId]
        );
      }
    });

    return existing?.server_id || null;
  }

  const entries = await getLocalDiaryEntries(userId);
  const match = entries.find(row => row.clientLogId === idOrClientLogId || row.serverId === idOrClientLogId);
  const key = match?.clientLogId || idOrClientLogId;
  const raw = await AsyncStorage.getItem(FALLBACK_QUEUE_KEY(userId));
  const queue: OfflineMealRecord[] = raw ? JSON.parse(raw) : [];
  await AsyncStorage.multiSet([
    [FALLBACK_QUEUE_KEY(userId), JSON.stringify(queue.filter(row => row.clientLogId !== key))],
    [FALLBACK_DIARY_KEY(userId), JSON.stringify(entries.filter(row => row.clientLogId !== key))],
  ]);
  return match?.serverId || null;
}

export async function purgeLocalMeals(userId: string): Promise<void> {
  const db = await ensureOfflineMealTables();
  if (db) {
    await runInTransaction(db, async () => {
      await db.runAsync('DELETE FROM pending_meal_queue WHERE user_id = ?', [userId]);
      await db.runAsync('DELETE FROM local_diary_entries WHERE user_id = ?', [userId]);
    });
  }
  await AsyncStorage.multiRemove([
    FALLBACK_QUEUE_KEY(userId), FALLBACK_DIARY_KEY(userId),
    `health_sync_queue_v1:${userId}`, `health_sync_hashes_v1:${userId}`,
  ]);
}
