import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL, LOCAL_LAN_URL, LOCAL_USB_URL, normalizeApiUrl } from '../../src/config/api';

const isWebPlatform = Platform?.OS === 'web';
const isDevEnv = typeof __DEV__ !== 'undefined' && __DEV__;
const AUTH_REQUEST_TIMEOUT_MS = 12000;

/**
 * In-memory fallback token cache when secure storage is unavailable or rememberMe is false
 */
let inMemoryToken: string | null = null;

/**
 * Save JWT token safely to memory and optionally Expo SecureStore (with web-only localStorage fallback).
 * When persist=false, clears any persisted token and keeps it strictly in memory.
 */
export async function saveSecureToken(
  token: string,
  options: { persist?: boolean } = {}
): Promise<void> {
  if (!token) return;
  const shouldPersist = options.persist !== false;

  if (!shouldPersist) {
    await clearSecureToken();
    inMemoryToken = token;
    return;
  }

  inMemoryToken = token;

  // 1. Expo SecureStore (Native)
  try {
    if (SecureStore && typeof SecureStore.setItemAsync === 'function') {
      await Promise.allSettled([
        SecureStore.setItemAsync('jwt_token', token),
        SecureStore.setItemAsync('auth_token', token),
        SecureStore.setItemAsync('token', token),
      ]);
    }
  } catch {
    // Non-native / missing secure-store fallback
  }

  // 2. Web localStorage fallback (strictly web-only)
  try {
    if (isWebPlatform && typeof window !== 'undefined' && window?.localStorage) {
      window.localStorage.setItem('jwt_token', token);
      window.localStorage.setItem('auth_token', token);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Retrieve JWT token safely from Expo SecureStore, web-only fallback, or in-memory cache
 */
export async function getSecureToken(): Promise<string | null> {
  // 1. Try Native Expo SecureStore
  try {
    if (SecureStore && typeof SecureStore.getItemAsync === 'function') {
      const jwt = await SecureStore.getItemAsync('jwt_token');
      if (jwt) return jwt;
      const auth = await SecureStore.getItemAsync('auth_token');
      if (auth) return auth;
      const tok = await SecureStore.getItemAsync('token');
      if (tok) return tok;
    }
  } catch {
    // Fallback
  }

  // 2. Try Web localStorage (strictly web-only)
  try {
    if (isWebPlatform && typeof window !== 'undefined' && window?.localStorage) {
      const stored = window.localStorage.getItem('jwt_token') || window.localStorage.getItem('auth_token');
      if (stored) return stored;
    }
  } catch {
    // Fallback
  }

  return inMemoryToken;
}

/**
 * Safely clear JWT tokens and session data from Expo SecureStore and local caches
 */
export async function clearSecureToken(): Promise<void> {
  inMemoryToken = null;

  // 1. Expo SecureStore (Native)
  try {
    if (SecureStore && typeof SecureStore.deleteItemAsync === 'function') {
      await Promise.allSettled([
        SecureStore.deleteItemAsync('jwt_token'),
        SecureStore.deleteItemAsync('auth_token'),
        SecureStore.deleteItemAsync('token'),
        SecureStore.deleteItemAsync('refreshToken'),
        SecureStore.deleteItemAsync('refresh_token'),
        SecureStore.deleteItemAsync('user_session'),
      ]);
    }
  } catch {
    // Graceful fallback
  }

  // 2. Web localStorage fallback (strictly web-only)
  try {
    if (isWebPlatform && typeof window !== 'undefined' && window?.localStorage) {
      window.localStorage.removeItem('jwt_token');
      window.localStorage.removeItem('auth_token');
      window.localStorage.removeItem('token');
      window.localStorage.removeItem('refreshToken');
      window.localStorage.removeItem('refresh_token');
    }
  } catch {
    // Fallback
  }

  // 3. Clean up any legacy plaintext tokens from AsyncStorage
  try {
    if (AsyncStorage && typeof AsyncStorage.removeItem === 'function') {
      await Promise.allSettled([
        AsyncStorage.removeItem('jwt_token'),
        AsyncStorage.removeItem('auth_token'),
        AsyncStorage.removeItem('token'),
        AsyncStorage.removeItem('nutriflex_token'),
      ]);
    }
  } catch {}
}

/**
 * Global Sign Out Helper:
 * Clears Expo SecureStore, apiClient cache, AsyncStorage session keys via signOut(),
 * resets cart/health state, and routes to /welcome clearing stack history.
 */
export async function performSignOut(router?: any): Promise<void> {
  // 1. Clear secure store tokens & apiClient in-memory cache
  await clearSecureToken();
  try {
    // @ts-ignore
    const { clearAuthToken } = require('../../src/services/apiClient');
    if (typeof clearAuthToken === 'function') {
      await clearAuthToken();
    }
  } catch {}

  // 2. Full signOut() clears all AsyncStorage session keys, cart, and health cache
  try {
    // @ts-ignore
    const { authActions } = require('../../src/store/useAuthStore');
    if (authActions && typeof authActions.signOut === 'function') {
      await authActions.signOut();
    } else if (authActions && typeof authActions.resetAuth === 'function') {
      authActions.resetAuth();
    }
  } catch {
    // Store fallback
  }

  // 3. Safe navigation to welcome screen, clearing navigation history stack
  if (router) {
    if (typeof router.dismissAll === 'function') {
      try {
        router.dismissAll();
      } catch {
        // Safe navigation fallback
      }
    }
    router.replace('/welcome');
  }
}

/**
 * Safely trigger haptics feedback with fallback
 */
export async function triggerHaptic(type: 'selection' | 'success' | 'warning' | 'light' = 'selection'): Promise<void> {
  try {
    const RN = typeof require !== 'undefined' ? require('react-native') : null;
    if (RN && RN.Vibration && typeof RN.Vibration.vibrate === 'function') {
      RN.Vibration.vibrate(type === 'success' ? 40 : 20);
    }
  } catch {
    // Silently continue in environments without haptic motor
  }
}

/**
 * Strict calendar validation for Date of Birth inputs (rejects Feb 30/31, Apr 31, etc.)
 */
export function isValidCalendarDob(
  yearStr: string,
  monthStr: string,
  dayStr: string
): { valid: boolean; formatted: string } {
  const cleanY = yearStr.trim();
  const cleanM = monthStr.trim();
  const cleanD = dayStr.trim();

  if (!/^\d{4}$/.test(cleanY) || !/^\d{1,2}$/.test(cleanM) || !/^\d{1,2}$/.test(cleanD)) {
    return { valid: false, formatted: '' };
  }

  const year = parseInt(cleanY, 10);
  const month = parseInt(cleanM, 10);
  const day = parseInt(cleanD, 10);

  if (year < 1930 || year > 2018 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, formatted: '' };
  }

  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    return { valid: false, formatted: '' };
  }

  const formatted = `${cleanY}-${cleanM.padStart(2, '0')}-${cleanD.padStart(2, '0')}`;
  return { valid: true, formatted };
}

/**
 * Live Age Calculator from Date of Birth string (YYYY-MM-DD)
 */
export function calculateAge(dobString?: string | null): number {
  if (!dobString) return 25;
  const parts = dobString.split('-');
  if (parts.length !== 3) return 25;

  const check = isValidCalendarDob(parts[0], parts[1], parts[2]);
  if (!check.valid) return 25;

  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);

  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age--;
  }
  return Math.max(10, Math.min(100, age));
}

