import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_KITCHEN_VOLUMES } from './portionConverter';
import type { KitchenProfile } from './types';

/**
 * User-scoped My Kitchen utensil calibration persisted in AsyncStorage.
 * Key pattern: `@nutribooth_kitchen_v2_<userId>`
 */

export const DEFAULT_KITCHEN_PROFILE: KitchenProfile = {
  ...DEFAULT_KITCHEN_VOLUMES,
  katoriConfirmed: false,
};

function kitchenKey(userId?: string | null): string {
  const safeId = (userId || 'anon').trim() || 'anon';
  return `@nutribooth_kitchen_v2_${safeId}`;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.max(min, Math.min(max, value)));
}

export function sanitizeKitchenProfile(raw: Partial<KitchenProfile> | null | undefined): KitchenProfile {
  const input = raw || {};
  const smallKatoriMl = clamp(input.smallKatoriMl, 50, 200, DEFAULT_KITCHEN_PROFILE.smallKatoriMl);
  const mediumKatoriMl = clamp(
    input.mediumKatoriMl,
    Math.max(smallKatoriMl + 10, 80),
    350,
    DEFAULT_KITCHEN_PROFILE.mediumKatoriMl
  );
  const largeKatoriMl = clamp(
    input.largeKatoriMl,
    Math.max(mediumKatoriMl + 10, 120),
    500,
    DEFAULT_KITCHEN_PROFILE.largeKatoriMl
  );

  return {
    smallKatoriMl,
    mediumKatoriMl,
    largeKatoriMl,
    bowlMl: clamp(input.bowlMl, 100, 1000, DEFAULT_KITCHEN_PROFILE.bowlMl),
    glassMl: clamp(input.glassMl, 100, 750, DEFAULT_KITCHEN_PROFILE.glassMl),
    cupMl: clamp(input.cupMl, 80, 500, DEFAULT_KITCHEN_PROFILE.cupMl),
    plateG: clamp(input.plateG, 150, 800, DEFAULT_KITCHEN_PROFILE.plateG),
    tspMl: clamp(input.tspMl, 2, 15, DEFAULT_KITCHEN_PROFILE.tspMl),
    tbspMl: clamp(input.tbspMl, 8, 30, DEFAULT_KITCHEN_PROFILE.tbspMl),
    ladleMl: clamp(input.ladleMl, 25, 150, DEFAULT_KITCHEN_PROFILE.ladleMl),
    katoriConfirmed: Boolean(input.katoriConfirmed),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : undefined,
  };
}

export async function loadKitchenProfile(userId?: string | null): Promise<KitchenProfile> {
  try {
    const raw = await AsyncStorage.getItem(kitchenKey(userId));
    if (!raw) return { ...DEFAULT_KITCHEN_PROFILE };
    const parsed = JSON.parse(raw) as Partial<KitchenProfile>;
    return sanitizeKitchenProfile(parsed);
  } catch {
    return { ...DEFAULT_KITCHEN_PROFILE };
  }
}

export async function saveKitchenProfile(
  userId: string | null | undefined,
  profile: Partial<KitchenProfile>
): Promise<KitchenProfile> {
  const sanitized = sanitizeKitchenProfile({
    ...DEFAULT_KITCHEN_PROFILE,
    ...profile,
    updatedAt: new Date().toISOString(),
  });
  await AsyncStorage.setItem(kitchenKey(userId), JSON.stringify(sanitized));
  return sanitized;
}

export async function resetKitchenProfile(userId?: string | null): Promise<KitchenProfile> {
  await AsyncStorage.removeItem(kitchenKey(userId));
  return { ...DEFAULT_KITCHEN_PROFILE };
}
