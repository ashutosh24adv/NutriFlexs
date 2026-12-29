/**
 * Centralized Offline-First Meal Synchronization Service
 *
 * - Single-flight queue processor with exponential backoff
 * - Strict user ownership isolation (never uploads User A's meals under User B)
 * - Automatic triggers: app start, foreground resume, post-log, and active 15s connectivity probe
 */

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { API_BASE_URL, LOCAL_USB_URL } from '../config/api';
import { getAuthToken } from './apiClient';
import { useAuthStore } from '../store/useAuthStore';
import { getLocalDateString } from '../utils/date';
import {
  OfflineMealRecord,
  enqueueMealTransactional,
  ensureOfflineMealTables,
  generateClientUuid,
  getDeviceTimezone,
  getPendingMealsForUser,
  markMealFailed,
  markMealSynced,
  markMealSyncing,
  resetBackoffForUser,
} from './offlineMealDb';

export type SyncBannerLabel =
  | 'Syncing...'
  | 'Saved offline'
  | 'Sync pending'
  | "Couldn't sync — will retry"
  | 'Synced'
  | null;

export interface MealSyncSnapshot {
  pendingCount: number;
  failedCount: number;
  isSyncing: boolean;
  isOffline: boolean;
  lastSyncedAt: number | null;
  lastError: string | null;
  justSynced: boolean;
  statusLabel: SyncBannerLabel;
}

let snapshot: MealSyncSnapshot = {
  pendingCount: 0,
  failedCount: 0,
  isSyncing: false,
  isOffline: false,
  lastSyncedAt: null,
  lastError: null,
  justSynced: false,
  statusLabel: null,
};

const listeners = new Set<(s: MealSyncSnapshot) => void>();
let syncInFlight: Promise<{ syncedCount: number; remainingCount: number }> | null = null;
let lifecycleStarted = false;
let periodicTimer: ReturnType<typeof setInterval> | null = null;
let justSyncedTimer: ReturnType<typeof setTimeout> | null = null;
let onMealSyncedCallback: ((clientLogId: string, serverId?: string | null) => void) | null = null;
let onMealFailedCallback: ((clientLogId: string) => void) | null = null;
let onBatchSyncedCallback: (() => void) | null = null;

export function registerMealSyncCallbacks(callbacks: {
  onMealSynced?: (clientLogId: string, serverId?: string | null) => void;
  onMealFailed?: (clientLogId: string) => void;
  onBatchSynced?: () => void;
}) {
  onMealSyncedCallback = callbacks.onMealSynced || null;
  onMealFailedCallback = callbacks.onMealFailed || null;
  onBatchSyncedCallback = callbacks.onBatchSynced || null;
}

function computeStatusLabel(s: Omit<MealSyncSnapshot, 'statusLabel'>): SyncBannerLabel {
  if (s.isSyncing) return 'Syncing...';
  if (s.pendingCount > 0) {
    if (s.isOffline) return 'Saved offline';
    if (s.failedCount > 0) return "Couldn't sync — will retry";
    return 'Sync pending';
  }
  if (s.justSynced) return 'Synced';
  return null;
}

function emitSnapshot(partial: Partial<Omit<MealSyncSnapshot, 'statusLabel'>>) {
  const nextBase = { ...snapshot, ...partial };
  snapshot = {
    ...nextBase,
    statusLabel: computeStatusLabel(nextBase),
  };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function getMealSyncSnapshot(): MealSyncSnapshot {
  return snapshot;
}

export function useMealSyncStatus(): MealSyncSnapshot {
  const [state, setState] = useState<MealSyncSnapshot>(snapshot);
  useEffect(() => {
    listeners.add(setState);
    setState(snapshot);
    return () => {
      listeners.delete(setState);
    };
  }, []);
  return state;
}

function isNetworkFailureError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    err?.name === 'AbortError' ||
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('unknownhost') ||
    msg.includes('econnrefused') ||
    msg.includes('unable to resolve host')
  );
}