export type TransformationPace = 'Slow & steady' | 'Moderate' | 'Fast';

export interface PaceConfig {
  key: TransformationPace;
  rateMultiplier: number;
  lossDelta: number;
  gainDelta: number;
  proteinBoost: number;
}

export function getPaceConfig(pace?: string | null): PaceConfig {
  const normalized = (pace || '').toLowerCase();
  if (normalized.includes('slow')) {
    return {
      key: 'Slow & steady',
      rateMultiplier: 0.75,
      lossDelta: -250,
      gainDelta: 200,
      proteinBoost: 0,
    };
  }
  if (normalized.includes('fast')) {
    return {
      key: 'Fast',
      rateMultiplier: 1.35,
      lossDelta: -600,
      gainDelta: 450,
      proteinBoost: 0.1,
    };
  }
  return {
    key: 'Moderate',
    rateMultiplier: 1.0,
    lossDelta: -400,
    gainDelta: 300,
    proteinBoost: 0,
  };
}

export function calculatePacedWeeklyRateKg(params: {
  currentWeightKg: number;
  targetWeightKg: number;
  timelineDays: number;
  pace?: string | null;
}): number {
  const weeks = params.timelineDays > 0 ? params.timelineDays / 7 : 1;
  const totalDiff = Math.abs(params.targetWeightKg - params.currentWeightKg);
  const baseRate = weeks > 0 ? totalDiff / weeks : 0;
  const paceCfg = getPaceConfig(params.pace);
  return Math.round(baseRate * paceCfg.rateMultiplier * 100) / 100;
}

export interface CalculatedPlanTargets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  water: number;
  proteinPerKg: number;
}

/**
 * Science-backed Mifflin-St Jeor daily nutrition calculator
 * Incorporates goalPace (Slow & steady | Moderate | Fast) and aligns Moderate baseline with lib/nutrition-baseline.ts
 */
export function calculateDailyTargets(params: {
  sex?: string;
  age?: number;
  heightCm?: number;
  weightKg?: number;
  workoutFrequency?: string;
  primaryGoal?: string;
  desiredTargetWeightKg?: number;
  goalDays?: number;
  goalPace?: string;
}): CalculatedPlanTargets {
  const weight = params.weightKg && params.weightKg > 0 ? params.weightKg : 70;
  const height = params.heightCm && params.heightCm > 0 ? params.heightCm : 175;
  const age = params.age && params.age > 0 ? params.age : 25;
  const sex = params.sex || 'Male';
  const isFemale = sex.toLowerCase().includes('female');

  // 1. Basal Metabolic Rate (BMR) - Mifflin-St Jeor
  const bmr = 10 * weight + 6.25 * height - 5 * age + (isFemale ? -161 : 5);

  // 2. Activity Multiplier based on workout frequency
  const freq = (params.workoutFrequency || '').toLowerCase();
  let activityMultiplier = 1.4; // default moderate
  if (
    freq.includes('7+') ||
    freq.includes('every day') ||
    freq.includes('daily') ||
    freq.includes('athlete') ||
    freq.includes('6-7')
  ) {
    activityMultiplier = 1.725;
  } else if (freq.includes('4-6') || freq.includes('5') || freq.includes('active')) {
    activityMultiplier = 1.55;
  } else if (
    freq.includes('0-3') || freq.includes('0-4') ||
    freq.includes('1-3') ||
    freq.includes('sedentary') ||
    freq.includes('light')
  ) {
    activityMultiplier = 1.35;
  }

  let tdee = bmr * activityMultiplier;

  // 3. Fitness goal & pace adjustment
  const paceCfg = getPaceConfig(params.goalPace);
  const goal = (params.primaryGoal || '').toLowerCase();
  if (
    goal.includes('lose') ||
    goal.includes('fat loss') ||
    goal.includes('cut') ||
    goal.includes('weight loss')
  ) {
    tdee += paceCfg.lossDelta;
  } else if (
    goal.includes('build') ||
    goal.includes('muscle') ||
    goal.includes('hypertrophy') ||
    goal.includes('mass') ||
    goal.includes('gain')
  ) {
    tdee += paceCfg.gainDelta;
  }

  // Rounded to nearest 50 kcal
  const dailyCalorieGoal = Math.max(1200, Math.min(4500, Math.round(tdee / 50) * 50));

  // 4. Macro Distribution
  let proteinPerKg = 1.6;
  if (
    goal.includes('muscle') ||
    goal.includes('build') ||
    freq.includes('4-6') ||
    freq.includes('7+')
  ) {
    proteinPerKg = 2.0;
  } else if (goal.includes('lose') || goal.includes('fat loss')) {
    proteinPerKg = 1.8;
  }
  proteinPerKg = Math.round((proteinPerKg + paceCfg.proteinBoost) * 10) / 10;

  const protein = Math.max(60, Math.min(260, Math.round(weight * proteinPerKg)));
  const effectiveProteinPerKg = Math.round((protein / weight) * 10) / 10;

  // Fat: ~25% of calories / 9
  const fat = Math.max(40, Math.min(120, Math.round((dailyCalorieGoal * 0.25) / 9)));

  // Carbs: Remaining calories / 4
  const carbCalories = dailyCalorieGoal - protein * 4 - fat * 9;
  const carbs = Math.max(100, Math.min(600, Math.round(carbCalories / 4)));

  const water = 3000;

  return {
    calories: dailyCalorieGoal,
    protein,
    carbs,
    fat,
    water,
    proteinPerKg: effectiveProteinPerKg,
  };
}

/**
 * Universal safe API caller for mobile auth flows
 */
export async function mobileApiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const token = await getSecureToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const urlsToTry = [`${normalizeApiUrl(API_BASE_URL)}${cleanPath}`];
  if (isDevEnv) {
    if (LOCAL_USB_URL) urlsToTry.push(`${LOCAL_USB_URL}${cleanPath}`);
    if (LOCAL_LAN_URL) urlsToTry.push(`${LOCAL_LAN_URL}${cleanPath}`);
  }

  let lastServerError: { ok: false; status: number; error: string } | null = null;

  for (const url of urlsToTry) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });

      let json: any = null;
      try {
        json = await res.json();
      } catch {
        json = null;
      }

      if (res.ok) {
        return {
          ok: true,
          status: res.status,
          data: json as T,
        };
      }

      const errorMessage =
        json?.error || json?.message || `Request failed with status ${res.status}`;

      // Never mask 4xx server responses (including 403, 429, 400, 401, 409, 422) as 503
      if (res.status >= 400 && res.status < 500) {
        return {
          ok: false,
          status: res.status,
          error: errorMessage,
        };
      }

      lastServerError = {
        ok: false,
        status: res.status,
        error: errorMessage,
      };
    } catch {
      // Continue to next endpoint URL
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastServerError) {
    return lastServerError;
  }

  return {
    ok: false,
    status: 503,
    error: 'Could not connect to server. Please check your network.',
  };
}