async function postMealToBackend(
  item: OfflineMealRecord,
  token: string
): Promise<{ ok: true; serverId?: string | null } | { ok: false; networkError: boolean; status?: number; error: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const body = JSON.stringify({
    clientLogId: item.clientLogId,
    foodItemId: item.foodItemId || null,
    foodName: item.foodName,
    foodNameSnapshot: item.foodName,
    title: item.foodName,
    mealType: item.mealType,
    quantity: item.quantity,
    unit: item.unit,
    grams: item.grams,
    gramsCalculated: item.grams,
    calories: item.calories,
    protein: item.protein,
    carbohydrates: item.carbs,
    fat: item.fat,
    fiber: item.fiber || 0,
    sugar: item.sugar ?? null,
    tadkaLevel: item.tadkaLevel || null,
    gheeApplied: Boolean(item.gheeApplied),
    dateKey: item.dateKey,
    timezone: item.timezone,
    loggedAt: item.loggedAt,
  });

  const baseUrls = [API_BASE_URL.replace(/\/+$/, '')];
  const localUsb = LOCAL_USB_URL.replace(/\/+$/, '');
  if (localUsb && !baseUrls.includes(localUsb)) {
    baseUrls.push(localUsb);
  }

  let lastErr = 'Unable to reach server';
  let sawNetworkError = true;

  for (const base of baseUrls) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(`${base}/api/mobile/nutrition/food-log`, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        return { ok: true, serverId: data?.log?.id || null };
      }

      sawNetworkError = false;
      const errData = await res.json().catch(() => ({}));
      lastErr = errData?.error || `HTTP ${res.status}`;

      // Non-retryable 4xx (except 408/429) or 401 should stop trying alternate URLs
      if (res.status === 401 || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) {
        return { ok: false, networkError: false, status: res.status, error: lastErr };
      }
    } catch (err: any) {
      clearTimeout(timeoutId);
      lastErr = err?.message || 'Network unavailable';
      if (!isNetworkFailureError(err)) {
        sawNetworkError = false;
      }
    }
  }

  return { ok: false, networkError: sawNetworkError, error: lastErr };
}

export async function refreshPendingCountsForCurrentUser(): Promise<void> {
  const user = useAuthStore.getState?.()?.user;
  if (!user?.id || user.isGuest) {
    emitSnapshot({ pendingCount: 0, failedCount: 0, isSyncing: false });
    return;
  }
  const all = await getPendingMealsForUser(user.id, false);
  const failedCount = all.filter((m) => m.syncStatus === 'failed').length;
  emitSnapshot({ pendingCount: all.length, failedCount });
}

export async function syncPendingMeals(options?: {
  forceResetBackoff?: boolean;
}): Promise<{ syncedCount: number; remainingCount: number }> {
  if (syncInFlight) {
    return syncInFlight;
  }

  syncInFlight = (async () => {
    const user = useAuthStore.getState?.()?.user;
    if (!user?.id || user.isGuest) {
      emitSnapshot({ pendingCount: 0, failedCount: 0, isSyncing: false });
      return { syncedCount: 0, remainingCount: 0 };
    }

    const userId = user.id;
    await ensureOfflineMealTables();

    if (options?.forceResetBackoff) {
      await resetBackoffForUser(userId);
    }

    const allPending = await getPendingMealsForUser(userId, false);
    if (allPending.length === 0) {
      emitSnapshot({
        pendingCount: 0,
        failedCount: 0,
        isSyncing: false,
        isOffline: false,
        lastError: null,
      });
      return { syncedCount: 0, remainingCount: 0 };
    }

    const token = await getAuthToken();
    if (!token) {
      emitSnapshot({
        pendingCount: allPending.length,
        failedCount: allPending.filter((m) => m.syncStatus === 'failed').length,
        isSyncing: false,
      });
      return { syncedCount: 0, remainingCount: allPending.length };
    }

    const dueItems = await getPendingMealsForUser(userId, true);
    if (dueItems.length === 0) {
      emitSnapshot({
        pendingCount: allPending.length,
        failedCount: allPending.filter((m) => m.syncStatus === 'failed').length,
        isSyncing: false,
      });
      return { syncedCount: 0, remainingCount: allPending.length };
    }

    emitSnapshot({
      pendingCount: allPending.length,
      failedCount: allPending.filter((m) => m.syncStatus === 'failed').length,
      isSyncing: true,
      lastError: null,
    });

    let syncedCount = 0;
    let offlineDetected = false;
    let latestError: string | null = null;

    for (const item of dueItems) {
      // Re-verify active user hasn't switched mid-loop
      const activeUserId = useAuthStore.getState?.()?.user?.id;
      if (!activeUserId || activeUserId !== userId) {
        break;
      }

      await markMealSyncing(item.clientLogId, userId);
      const result = await postMealToBackend(item, token);

      if (result.ok) {
        await markMealSynced(item.clientLogId, userId, result.serverId);
        onMealSyncedCallback?.(item.clientLogId, result.serverId);
        syncedCount += 1;
      } else {
        const nextRetryCount = item.retryCount + 1;
        const backoffMs = Math.min(60000, 2000 * Math.pow(2, item.retryCount));
        await markMealFailed(
          item.clientLogId,
          userId,
          result.error,
          nextRetryCount,
          Date.now() + backoffMs
        );
        onMealFailedCallback?.(item.clientLogId);
        latestError = result.error;
        if (result.networkError) {
          offlineDetected = true;
          // Stop hammering remaining items while offline
          break;
        }
        if (result.status === 401) {
          break;
        }
      }
    }

    const remaining = await getPendingMealsForUser(userId, false);
    const failedCount = remaining.filter((m) => m.syncStatus === 'failed').length;

    if (syncedCount > 0) {
      if (justSyncedTimer) clearTimeout(justSyncedTimer);
      justSyncedTimer = setTimeout(() => {
        emitSnapshot({ justSynced: false });
      }, 3500);
      onBatchSyncedCallback?.();
    }

    emitSnapshot({
      pendingCount: remaining.length,
      failedCount,
      isSyncing: false,
      isOffline: offlineDetected,
      lastSyncedAt: syncedCount > 0 ? Date.now() : snapshot.lastSyncedAt,
      lastError: latestError,
      justSynced: syncedCount > 0 && remaining.length === 0,
    });

    return { syncedCount, remainingCount: remaining.length };
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

export function startMealSyncLifecycle(): () => void {
  if (lifecycleStarted) {
    return () => {};
  }
  lifecycleStarted = true;

  // 1. Initial startup sync
  ensureOfflineMealTables()
    .then(() => syncPendingMeals({ forceResetBackoff: true }))
    .catch((e) => console.warn('[MealSync] startup sync error:', e));

  // 2. Foreground resume trigger
  const appStateSub = AppState?.addEventListener?.('change', (nextState: string) => {
    if (nextState === 'active') {
      syncPendingMeals({ forceResetBackoff: true }).catch(() => {});
    }
  });

  // 3. Periodic active connectivity probe when pending items exist
  periodicTimer = setInterval(() => {
    if (AppState?.currentState === 'active' && snapshot.pendingCount > 0 && !syncInFlight) {
      syncPendingMeals().catch(() => {});
    }
  }, 15000);

  return () => {
    lifecycleStarted = false;
    appStateSub?.remove?.();
    if (periodicTimer) {
      clearInterval(periodicTimer);
      periodicTimer = null;
    }
  };
}

export interface MealUpdatePayload {
  foodName?: string;
  foodNameSnapshot?: string;
  mealType?: string;
  quantity?: number;
  unit?: string;
  servingUnitSnapshot?: string;
  grams?: number | null;
  gramsCalculated?: number | null;
  calories?: number;
  protein?: number;
  carbohydrates?: number;
  carbs?: number;
  fat?: number;
  totalSugar?: number | null;
  addedSugar?: number | null;
  hasSugarData?: boolean;
  loggedAt?: string;
  dateKey?: string;
  recomputeFromRef?: boolean;
  catalogId?: string | null;
}

/**
 * Updates an existing food log on the backend via PATCH /api/mobile/nutrition/food-log/:id.
 * Never fakes success on failure — surfaces offline state and server error honestly.
 */
export async function updateMealOnServer(
  serverId: string,
  patch: MealUpdatePayload
): Promise<{ ok: boolean; entry?: any; offline?: boolean; error?: string }> {
  if (!serverId) {
    return { ok: false, offline: false, error: 'Missing server ID' };
  }

  const token = await getAuthToken();
  if (!token) {
    return { ok: false, offline: false, error: 'Authentication required' };
  }

  const payload: Record<string, any> = {
    foodNameSnapshot: patch.foodNameSnapshot ?? patch.foodName,
    mealType: typeof patch.mealType === 'string' ? patch.mealType.toUpperCase() : undefined,
    quantity: patch.quantity,
    unit: patch.unit,
    servingUnitSnapshot: patch.servingUnitSnapshot,
    gramsCalculated: patch.gramsCalculated ?? patch.grams,
    calories: patch.calories,
    protein: patch.protein,
    carbohydrates: patch.carbohydrates ?? patch.carbs,
    fat: patch.fat,
    totalSugar: patch.totalSugar,
    addedSugar: patch.addedSugar,
    hasSugarData: patch.hasSugarData,
    loggedAt: patch.loggedAt,
    dateKey: patch.dateKey,
    recomputeFromRef: patch.recomputeFromRef,
    catalogId: patch.catalogId,
  };

  for (const key of Object.keys(payload)) {
    if (payload[key] === undefined) {
      delete payload[key];
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const baseUrls = [API_BASE_URL.replace(/\/+$/, '')];
  const localUsb = LOCAL_USB_URL.replace(/\/+$/, '');
  if (localUsb && !baseUrls.includes(localUsb)) {
    baseUrls.push(localUsb);
  }

  let lastErr = 'Unable to reach server';
  let sawNetworkError = true;

  for (const base of baseUrls) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(
        `${base}/api/mobile/nutrition/food-log/${encodeURIComponent(serverId)}`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        }
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        return { ok: true, entry: data?.entry ?? data?.log ?? data };
      }

      sawNetworkError = false;
      const errData = await res.json().catch(() => ({}));
      lastErr = errData?.error || errData?.message || `HTTP ${res.status}`;

      if (
        res.status === 401 ||
        (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)
      ) {
        return { ok: false, offline: false, error: lastErr };
      }
    } catch (err: any) {
      clearTimeout(timeoutId);
      lastErr = err?.message || 'Network unavailable';
      if (!isNetworkFailureError(err)) {
        sawNetworkError = false;
      }
    }
  }

  return { ok: false, offline: sawNetworkError, error: lastErr };
}

/**
 * Local-first meal save + automatic non-blocking sync trigger.
 */
export async function enqueueOfflineMeal(params: {
  clientLogId?: string;
  loggedAt?: string;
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
  dateKey?: string;
  noteText?: string | null;
  photoUri?: string | null;
  mealGroupId?: string | null;
  logSource?: string | null;
  portionMetaJson?: string | null;
  variantHint?: string | null;
}): Promise<OfflineMealRecord> {
  const user = useAuthStore.getState?.()?.user;
  const userId = user?.id || 'guest';
  const nowIso = params.loggedAt || new Date().toISOString();
  const dateKey = params.dateKey || getLocalDateString();

  const record: OfflineMealRecord = {
    clientLogId: params.clientLogId || generateClientUuid(),
    serverId: null,
    userId,
    foodItemId: params.foodItemId || null,
    foodName: params.foodName,
    mealType: params.mealType.toUpperCase(),
    quantity: params.quantity,
    unit: params.unit,
    grams: params.grams ?? null,
    calories: Math.round(params.calories),
    protein: Math.round(params.protein * 10) / 10,
    carbs: Math.round(params.carbs * 10) / 10,
    fat: Math.round(params.fat * 10) / 10,
    fiber: Math.round((params.fiber || 0) * 10) / 10,
    sugar: params.sugar == null ? undefined : Math.round(params.sugar * 10) / 10,
    tadkaLevel: params.tadkaLevel || null,
    gheeApplied: Boolean(params.gheeApplied),
    dateKey,
    timezone: getDeviceTimezone(),
    loggedAt: nowIso,
    createdAt: new Date().toISOString(),
    syncStatus: 'pending',
    retryCount: 0,
    nextRetryAt: 0,
    lastError: null,
    noteText: params.noteText ?? null,
    photoUri: params.photoUri ?? null,
    mealGroupId: params.mealGroupId ?? null,
    logSource: params.logSource ?? null,
    portionMetaJson: params.portionMetaJson ?? null,
    variantHint: params.variantHint ?? null,
  };

  if (userId !== 'guest') {
    await enqueueMealTransactional(record);
    await refreshPendingCountsForCurrentUser();
    // Trigger background upload immediately without blocking UI
    syncPendingMeals({ forceResetBackoff: true }).catch(() => {});
  }

  return record;
}
