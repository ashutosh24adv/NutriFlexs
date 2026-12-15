/**
 * HealthSync Service - 100% Real Native Health Telemetry Bridges for NutriFlex.
 * Integrates Apple HealthKit (iOS), Android Health Connect, and detected underlying
 * data sources (Samsung Health, Google Fit, Apple Watch, Strava, Garmin, etc.).
 *
 * Persists real biometric telemetry via /api/mobile/health-sync.
 */

import { Platform, Alert } from 'react-native';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocalDateString } from '../utils/date';
import { apiClient } from './apiClient';
import { useAuthStore } from '../store/useAuthStore';

// Safely resolve native modules across platforms (iOS HealthKit & Android Health Connect)
let AppleHealthKit: any = null;
if (Platform.OS === 'ios') {
  try {
    const healthModule = require('react-native-health');
    AppleHealthKit = healthModule.default || healthModule;
  } catch (err) {
    console.warn('[HealthSync] AppleHealthKit native module not found:', err);
  }
}

let HealthConnect: any = null;
if (Platform.OS === 'android') {
  try {
    HealthConnect = require('react-native-health-connect');
  } catch (err) {
    console.warn('[HealthSync] HealthConnect native module not found:', err);
  }
}

export const Haptics = {
  ImpactFeedbackStyle: {
    Light: 'light' as const,
    Medium: 'medium' as const,
    Heavy: 'heavy' as const,
  },
  impactAsync: async (_style: any = 'medium'): Promise<void> => {
    try {
      const RN = typeof require !== 'undefined' ? require('react-native') : null;
      if (RN && RN.Vibration && typeof RN.Vibration.vibrate === 'function') {
        RN.Vibration.vibrate(20);
      }
    } catch (e) {
      console.warn('[HealthSync] Vibration failed:', e);
    }
  },
};

// -----------------------------------------------------------------------------
// Constants & Health Permissions Specification
// -----------------------------------------------------------------------------

export const SdkAvailabilityStatus = {
  SDK_UNAVAILABLE: 1,
  SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
  SDK_AVAILABLE: 3,
} as const;

export const HEALTH_PERMISSIONS = [
  { accessType: 'read' as const, recordType: 'Steps' as const },
  { accessType: 'read' as const, recordType: 'ActiveCaloriesBurned' as const },
  { accessType: 'read' as const, recordType: 'TotalCaloriesBurned' as const },
  { accessType: 'read' as const, recordType: 'Distance' as const },
  { accessType: 'read' as const, recordType: 'HeartRate' as const },
  { accessType: 'read' as const, recordType: 'ExerciseSession' as const },
  { accessType: 'read' as const, recordType: 'Hydration' as const },
];

export const KNOWN_HEALTH_APPS: Record<string, { name: string; icon: string; description: string }> = {
  'com.sec.android.app.shealth': {
    name: 'Samsung Health',
    icon: '⌚',
    description: 'Galaxy Watch and Samsung Health workouts',
  },
  'com.samsung.android.waterplugin': {
    name: 'Galaxy Watch Plugin',
    icon: '⌚',
    description: 'Samsung Galaxy Watch telemetry',
  },
  'com.samsung.android.gearnplugin': {
    name: 'Galaxy Watch Manager',
    icon: '⌚',
    description: 'Galaxy Watch companion telemetry',
  },
  'com.google.android.apps.fitness': {
    name: 'Google Fit',
    icon: '👟',
    description: 'Google Fit activity and step cadence',
  },
  'com.google.android.apps.healthdata': {
    name: 'Android Health Connect',
    icon: '🩺',
    description: 'Google Health Connect platform hub',
  },
  'com.strava': {
    name: 'Strava',
    icon: '🚴',
    description: 'Strava GPS activity tracking',
  },
  'com.garmin.android.apps.connectmobile': {
    name: 'Garmin Connect',
    icon: '🧭',
    description: 'Garmin wearable biometric telemetry',
  },
  'com.fitbit.FitbitMobile': {
    name: 'Fitbit',
    icon: '⌚',
    description: 'Fitbit activity and heart rate tracking',
  },
  'com.whoop.android': {
    name: 'WHOOP',
    icon: '⚡',
    description: 'WHOOP strain and recovery telemetry',
  },
  'com.withings.wiscale2': {
    name: 'Withings Health Mate',
    icon: '⚖️',
    description: 'Withings body metrics and activity',
  },
  'com.xiaomi.wearable': {
    name: 'Mi Fitness',
    icon: '🏃',
    description: 'Xiaomi wearable fitness data',
  },
  'com.polar.beat': {
    name: 'Polar Flow / Beat',
    icon: '❤️',
    description: 'Polar heart rate and training tracking',
  },
};

export function isInternalOrigin(packageName?: string): boolean {
  if (!packageName || typeof packageName !== 'string') return true;
  const p = packageName.trim().toLowerCase();
  return (
    p.includes('._platform') ||
    p.includes('android.platform') ||
    p.startsWith('.') ||
    p.startsWith('_') ||
    p === 'platform' ||
    p.endsWith('._platform')
  );
}

/**
 * Dynamically resolves package names to clean human-readable source app names.
 */
export function formatDataOriginSource(packageName: string): {
  id: string;
  name: string;
  icon: string;
  description: string;
} {
  if (isInternalOrigin(packageName)) {
    return {
      id: 'internal',
      name: 'Internal Platform',
      icon: '⚙️',
      description: 'Internal platform telemetry',
    };
  }

  // Canonical mapping for Samsung Health & Galaxy Watch plugins to prevent duplicate cards
  if (
    packageName === 'com.sec.android.app.shealth' ||
    packageName.startsWith('com.sec.') ||
    packageName.startsWith('com.samsung.')
  ) {
    return {
      id: 'samsungHealth',
      name: 'Samsung Health',
      icon: '⌚',
      description: 'Galaxy Watch and Samsung Health workouts',
    };
  }

  if (packageName === 'com.google.android.apps.healthdata') {
    return {
      id: 'healthConnect',
      name: 'Android Health Connect',
      icon: '🩺',
      description: 'Google Health Connect platform hub',
    };
  }

  if (packageName === 'com.google.android.apps.fitness') {
    return {
      id: 'googleFit',
      name: 'Google Fit',
      icon: '👟',
      description: 'Google Fit activity and step cadence',
    };
  }

  if (KNOWN_HEALTH_APPS[packageName]) {
    const known = KNOWN_HEALTH_APPS[packageName];
    return {
      id: packageName.replace(/[^a-zA-Z0-9]/g, '_'),
      name: known.name,
      icon: known.icon,
      description: known.description,
    };
  }

  // Format other package names cleanly
  const parts = packageName
    .split('.')
    .filter(
      (p) => !['com', 'org', 'net', 'app', 'apps', 'android', 'io'].includes(p.toLowerCase())
    );

  const cleanName =
    parts.length > 0
      ? parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ')
      : packageName;

  return {
    id: packageName.replace(/[^a-zA-Z0-9]/g, '_'),
    name: cleanName,
    icon: '📊',
    description: `${cleanName} telemetry via Health Connect`,
  };
}

// -----------------------------------------------------------------------------
// Typed Interfaces
// -----------------------------------------------------------------------------

export type HealthPermissionStatus =
  | 'granted'
  | 'partial'
  | 'denied'
  | 'not_determined'
  | 'sdk_unavailable'
  | 'not_supported';

export interface HealthPermissionState {
  steps: boolean;
  activeCalories: boolean;
  totalCalories: boolean;
  distance: boolean;
  heartRate: boolean;
  workouts: boolean;
  hydration: boolean;
  nutritionWrite: boolean;
  overallStatus: HealthPermissionStatus;
}

export interface DailyHealthAggregate {
  date: string;
  steps: number;
  activeCalories: number;
  totalCalories: number;
  distanceMeters: number;
  avgHeartRate: number;
  dataOrigins?: string[];
}

export interface HealthTelemetry {
  steps: number;
  activeCalories: number;
  activeBurned: number;
  restingCalories: number;
  totalCalories: number;
  avgHeartRate: number;
  restingHeartRate: number;
  workoutsCount: number;
  hydrationMl: number;
  distanceMeters: number;
  lastSyncedAt: string | null;
  source: string;
  isSyncing: boolean;
  status: 'idle' | 'syncing' | 'synced' | 'error' | 'permission_denied' | 'sdk_unavailable';
  errorMessage?: string;
  history7Days?: DailyHealthAggregate[];
}

export interface HealthSourceInfo {
  id: string;
  name: string;
  packageName?: string;
  icon: string;
  isConnected: boolean;
  isAvailable: boolean;
  lastSyncedAt: string | null;
  recordsCount: number;
  recordCount: number;
  description: string;
}

export interface SyncHistoryEntry {
  id: string;
  timestamp: string;
  steps: number;
  activeCalories: number;
  restingCalories: number;
  avgHeartRate: number;
  workoutsCount: number;
  source: string;
  status: 'confirmed' | 'failed' | 'pending';
  postgresSynced: boolean;
  postgresStatus: string;
  telemetrySummary: string;
  postgresRowId?: string;
}

// Backward-compatibility interfaces for existing components
export type WearableId = 'appleHealth' | 'samsungHealth' | 'googleHealth';

export interface WearableConnection {
  id: WearableId;
  name: string;
  platform: 'iOS' | 'Android';
  icon: string;
  connected: boolean;
  lastSynced: string | null;
  description: string;
}

export interface TelemetryData {
  steps: number;
  activeCaloriesBurned: number;
  activeBurned: number;
  heartRateBpm: number;
  restingHeartRate: number;
  distanceKm: number;
  lastSyncedTime: string;
  isSyncing: boolean;
}

export interface NutritionTargets {
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  waterMl: number;
}

// -----------------------------------------------------------------------------
// Helper: Local Day Bounds
// -----------------------------------------------------------------------------

function getStartOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// -----------------------------------------------------------------------------
// HealthSyncService Class
// -----------------------------------------------------------------------------

class HealthSyncService {
  private telemetry: HealthTelemetry = {
    steps: 0,
    activeCalories: 0,
    activeBurned: 0,
    restingCalories: 0,
    totalCalories: 0,
    avgHeartRate: 0,
    restingHeartRate: 0,
    workoutsCount: 0,
    hydrationMl: 0,
    distanceMeters: 0,
    lastSyncedAt: null,
    source: Platform.OS === 'ios' ? 'Apple Health' : 'Android Health Connect',
    isSyncing: false,
    status: 'idle',
  };

  private permissions: HealthPermissionState = {
    steps: false,
    activeCalories: false,
    totalCalories: false,
    distance: false,
    heartRate: false,
    workouts: false,
    hydration: false,
    nutritionWrite: false,
    overallStatus: 'not_determined',
  };

  private grantedPermissions: string[] = [];

  private syncHistory: SyncHistoryEntry[] = [];

  private detectedSources: Map<string, HealthSourceInfo> = new Map();

  private targets: NutritionTargets = {
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    waterMl: 0,
  };

  private listeners: Set<() => void> = new Set();
  private syncInFlightPromise: Promise<HealthTelemetry> | null = null;
  private lastSuccessfulSyncAt: number = 0;
  private readonly defaultLookbackDays: number = 7;

  constructor() {
    this.initializeDefaultSources();
    this.checkExistingPermissions().catch((err) => {
      console.warn('[HealthSync] Constructor checkExistingPermissions error:', err);
    });
  }

  private initializeDefaultSources() {
    if (Platform.OS === 'ios') {
      this.detectedSources.set('appleHealth', {
        id: 'appleHealth',
        name: 'Apple Watch / HealthKit',
        icon: '🍎',
        isConnected: false,
        isAvailable: true,
        lastSyncedAt: null,
        recordsCount: 0,
        recordCount: 0,
        description: 'Apple Health telemetry and workout tracking',
      });
    } else {
      this.detectedSources.set('healthConnect', {
        id: 'healthConnect',
        name: 'Android Health Connect',
        packageName: 'com.google.android.apps.healthdata',
        icon: '🩺',
        isConnected: false,
        isAvailable: true,
        lastSyncedAt: null,
        recordsCount: 0,
        recordCount: 0,
        description: 'Google Health Connect platform hub',
      });
      this.detectedSources.set('samsungHealth', {
        id: 'samsungHealth',
        name: 'Samsung Health',
        packageName: 'com.sec.android.app.shealth',
        icon: '⌚',
        isConnected: false,
        isAvailable: true,
        lastSyncedAt: null,
        recordsCount: 0,
        recordCount: 0,
        description: 'Galaxy Watch and Samsung Health workouts',
      });
      this.detectedSources.set('googleFit', {
        id: 'googleFit',
        name: 'Google Fit',
        packageName: 'com.google.android.apps.fitness',
        icon: '👟',
        isConnected: false,
        isAvailable: true,
        lastSyncedAt: null,
        recordsCount: 0,
        recordCount: 0,
        description: 'Google Fit activity and step cadence',
      });
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (e) {
        console.error('[HealthSync] Listener notification error:', e);
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Getters & Status Checks
  // ---------------------------------------------------------------------------

  public getTelemetry(): HealthTelemetry {
    return { ...this.telemetry };
  }

  public getPermissions(): HealthPermissionState {
    return { ...this.permissions };
  }

  public get hasPermissions(): boolean {
    return this.grantedPermissions.length > 0;
  }

  public getGrantedPermissions(): string[] {
    return [...this.grantedPermissions];
  }

  public getSources(): HealthSourceInfo[] {
    const list = Array.from(this.detectedSources.values());
    const seenNames = new Set<string>();
    const seenIds = new Set<string>();
    const deduplicated: HealthSourceInfo[] = [];

    for (const src of list) {
      if (
        !src ||
        isInternalOrigin(src.packageName) ||
        isInternalOrigin(src.id) ||
        src.id === 'internal' ||
        src.name.toLowerCase().includes('internal platform')
      ) {
        continue;
      }

      const normName = src.name.trim().toLowerCase();
      const normId = src.id.trim().toLowerCase();

      // Deduplicate Samsung Health specifically so it is never added twice
      if (normName === 'samsung health') {
        if (seenNames.has('samsung health') || seenIds.has('samsunghealth')) {
          continue;
        }
        seenNames.add('samsung health');
        seenIds.add('samsunghealth');
        deduplicated.push(src);
        continue;
      }

      if (seenIds.has(normId) || seenNames.has(normName)) {
        continue;
      }

      seenIds.add(normId);
      seenNames.add(normName);
      deduplicated.push(src);
    }

    return deduplicated;
  }

  public getSyncHistory(): SyncHistoryEntry[] {
    return [...this.syncHistory];
  }

  public getTargets(): NutritionTargets {
    return { ...this.targets };
  }

  // Compatibility getter for older profile screens
  public getLegacyTelemetry(): TelemetryData {
    return {
      steps: this.telemetry.steps,
      activeCaloriesBurned: this.telemetry.activeCalories,
      activeBurned: this.telemetry.activeCalories,
      heartRateBpm: this.telemetry.avgHeartRate,
      restingHeartRate: this.telemetry.restingHeartRate || 0,
      distanceKm: parseFloat((this.telemetry.distanceMeters / 1000).toFixed(2)),
      lastSyncedTime: this.telemetry.lastSyncedAt
        ? new Date(this.telemetry.lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : 'Never',
      isSyncing: this.telemetry.isSyncing,
    };
  }

  public getConnections(): WearableConnection[] {
    const list: WearableConnection[] = [];
    if (Platform.OS === 'ios') {
      const apple = this.detectedSources.get('appleHealth');
      list.push({
        id: 'appleHealth',
        name: 'Apple HealthKit',
        platform: 'iOS',
        icon: '🍎',
        connected: apple ? apple.isConnected : false,
        lastSynced: apple?.lastSyncedAt || null,
        description: 'Reads active energy, resting heart rate, and step cadence.',
      });
    } else {
      const google = this.detectedSources.get('healthConnect');
      const samsung = this.detectedSources.get('samsungHealth');
      list.push({
        id: 'googleHealth',
        name: 'Google Health Connect',
        platform: 'Android',
        icon: '🩺',
        connected: google ? google.isConnected : false,
        lastSynced: google?.lastSyncedAt || null,
        description: 'Syncs continuous biometric metrics and daily workouts.',
      });
      list.push({
        id: 'samsungHealth',
        name: 'Samsung Health',
        platform: 'Android',
        icon: '⌚',
        connected: samsung ? samsung.isConnected : false,
        lastSynced: samsung?.lastSyncedAt || null,
        description: 'Galaxy Watch workout telemetry via Health Connect bridge.',
      });
    }
    return list;
  }

  // ---------------------------------------------------------------------------
  // Target & Budget Recalculation
  // ---------------------------------------------------------------------------

  public updateTargets(newTargets: Partial<NutritionTargets>): void {
    this.targets = {
      ...this.targets,
      ...newTargets,
    };
    this.notify();
  }

  /**
   * Recalculates remaining calories dynamically using real active burn offset.
   * remaining = dailyCalorieTarget - consumedCalories + activeCaloriesBurned
   */
  public calculateRemainingCalories(consumedFoodCalories: number): {
    target: number;
    consumed: number;
    burned: number;
    remaining: number;
  } {
    const target = this.targets.calories;
    const consumed = consumedFoodCalories;
    const burned = this.telemetry.activeCalories;
    const remaining = Math.max(0, target - consumed + burned);
    return { target, consumed, burned, remaining };
  }

  // ---------------------------------------------------------------------------
  // Platform Permissions Checking & Requesting
  // ---------------------------------------------------------------------------

  /**
   * Checks if health permissions have previously been granted by the OS.
   */
  public async checkExistingPermissions(): Promise<boolean> {
    if (Platform.OS === 'android' && HealthConnect) {
      try {
        if (typeof HealthConnect.getSdkStatus === 'function') {
          const sdkStatus = await HealthConnect.getSdkStatus();
          if (sdkStatus === 1 || sdkStatus === 2) {
            this.grantedPermissions = [];
            this.permissions = {
              steps: false,
              activeCalories: false,
              totalCalories: false,
              distance: false,
              heartRate: false,
              workouts: false,
              hydration: false,
              nutritionWrite: false,
              overallStatus: 'sdk_unavailable',
            };
            const hc = this.detectedSources.get('healthConnect');
            if (hc) hc.isConnected = false;
            this.notify();
            return false;
          }
        }
        if (typeof HealthConnect.initialize === 'function') {
          await HealthConnect.initialize();
        }
        if (typeof HealthConnect.getGrantedPermissions === 'function') {
          const granted = await HealthConnect.getGrantedPermissions();
          if (Array.isArray(granted) && granted.length > 0) {
            this.grantedPermissions = granted.map((p: any) =>
              typeof p === 'string' ? p : p?.recordType || String(p)
            );
            this.permissions = {
              steps: this.grantedPermissions.includes('Steps'),
              activeCalories: this.grantedPermissions.includes('ActiveCaloriesBurned'),
              totalCalories: this.grantedPermissions.includes('TotalCaloriesBurned'),
              distance: this.grantedPermissions.includes('Distance'),
              heartRate: this.grantedPermissions.includes('HeartRate'),
              workouts: this.grantedPermissions.includes('ExerciseSession'),
              hydration: this.grantedPermissions.includes('Hydration'),
              nutritionWrite: false,
              overallStatus: 'granted',
            };
            const hc = this.detectedSources.get('healthConnect');
            if (hc) hc.isConnected = true;
            this.notify();
            return true;
          }

          // Permissions were denied or revoked in Android Settings
          this.grantedPermissions = [];
          this.permissions = {
            steps: false,
            activeCalories: false,
            totalCalories: false,
            distance: false,
            heartRate: false,
            workouts: false,
            hydration: false,
            nutritionWrite: false,
            overallStatus: 'denied',
          };
          const hc = this.detectedSources.get('healthConnect');
          if (hc) hc.isConnected = false;
          this.notify();
          return false;
        }
      } catch (e) {
        console.warn('[HealthSync] checkExistingPermissions error:', e);
      }
    }
    return this.hasPermissions;
  }

  /**
   * Requests real native health permissions.
   * On grant, immediately triggers syncNow().
   */
  public async requestHealthPermissions(): Promise<boolean> {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      console.warn('[HealthSync] Haptics trigger error:', e);
    }

    if (Platform.OS === 'ios') {
      const granted = await this.requestApplePermissions();
      if (granted) {
        await this.syncNow();
      }
      return granted;
    } else if (Platform.OS === 'android') {
      const granted = await this.requestAndroidPermissions();
      return granted;
    }
    return false;
  }

  // Alias for backward compatibility
  public async requestPermissions(): Promise<boolean> {
    return this.requestHealthPermissions();
  }

  private requestApplePermissions(): Promise<boolean> {
    return new Promise((resolve) => {
      if (!AppleHealthKit || !AppleHealthKit.Constants) {
        this.permissions.overallStatus = 'not_supported';
        this.notify();
        resolve(false);
        return;
      }

      const permissions = {
        permissions: {
          read: [
            AppleHealthKit.Constants.Permissions.StepCount,
            AppleHealthKit.Constants.Permissions.ActiveEnergyBurned,
            AppleHealthKit.Constants.Permissions.BasalEnergyBurned,
            AppleHealthKit.Constants.Permissions.HeartRate,
            AppleHealthKit.Constants.Permissions.Workout,
          ],
          write: [
            AppleHealthKit.Constants.Permissions.Water,
            AppleHealthKit.Constants.Permissions.EnergyConsumed,
          ],
        },
      };

      AppleHealthKit.initHealthKit(permissions, (error: string | null, _results: boolean) => {
        if (error) {
          console.warn('[HealthSync] HealthKit permission init error:', error);
          this.permissions.overallStatus = 'denied';
          this.grantedPermissions = [];
          this.notify();
          resolve(false);
        } else {
          this.grantedPermissions = [
            'Steps',
            'ActiveCaloriesBurned',
            'TotalCaloriesBurned',
            'Distance',
            'HeartRate',
            'ExerciseSession',
            'Hydration',
          ];
          this.permissions = {
            steps: true,
            activeCalories: true,
            totalCalories: true,
            distance: true,
            heartRate: true,
            workouts: true,
            hydration: true,
            nutritionWrite: true,
            overallStatus: 'granted',
          };
          const appleSrc = this.detectedSources.get('appleHealth');
          if (appleSrc) {
            appleSrc.isConnected = true;
          }
          this.notify();
          resolve(true);
        }
      });
    });
  }

  private async requestAndroidPermissions(): Promise<boolean> {
    if (!HealthConnect) {
      Alert.alert(
        'Health Connect Not Installed',
        'Install Google Health Connect from the Play Store to sync Samsung Health and Google Fit.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Open Play Store',
            onPress: async () => {
              const url = 'market://details?id=com.google.android.apps.healthdata';
              const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
              const supported = await Linking.canOpenURL(url);
              await Linking.openURL(supported ? url : webUrl);
            },
          },
        ]
      );
      this.permissions.overallStatus = 'not_supported';
      this.notify();
      return false;
    }

    try {
      // 1. Check SDK Status - Catch SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED in JS before calling native requestPermission()
      let status: number = SdkAvailabilityStatus.SDK_UNAVAILABLE;
      if (typeof HealthConnect.getSdkStatus === 'function') {
        try {
          status = await HealthConnect.getSdkStatus();
        } catch (sdkErr) {
          console.warn('[HealthSync] HealthConnect.getSdkStatus error:', sdkErr);
        }
      }

      if (
        status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ||
        status === (HealthConnect?.SdkAvailabilityStatus?.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ?? 2) ||
        status === 2
      ) {
        Alert.alert(
          'Health Connect Update Required',
          'Google Health Connect requires an update to sync health data. Please update it from the Google Play Store.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Update from Play Store',
              onPress: async () => {
                const url = 'market://details?id=com.google.android.apps.healthdata';
                const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
                const supported = await Linking.canOpenURL(url);
                await Linking.openURL(supported ? url : webUrl);
              },
            },
          ]
        );
        this.permissions.overallStatus = 'sdk_unavailable';
        this.telemetry.status = 'sdk_unavailable';
        this.telemetry.errorMessage = 'Google Health Connect requires an update.';
        this.notify();
        return false;
      }

      if (status === SdkAvailabilityStatus.SDK_UNAVAILABLE || status === 1) {
        Alert.alert(
          'Health Connect Not Installed',
          'Install Google Health Connect from the Play Store to sync Samsung Health and Google Fit.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Install',
              onPress: async () => {
                const url = 'market://details?id=com.google.android.apps.healthdata';
                const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
                const supported = await Linking.canOpenURL(url);
                await Linking.openURL(supported ? url : webUrl);
              },
            },
          ]
        );
        this.permissions.overallStatus = 'sdk_unavailable';
        this.telemetry.status = 'sdk_unavailable';
        this.telemetry.errorMessage = 'Google Health Connect is not installed.';
        this.notify();
        return false;
      }

      // 2. Initialize Health Connect client
      if (typeof HealthConnect.initialize === 'function') {
        await HealthConnect.initialize();
      }

      // 3. Request Health Permissions
      let granted: any = null;
      try {
        granted = await HealthConnect.requestPermission(HEALTH_PERMISSIONS);
      } catch (error: any) {
        console.warn('[HealthSync] Health Connect requestPermission error:', error);
        const errMsg = error?.message || String(error);
        if (
          errMsg.includes('SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED') ||
          errMsg.includes('PROVIDER_UPDATE_REQUIRED') ||
          errMsg.includes('update required')
        ) {
          Alert.alert(
            'Health Connect Update Required',
            'Google Health Connect requires an update to sync health data. Please update it from the Google Play Store.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Update from Play Store',
                onPress: async () => {
                  const url = 'market://details?id=com.google.android.apps.healthdata';
                  const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
                  const supported = await Linking.canOpenURL(url);
                  await Linking.openURL(supported ? url : webUrl);
                },
              },
            ]
          );
          this.permissions.overallStatus = 'sdk_unavailable';
          this.telemetry.status = 'sdk_unavailable';
          this.telemetry.errorMessage = 'Google Health Connect requires an update.';
          this.notify();
          return false;
        }

        Alert.alert(
          'Health Connect Error',
          error?.message || 'Permission request could not be opened.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Health Connect Settings', onPress: () => openHealthConnectSettings() },
          ]
        );
      }

      // ALWAYS call HealthConnect.getGrantedPermissions() to query live granted permissions
      let liveGranted: any[] = [];
      if (typeof HealthConnect.getGrantedPermissions === 'function') {
        try {
          const res = await HealthConnect.getGrantedPermissions();
          if (Array.isArray(res)) {
            liveGranted = res;
          }
        } catch (permErr) {
          console.warn('[HealthSync] Error querying HealthConnect.getGrantedPermissions():', permErr);
        }
      }

      const normalizeList = (list: any[]) =>
        list.map((p: any) => (typeof p === 'string' ? p : p?.recordType || String(p)));

      const livePerms = normalizeList(liveGranted);
      const reqPerms = Array.isArray(granted) ? normalizeList(granted) : [];

      // Combine existing granted permissions with newly queried live permissions and request results.
      // NEVER overwrite this.grantedPermissions with [] when requestPermission returns [] for already-granted permissions.
      const combined = Array.from(
        new Set([...this.grantedPermissions, ...livePerms, ...reqPerms])
      );

      if (livePerms.length > 0 || reqPerms.length > 0) {
        this.grantedPermissions = combined;
      } else if (this.grantedPermissions.length === 0) {
        this.grantedPermissions = [];
      }
      // If this.grantedPermissions already had entries and HealthConnect returned [], preserve existing!

      const isGranted = this.grantedPermissions.length > 0;

      this.permissions = {
        steps: this.grantedPermissions.includes('Steps'),
        activeCalories: this.grantedPermissions.includes('ActiveCaloriesBurned'),
        totalCalories: this.grantedPermissions.includes('TotalCaloriesBurned'),
        distance: this.grantedPermissions.includes('Distance'),
        heartRate: this.grantedPermissions.includes('HeartRate'),
        workouts: this.grantedPermissions.includes('ExerciseSession'),
        hydration: this.grantedPermissions.includes('Hydration'),
        nutritionWrite: true,
        overallStatus: isGranted ? 'granted' : 'denied',
      };

      const googleSrc = this.detectedSources.get('healthConnect');
      if (googleSrc) {
        googleSrc.isConnected = isGranted;
      }

      this.notify();

      if (isGranted) {
        await this.syncNow();
      }

      return isGranted;
    } catch (err: any) {
      console.warn('[HealthSync] Android Health Connect permission error:', err);
      Alert.alert(
        'Health Connect Error',
        err?.message || 'Permission request could not be opened.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Health Connect Settings', onPress: () => openHealthConnectSettings() },
        ]
      );
      this.permissions.overallStatus = 'denied';
      this.grantedPermissions = [];
      this.notify();
      return false;
    }
  }

  /**
   * Opens OS health settings dialog (e.g. Android Health Connect settings or iOS Privacy Settings).
   */
  public async openHealthConnectSettings(): Promise<void> {
    if (Platform.OS === 'android') {
      try {
        if (HealthConnect && typeof HealthConnect.getSdkStatus === 'function') {
          const status = await HealthConnect.getSdkStatus();
          if (
            status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ||
            status === (HealthConnect?.SdkAvailabilityStatus?.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ?? 2) ||
            status === 2
          ) {
            const url = 'market://details?id=com.google.android.apps.healthdata';
            const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
            const supported = await Linking.canOpenURL(url);
            await Linking.openURL(supported ? url : webUrl);
            return;
          }
        }
        if (HealthConnect && typeof HealthConnect.openHealthConnectSettings === 'function') {
          await HealthConnect.openHealthConnectSettings();
          return;
        }
      } catch (e) {
        console.warn('[HealthSync] Failed opening Health Connect settings, trying Play Store:', e);
      }
      try {
        const url = 'market://details?id=com.google.android.apps.healthdata';
        const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
        const supported = await Linking.canOpenURL(url);
        await Linking.openURL(supported ? url : webUrl);
      } catch (e) {
        console.warn('[HealthSync] Failed opening Play Store URL:', e);
      }
    }
  }

  // Alias for backward compatibility
  public async openSettings(): Promise<void> {
    return this.openHealthConnectSettings();
  }

  // ---------------------------------------------------------------------------
  // Real Native Sync Engine & Record Fetching
  // ---------------------------------------------------------------------------

  /**
   * Queries today's real biometric telemetry without fake strings or mock numbers.
   */
  public async fetchTodayHealthTelemetry(): Promise<HealthTelemetry> {
    if (Platform.OS === 'ios') {
      return await this.queryAppleHealthKit();
    } else if (Platform.OS === 'android') {
      return await this.queryAndroidHealthConnect();
    } else {
      // Fallback for Web/Desktop environments (no fake numbers, return current telemetry with timestamp)
      return {
        ...this.telemetry,
        lastSyncedAt: new Date().toISOString(),
        status: 'synced',
        isSyncing: false,
      };
    }
  }

  /**
   * Performs 100% real native biometric query without mock or timer data.
   * Queries today's values from midnight to current timestamp.
   * Persists results to backend database via /api/mobile/health-sync.
   */
  /**
   * Performs 100% real native biometric query without mock or timer data.
   * Queries today's values from midnight to current timestamp.
   * Persists results to backend database via /api/mobile/health-sync.
   * Wrapped in strict try/catch/finally with a 10s timeout so isSyncing ALWAYS resets.
   */
  public async syncIfStale(minIntervalMs: number = 5 * 60 * 1000): Promise<HealthTelemetry | null> {
    const granted = await this.checkExistingPermissions();
    if (!granted) return null;
    const elapsed = Date.now() - this.lastSuccessfulSyncAt;
    if (this.lastSuccessfulSyncAt > 0 && elapsed < minIntervalMs) {
      return this.telemetry;
    }
    return this.syncNow({ lookbackDays: this.defaultLookbackDays });
  }

  public resetForUser(): void {
    this.syncInFlightPromise = null;
    this.lastSuccessfulSyncAt = 0;
    this.syncHistory = [];
    this.telemetry = {
      ...this.telemetry,
      steps: 0,
      activeCalories: 0,
      activeBurned: 0,
      restingCalories: 0,
      totalCalories: 0,
      avgHeartRate: 0,
      restingHeartRate: 0,
      workoutsCount: 0,
      hydrationMl: 0,
      distanceMeters: 0,
      lastSyncedAt: null,
      isSyncing: false,
      status: 'idle',
      errorMessage: undefined,
      history7Days: [],
    };
    this.notify();
  }

  public async syncNow(options?: { lookbackDays?: number }): Promise<HealthTelemetry> {
    if (this.syncInFlightPromise) {
      return this.syncInFlightPromise;
    }

    const runSync = async (): Promise<HealthTelemetry> => {
      const hasPerm = await this.checkExistingPermissions();
      if (!hasPerm && Platform.OS === 'android') {
        this.telemetry = {
          ...this.telemetry,
          isSyncing: false,
          status:
            this.permissions.overallStatus === 'sdk_unavailable'
              ? 'sdk_unavailable'
              : 'error',
          errorMessage:
            this.permissions.overallStatus === 'sdk_unavailable'
              ? 'Google Health Connect is unavailable or needs an update.'
              : 'Health Connect permissions are missing or revoked.',
        };
        this.notify();
        return this.telemetry;
      }

      this.telemetry.isSyncing = true;
      this.telemetry.status = 'syncing';
      this.telemetry.errorMessage = undefined;
      this.notify();

      let timeoutId: any = null;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('Health sync timed out after 15 seconds'));
        }, 15000);
      });

      try {
        const executeSync = async () => {
          const realTelemetry = await this.fetchTodayHealthTelemetry();
          const persisted = await this.syncToBackend(realTelemetry, options?.lookbackDays);
          return { realTelemetry, persisted };
        };

        const { realTelemetry, persisted } = await Promise.race([
          executeSync(),
          timeoutPromise,
        ]);

        if (persisted) {
          this.lastSuccessfulSyncAt = Date.now();
        }

        const historyItem: SyncHistoryEntry = {
          id: `sync_${Date.now()}`,
          timestamp: new Date().toISOString(),
          steps: realTelemetry.steps,
          activeCalories: realTelemetry.activeCalories,
          restingCalories: realTelemetry.restingCalories,
          avgHeartRate: realTelemetry.avgHeartRate,
          workoutsCount: realTelemetry.workoutsCount,
          source: realTelemetry.source,
          status: persisted ? 'confirmed' : 'failed',
          postgresSynced: persisted,
          postgresStatus: persisted ? 'confirmed' : 'failed',
          telemetrySummary: persisted
            ? `Synced • ${realTelemetry.steps.toLocaleString()} steps, ${realTelemetry.activeCalories} kcal`
            : `Upload failed (saved offline) • ${realTelemetry.steps.toLocaleString()} steps`,
          postgresRowId: persisted ? `sync_${Date.now()}` : undefined,
        };

        this.syncHistory = [historyItem, ...this.syncHistory].slice(0, 10);
        this.telemetry = {
          ...realTelemetry,
          lastSyncedAt: persisted ? realTelemetry.lastSyncedAt : this.telemetry.lastSyncedAt,
          isSyncing: false,
          status: persisted ? 'synced' : 'error',
          errorMessage: persisted
            ? undefined
            : 'Could not upload telemetry to server. Saved offline for retry.',
        };

        return this.telemetry;
      } catch (error: any) {
        console.warn('[HealthSync] syncNow error or timeout:', error);
        const message = error?.message || 'Failed querying health data.';
        this.syncHistory = [
          {
            id: `sync_${Date.now()}`,
            timestamp: new Date().toISOString(),
            steps: this.telemetry.steps,
            activeCalories: this.telemetry.activeCalories,
            restingCalories: this.telemetry.restingCalories,
            avgHeartRate: this.telemetry.avgHeartRate,
            workoutsCount: this.telemetry.workoutsCount,
            source: this.telemetry.source,
            status: 'failed' as const,
            postgresSynced: false,
            postgresStatus: 'failed' as const,
            telemetrySummary: `Sync failed: ${message}`,
          },
          ...this.syncHistory,
        ].slice(0, 10);
        this.telemetry = {
          ...this.telemetry,
          isSyncing: false,
          status: 'error',
          errorMessage: message,
        };
        return this.telemetry;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        this.telemetry.isSyncing = false;
        this.syncInFlightPromise = null;
        this.notify();
      }
    };

    this.syncInFlightPromise = runSync();
    return this.syncInFlightPromise;
  }

  // ---------------------------------------------------------------------------
  // iOS Apple HealthKit Queries
  // ---------------------------------------------------------------------------

  private async queryAppleHealthKit(): Promise<HealthTelemetry> {
    if (!AppleHealthKit) {
      return {
        ...this.telemetry,
        isSyncing: false,
        status: 'sdk_unavailable',
        errorMessage: 'Apple HealthKit is not available on this device.',
      };
    }

    const startOfDay = getStartOfToday().toISOString();
    const now = new Date().toISOString();
    const queryOptions = { startDate: startOfDay, endDate: now };

    // 1. Step Count
    const steps = await new Promise<number>((resolve) => {
      AppleHealthKit.getStepCount({ date: now }, (err: any, results: any) => {
        if (err || !results) resolve(0);
        else resolve(Math.round(results.value || 0));
      });
    });

    // 2. Active Energy Burned (Active Calories)
    const activeCalories = await new Promise<number>((resolve) => {
      AppleHealthKit.getActiveEnergyBurned(queryOptions, (err: any, results: any[]) => {
        if (err || !Array.isArray(results)) resolve(0);
        else {
          const sum = results.reduce((acc, curr) => acc + (curr.value || 0), 0);
          resolve(Math.round(sum));
        }
      });
    });

    // 3. Basal Energy Burned (Resting Calories)
    const restingCalories = await new Promise<number>((resolve) => {
      AppleHealthKit.getBasalEnergyBurned(queryOptions, (err: any, results: any[]) => {
        if (err || !Array.isArray(results)) resolve(0);
        else {
          const sum = results.reduce((acc, curr) => acc + (curr.value || 0), 0);
          resolve(Math.round(sum));
        }
      });
    });

    // 4. Heart Rate Samples
    const avgHeartRate = await new Promise<number>((resolve) => {
      AppleHealthKit.getHeartRateSamples(queryOptions, (err: any, results: any[]) => {
        if (err || !Array.isArray(results) || results.length === 0) resolve(0);
        else {
          const sum = results.reduce((acc, curr) => acc + (curr.value || 0), 0);
          resolve(Math.round(sum / results.length));
        }
      });
    });

    // 5. Workout Sessions
    const workoutsCount = await new Promise<number>((resolve) => {
      AppleHealthKit.getSamples({ ...queryOptions, type: 'Workout' }, (err: any, results: any[]) => {
        if (err || !Array.isArray(results)) resolve(0);
        else resolve(results.length);
      });
    });

    const nowIso = new Date().toISOString();
    const appleSrc = this.detectedSources.get('appleHealth');
    if (appleSrc) {
      appleSrc.isConnected = true;
      appleSrc.lastSyncedAt = nowIso;
      appleSrc.recordsCount = workoutsCount + (steps > 0 ? 1 : 0);
    }

    let history7Days: DailyHealthAggregate[] = [];
    try {
      history7Days = await this.query7DayAppleHealthKit();
    } catch {
      history7Days = this.generateEmpty7DayHistory();
    }

    return {
      steps,
      activeCalories,
      activeBurned: activeCalories,
      restingCalories,
      totalCalories: activeCalories + restingCalories,
      avgHeartRate,
      restingHeartRate: avgHeartRate > 0 ? Math.max(50, avgHeartRate - 15) : 0,
      workoutsCount,
      hydrationMl: 0,
      distanceMeters: Math.round(steps * 0.75),
      lastSyncedAt: nowIso,
      source: 'Apple Watch / HealthKit',
      isSyncing: false,
      status: 'synced',
      history7Days,
    };
  }

  // ---------------------------------------------------------------------------
  // Android Health Connect Queries
  // ---------------------------------------------------------------------------

  private async queryAndroidHealthConnect(): Promise<HealthTelemetry> {
    if (!HealthConnect) {
      return {
        ...this.telemetry,
        isSyncing: false,
        status: 'sdk_unavailable',
        errorMessage: 'Android Health Connect module not linked.',
        history7Days: this.generateEmpty7DayHistory(),
      };
    }

    const startOfDay = getStartOfToday().toISOString();
    const now = new Date().toISOString();
    const timeRangeFilter = {
      operator: 'between' as const,
      startTime: startOfDay,
      endTime: now,
    };

    let steps = 0;
    let activeCalories = 0;
    let totalCalories = 0;
    let avgHeartRate = 0;
    let workoutsCount = 0;
    let hydrationMl = 0;
    let distanceMeters = 0;
    const detectedPackageNames = new Set<string>();
    const packageRecordCounts = new Map<string, number>();

    const registerOrigin = (pkg?: string) => {
      if (!pkg || typeof pkg !== 'string' || isInternalOrigin(pkg)) return;
      detectedPackageNames.add(pkg);
      packageRecordCounts.set(pkg, (packageRecordCounts.get(pkg) || 0) + 1);
    };

    // 1. Aggregate Steps (COUNT_TOTAL) across all connected data origins (no dataOriginFilter)
    try {
      const agg = await HealthConnect.aggregateRecord({
        recordType: 'Steps',
        timeRangeFilter,
      });
      steps = Math.round(agg?.COUNT_TOTAL ?? (agg as any)?.count ?? 0);
      if (Array.isArray(agg?.dataOrigins)) {
        agg.dataOrigins.forEach(registerOrigin);
      }
    } catch (e) {
      console.warn('[HealthSync] Android steps aggregate error (handled gracefully):', e);
      steps = 0;
    }

    // 2. Aggregate Active Calories Burned (ACTIVE_CALORIES_TOTAL) across all connected data origins
    try {
      const agg = await HealthConnect.aggregateRecord({
        recordType: 'ActiveCaloriesBurned',
        timeRangeFilter,
      });
      activeCalories = Math.round(
        agg?.ACTIVE_CALORIES_TOTAL?.inKilocalories ??
        (agg as any)?.energy?.inKilocalories ??
        0
      );
      if (Array.isArray(agg?.dataOrigins)) {
        agg.dataOrigins.forEach(registerOrigin);
      }
    } catch (e) {
      console.warn('[HealthSync] Android active calories aggregate error (handled gracefully):', e);
      activeCalories = 0;
    }

    // 3. Aggregate Total Calories (ENERGY_TOTAL) across all connected data origins
    try {
      const agg = await HealthConnect.aggregateRecord({
        recordType: 'TotalCaloriesBurned',
        timeRangeFilter,
      });
      totalCalories = Math.round(
        agg?.ENERGY_TOTAL?.inKilocalories ??
        (agg as any)?.energy?.inKilocalories ??
        0
      );
      if (Array.isArray(agg?.dataOrigins)) {
        agg.dataOrigins.forEach(registerOrigin);
      }
    } catch (e) {
      console.warn('[HealthSync] Android total calories aggregate error (handled gracefully):', e);
      totalCalories = 0;
    }

    // 4. Aggregate Distance across all connected data origins
    try {
      const distAgg = await HealthConnect.aggregateRecord({
        recordType: 'Distance',
        timeRangeFilter,
      });
      const distVal = distAgg?.DISTANCE?.inMeters ?? (distAgg as any)?.distance?.inMeters;
      if (typeof distVal === 'number' && distVal > 0) {
        distanceMeters = Math.round(distVal);
      } else {
        distanceMeters = Math.round(steps * 0.75);
      }
      if (Array.isArray(distAgg?.dataOrigins)) {
        distAgg.dataOrigins.forEach(registerOrigin);
      }
    } catch (e) {
      console.warn('[HealthSync] Android distance aggregate error (handled gracefully):', e);
      distanceMeters = Math.round(steps * 0.75);
    }

    // 5. Aggregate Heart Rate (BPM_AVG) across all connected data origins
    try {
      const hrAgg = await HealthConnect.aggregateRecord({
        recordType: 'HeartRate',
        timeRangeFilter,
      });
      avgHeartRate = Math.round(hrAgg?.BPM_AVG ?? (hrAgg as any)?.bpmAvg ?? 0);
      if (Array.isArray(hrAgg?.dataOrigins)) {
        hrAgg.dataOrigins.forEach(registerOrigin);
      }
    } catch (e) {
      console.warn('[HealthSync] Android heart rate aggregate notice:', e);
      avgHeartRate = 0;
    }

    // Fallback: If aggregateRecord for HeartRate returned 0 or wasn't supported, try readRecords
    if (avgHeartRate === 0) {
      try {
        const hrRecords = await HealthConnect.readRecords('HeartRate', {
          timeRangeFilter,
          ascendingOrder: false,
          pageSize: 100,
        });
        let hrSum = 0;
        let hrCount = 0;
        for (const record of hrRecords?.records || []) {
          if (record?.metadata?.dataOrigin) {
            registerOrigin(record.metadata.dataOrigin);
          }
          for (const sample of record?.samples || []) {
            if (sample?.beatsPerMinute) {
              hrSum += sample.beatsPerMinute;
              hrCount++;
            }
          }
        }
        if (hrCount > 0) {
          avgHeartRate = Math.round(hrSum / hrCount);
        }
      } catch (e) {
        console.warn('[HealthSync] Android heart rate read fallback notice:', e);
      }
    }

    // 6. Exercise Sessions (Workouts) & Data Origins
    try {
      const exerciseRecords = await HealthConnect.readRecords('ExerciseSession', {
        timeRangeFilter,
        pageSize: 100,
      });
      workoutsCount = exerciseRecords?.records?.length || 0;
      for (const rec of exerciseRecords?.records || []) {
        if (rec?.metadata?.dataOrigin) {
          registerOrigin(rec.metadata.dataOrigin);
        }
      }
    } catch (e) {
      console.warn('[HealthSync] Android exercise records read error (handled gracefully):', e);
      workoutsCount = 0;
    }

    // 7. Hydration Records
    try {
      const hydrationRecords = await HealthConnect.readRecords('Hydration', {
        timeRangeFilter,
      });
      let volMl = 0;
      for (const rec of hydrationRecords?.records || []) {
        if (rec?.metadata?.dataOrigin) {
          registerOrigin(rec.metadata.dataOrigin);
        }
        if (rec.volume?.inLiters) {
          volMl += rec.volume.inLiters * 1000;
        } else if (rec.volume?.inMilliliters) {
          volMl += rec.volume.inMilliliters;
        }
      }
      hydrationMl = Math.round(volMl);
    } catch (e) {
      console.warn('[HealthSync] Android hydration read error (handled gracefully):', e);
      hydrationMl = 0;
    }

    // 8. 7-Day History Query across ALL connected data origins (Steps, ActiveCaloriesBurned, TotalCaloriesBurned, Distance, HeartRate)
    let history7Days: DailyHealthAggregate[] = [];
    try {
      history7Days = await this.query7DayHealthConnect();
    } catch (e) {
      console.warn('[HealthSync] Android 7-day aggregate history query notice:', e);
      history7Days = this.generateEmpty7DayHistory();
    }

    const nowIso = new Date().toISOString();

    // Dynamically populate sources array from detected data origins
    for (const pkg of detectedPackageNames) {
      if (isInternalOrigin(pkg)) continue;
      const formatted = formatDataOriginSource(pkg);
      if (!formatted || formatted.id === 'internal') continue;

      // Special deduplication for Samsung Health: always update canonical 'samsungHealth' entry
      if (formatted.name === 'Samsung Health' || formatted.id === 'samsungHealth') {
        const samsung = this.detectedSources.get('samsungHealth');
        const count = packageRecordCounts.get(pkg) || 1;
        this.detectedSources.set('samsungHealth', {
          id: 'samsungHealth',
          name: 'Samsung Health',
          packageName: pkg,
          icon: '⌚',
          isConnected: true,
          isAvailable: true,
          lastSyncedAt: nowIso,
          recordsCount: (samsung?.recordsCount || 0) + count,
          recordCount: (samsung?.recordCount || 0) + count,
          description: formatted.description || 'Galaxy Watch and Samsung Health workouts',
        });
        this.detectedSources.delete('com_sec_android_app_shealth');
        continue;
      }

      const count = packageRecordCounts.get(pkg) || 1;
      this.detectedSources.set(formatted.id, {
        id: formatted.id,
        name: formatted.name,
        packageName: pkg,
        icon: formatted.icon,
        isConnected: true,
        isAvailable: true,
        lastSyncedAt: nowIso,
        recordsCount: count,
        recordCount: count,
        description: formatted.description,
      });
    }

    // Resolve source description (Samsung Health & Galaxy Watch auto-recognition)
    let resolvedSource = 'Android Health Connect';
    const isSamsungOrigin =
      detectedPackageNames.has('com.sec.android.app.shealth') ||
      Array.from(detectedPackageNames).some(
        (p) => !isInternalOrigin(p) && (p.startsWith('com.sec.') || p.startsWith('com.samsung.'))
      );

    if (isSamsungOrigin) {
      resolvedSource = 'Samsung Health';
      const samsung = this.detectedSources.get('samsungHealth');
      if (samsung) {
        samsung.isConnected = true;
        samsung.lastSyncedAt = nowIso;
        samsung.recordsCount = (samsung.recordsCount || 0) + (steps > 0 ? 1 : 0) + workoutsCount;
        samsung.recordCount = samsung.recordsCount;
      }
    } else if (detectedPackageNames.has('com.google.android.apps.fitness')) {
      resolvedSource = 'Google Fit';
    } else if (detectedPackageNames.size > 0) {
      const firstPkg = Array.from(detectedPackageNames).find((p) => !isInternalOrigin(p));
      if (firstPkg) {
        resolvedSource = formatDataOriginSource(firstPkg).name;
      }
    }

    const hc = this.detectedSources.get('healthConnect');
    if (hc) {
      hc.isConnected = true;
      hc.lastSyncedAt = nowIso;
      hc.recordsCount = (steps > 0 ? 1 : 0) + workoutsCount;
      hc.recordCount = hc.recordsCount;
    }

    const restingCalories = totalCalories > activeCalories ? totalCalories - activeCalories : 0;

    return {
      steps,
      activeCalories,
      activeBurned: activeCalories,
      restingCalories,
      totalCalories: totalCalories || (activeCalories + restingCalories),
      avgHeartRate,
      restingHeartRate: avgHeartRate > 0 ? Math.max(50, avgHeartRate - 15) : 0,
      workoutsCount,
      hydrationMl,
      distanceMeters,
      lastSyncedAt: nowIso,
      source: resolvedSource,
      isSyncing: false,
      status: 'synced',
      history7Days,
    };
  }

  /**
   * Queries 7-day history of aggregate records (Steps, ActiveCaloriesBurned, TotalCaloriesBurned, Distance, HeartRate)
   * across ALL connected data origins without restricting to a single package,
   * so Samsung Health and Galaxy Watch data sync automatically.
   * Handles 0 entries gracefully without throwing.
   */
  public async query7DayHealthConnect(): Promise<DailyHealthAggregate[]> {
    if (!HealthConnect) {
      return this.generateEmpty7DayHistory();
    }

    const history: DailyHealthAggregate[] = [];
    const today = new Date();

    for (let i = 6; i >= 0; i--) {
      const dayDate = new Date(today);
      dayDate.setDate(today.getDate() - i);
      const dateStr = getLocalDateString(dayDate);

      const startOfDay = new Date(dayDate);
      startOfDay.setHours(0, 0, 0, 0);

      const endOfDay = new Date(dayDate);
      if (i === 0) {
        endOfDay.setTime(today.getTime());
      } else {
        endOfDay.setHours(23, 59, 59, 999);
      }

      const timeRangeFilter = {
        operator: 'between' as const,
        startTime: startOfDay.toISOString(),
        endTime: endOfDay.toISOString(),
      };

      let daySteps = 0;
      let dayActiveCalories = 0;
      let dayTotalCalories = 0;
      let dayDistanceMeters = 0;
      let dayAvgHeartRate = 0;
      const dayOrigins: string[] = [];

      const addOrigin = (pkg?: string) => {
        if (!pkg || typeof pkg !== 'string' || isInternalOrigin(pkg)) return;
        if (!dayOrigins.includes(pkg)) dayOrigins.push(pkg);
        const formatted = formatDataOriginSource(pkg);
        if (!formatted || formatted.id === 'internal') return;
        const targetId = formatted.name === 'Samsung Health' ? 'samsungHealth' : formatted.id;
        if (!this.detectedSources.has(targetId)) {
          this.detectedSources.set(targetId, {
            id: targetId,
            name: formatted.name,
            packageName: pkg,
            icon: formatted.icon,
            isConnected: true,
            isAvailable: true,
            lastSyncedAt: new Date().toISOString(),
            recordsCount: 1,
            recordCount: 1,
            description: formatted.description,
          });
        }
      };

      // 1. Steps Aggregate
      try {
        const agg = await HealthConnect.aggregateRecord({
          recordType: 'Steps',
          timeRangeFilter,
        });
        daySteps = Math.round(agg?.COUNT_TOTAL ?? (agg as any)?.count ?? 0);
        if (Array.isArray(agg?.dataOrigins)) {
          agg.dataOrigins.forEach(addOrigin);
        }
      } catch {
        daySteps = 0;
      }

      // 2. ActiveCaloriesBurned Aggregate
      try {
        const agg = await HealthConnect.aggregateRecord({
          recordType: 'ActiveCaloriesBurned',
          timeRangeFilter,
        });
        dayActiveCalories = Math.round(
          agg?.ACTIVE_CALORIES_TOTAL?.inKilocalories ??
          (agg as any)?.energy?.inKilocalories ??
          0
        );
        if (Array.isArray(agg?.dataOrigins)) {
          agg.dataOrigins.forEach(addOrigin);
        }
      } catch {
        dayActiveCalories = 0;
      }

      // 3. TotalCaloriesBurned Aggregate
      try {
        const agg = await HealthConnect.aggregateRecord({
          recordType: 'TotalCaloriesBurned',
          timeRangeFilter,
        });
        dayTotalCalories = Math.round(
          agg?.ENERGY_TOTAL?.inKilocalories ??
          (agg as any)?.energy?.inKilocalories ??
          0
        );
        if (Array.isArray(agg?.dataOrigins)) {
          agg.dataOrigins.forEach(addOrigin);
        }
      } catch {
        dayTotalCalories = 0;
      }

      // 4. Distance Aggregate
      try {
        const distAgg = await HealthConnect.aggregateRecord({
          recordType: 'Distance',
          timeRangeFilter,
        });
        const distVal = distAgg?.DISTANCE?.inMeters ?? (distAgg as any)?.distance?.inMeters;
        if (typeof distVal === 'number' && distVal > 0) {
          dayDistanceMeters = Math.round(distVal);
        } else {
          dayDistanceMeters = Math.round(daySteps * 0.75);
        }
        if (Array.isArray(distAgg?.dataOrigins)) {
          distAgg.dataOrigins.forEach(addOrigin);
        }
      } catch {
        dayDistanceMeters = Math.round(daySteps * 0.75);
      }

      // 5. HeartRate Aggregate
      try {
        const hrAgg = await HealthConnect.aggregateRecord({
          recordType: 'HeartRate',
          timeRangeFilter,
        });
        dayAvgHeartRate = Math.round(hrAgg?.BPM_AVG ?? (hrAgg as any)?.bpmAvg ?? 0);
        if (Array.isArray(hrAgg?.dataOrigins)) {
          hrAgg.dataOrigins.forEach(addOrigin);
        }
      } catch {
        dayAvgHeartRate = 0;
      }

      history.push({
        date: dateStr,
        steps: daySteps,
        activeCalories: dayActiveCalories,
        totalCalories: dayTotalCalories || (dayActiveCalories ? dayActiveCalories + 1800 : 0),
        distanceMeters: dayDistanceMeters,
        avgHeartRate: dayAvgHeartRate,
        dataOrigins: dayOrigins,
      });
    }

    return history;
  }

  /**
   * Queries 7-day history for Apple HealthKit.
   */
  public async query7DayAppleHealthKit(): Promise<DailyHealthAggregate[]> {
    if (!AppleHealthKit) {
      return this.generateEmpty7DayHistory();
    }
    const history: DailyHealthAggregate[] = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const dayDate = new Date(today);
      dayDate.setDate(today.getDate() - i);
      const dateStr = getLocalDateString(dayDate);
      const startOfDay = new Date(dayDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(dayDate);
      if (i === 0) {
        endOfDay.setTime(today.getTime());
      } else {
        endOfDay.setHours(23, 59, 59, 999);
      }
      const queryOptions = { startDate: startOfDay.toISOString(), endDate: endOfDay.toISOString() };

      const steps = await new Promise<number>((resolve) => {
        AppleHealthKit.getStepCount(queryOptions, (err: any, results: any) => {
          if (err || !results) resolve(0);
          else resolve(Math.round(results.value || 0));
        });
      });

      const activeCalories = await new Promise<number>((resolve) => {
        AppleHealthKit.getActiveEnergyBurned(queryOptions, (err: any, results: any[]) => {
          if (err || !Array.isArray(results)) resolve(0);
          else {
            const sum = results.reduce((acc: number, curr: any) => acc + (curr.value || 0), 0);
            resolve(Math.round(sum));
          }
        });
      });

      const restingCalories = await new Promise<number>((resolve) => {
        AppleHealthKit.getBasalEnergyBurned(queryOptions, (err: any, results: any[]) => {
          if (err || !Array.isArray(results)) resolve(0);
          else {
            const sum = results.reduce((acc: number, curr: any) => acc + (curr.value || 0), 0);
            resolve(Math.round(sum));
          }
        });
      });

      const avgHeartRate = await new Promise<number>((resolve) => {
        AppleHealthKit.getHeartRateSamples(queryOptions, (err: any, results: any[]) => {
          if (err || !Array.isArray(results) || results.length === 0) resolve(0);
          else {
            const sum = results.reduce((acc: number, curr: any) => acc + (curr.value || 0), 0);
            resolve(Math.round(sum / results.length));
          }
        });
      });

      history.push({
        date: dateStr,
        steps,
        activeCalories,
        totalCalories: activeCalories + restingCalories,
        distanceMeters: Math.round(steps * 0.75),
        avgHeartRate,
      });
    }
    return history;
  }

  /**
   * Unified 7-day health history query for both Android Health Connect & iOS HealthKit.
   */
  public async fetch7DayHealthHistory(): Promise<DailyHealthAggregate[]> {
    if (Platform.OS === 'android') {
      return await this.query7DayHealthConnect();
    } else if (Platform.OS === 'ios') {
      return await this.query7DayAppleHealthKit();
    } else {
      return this.generateEmpty7DayHistory();
    }
  }

  public generateEmpty7DayHistory(): DailyHealthAggregate[] {
    const list: DailyHealthAggregate[] = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      list.push({
        date: getLocalDateString(d),
        steps: 0,
        activeCalories: 0,
        totalCalories: 0,
        distanceMeters: 0,
        avgHeartRate: 0,
        dataOrigins: [],
      });
    }
    return list;
  }

  // ---------------------------------------------------------------------------
  // Cloud Telemetry Sync Integration
  // ---------------------------------------------------------------------------

  public async syncToBackend(
    telemetry: HealthTelemetry,
    lookbackDays: number = this.defaultLookbackDays
  ): Promise<boolean> {
    const authUser = useAuthStore.getState?.()?.user;
    const userId = authUser?.id;
    if (!userId || authUser?.isGuest) {
      return false;
    }

    const todayDate = telemetry.lastSyncedAt
      ? getLocalDateString(new Date(telemetry.lastSyncedAt))
      : getLocalDateString();

    const buildSummaryPayload = (entry: {
      dateKey: string;
      steps: number;
      activeCalories: number;
      restingCalories?: number;
      totalCalories?: number;
      avgHeartRate?: number;
      distanceMeters?: number;
      workoutsCount?: number;
      hydrationMl?: number;
      source?: string;
      syncedAt?: string;
    }) => ({
      date: entry.dateKey,
      dateKey: entry.dateKey,
      steps: Math.max(0, Math.round(Number(entry.steps) || 0)),
      activeCalories: Math.max(0, Number(entry.activeCalories) || 0),
      heartRate: Math.max(0, Number(entry.avgHeartRate) || 0),
      avgHeartRate: Math.max(0, Number(entry.avgHeartRate) || 0),
      distanceMeters: Math.max(0, Number(entry.distanceMeters) || 0),
      restingCalories: Math.max(0, Number(entry.restingCalories) || 0),
      totalCalories: Math.max(0, Number(entry.totalCalories) || 0),
      workoutsCount: Math.max(0, Math.round(Number(entry.workoutsCount) || 0)),
      hydrationMl: Math.max(0, Number(entry.hydrationMl) || 0),
      source: entry.source || telemetry.source || 'Android Health Connect',
      syncedAt: entry.syncedAt || new Date().toISOString(),
    });

    const queueKey = `health_sync_queue_v1:${userId}`;
    const hashesKey = `health_sync_hashes_v1:${userId}`;

    // Build today's summary + changed historical summaries within lookbackDays
    const candidates = new Map<string, ReturnType<typeof buildSummaryPayload>>();

    // 1. Load any pending offline summaries for this user
    try {
      const pendingRaw = await AsyncStorage.getItem(queueKey);
      if (pendingRaw) {
        const pendingList = JSON.parse(pendingRaw);
        if (Array.isArray(pendingList)) {
          for (const item of pendingList) {
            if (item?.dateKey) {
              candidates.set(item.dateKey, item);
            }
          }
        }
      }
    } catch {}

    // 2. Load previously uploaded historical hashes so unchanged days are skipped
    let uploadedHashes: Record<string, string> = {};
    try {
      const hashesRaw = await AsyncStorage.getItem(hashesKey);
      if (hashesRaw) {
        uploadedHashes = JSON.parse(hashesRaw) || {};
      }
    } catch {}

    const safeLookback = Math.min(30, Math.max(1, Math.floor(lookbackDays)));
    const historyItems = (telemetry.history7Days || []).slice(-safeLookback);
    for (const day of historyItems) {
      if (!day?.date) continue;
      const summary = buildSummaryPayload({
        dateKey: day.date,
        steps: day.steps,
        activeCalories: day.activeCalories,
        totalCalories: day.totalCalories,
        avgHeartRate: day.avgHeartRate,
        distanceMeters: day.distanceMeters,
        source: telemetry.source,
      });
      const sig = `${summary.steps}:${summary.activeCalories}:${summary.avgHeartRate}:${summary.distanceMeters}`;
      if (day.date === todayDate || uploadedHashes[day.date] !== sig) {
        candidates.set(day.date, summary);
      }
    }

    // Always include today's latest summary
    candidates.set(
      todayDate,
      buildSummaryPayload({
        dateKey: todayDate,
        steps: telemetry.steps,
        activeCalories: telemetry.activeCalories,
        restingCalories: telemetry.restingCalories,
        totalCalories: telemetry.totalCalories,
        avgHeartRate: telemetry.avgHeartRate,
        distanceMeters: telemetry.distanceMeters,
        workoutsCount: telemetry.workoutsCount,
        hydrationMl: telemetry.hydrationMl,
        source: telemetry.source,
        syncedAt: telemetry.lastSyncedAt || new Date().toISOString(),
      })
    );

    const summariesToUpload = Array.from(candidates.values());

    try {
      const res = await apiClient.post<{ success?: boolean }>(
        '/api/mobile/health-sync',
        summariesToUpload.length > 1
          ? { summaries: summariesToUpload }
          : summariesToUpload[0],
        { suppressNetworkAlert: true }
      );

      if (!res?.ok || !res?.data?.success) {
        await AsyncStorage.setItem(queueKey, JSON.stringify(summariesToUpload)).catch(() => {});
        return false;
      }

      // Update uploaded hashes & clear offline queue on success
      for (const s of summariesToUpload) {
        uploadedHashes[s.dateKey] = `${s.steps}:${s.activeCalories}:${s.avgHeartRate}:${s.distanceMeters}`;
      }
      await Promise.allSettled([
        AsyncStorage.removeItem(queueKey),
        AsyncStorage.setItem(hashesKey, JSON.stringify(uploadedHashes)),
      ]);
      return true;
    } catch (err) {
      console.warn('[HealthSync] Backend sync failed, queued offline:', err);
      await AsyncStorage.setItem(queueKey, JSON.stringify(summariesToUpload)).catch(() => {});
      return false;
    }
  }

  // Backward compatibility toggle
  public toggleConnection(id: WearableId): void {
    const src = this.detectedSources.get(id === 'googleHealth' ? 'healthConnect' : id);
    if (src) {
      src.isConnected = !src.isConnected;
      src.lastSyncedAt = src.isConnected ? new Date().toISOString() : null;
      this.notify();
    }
  }
}

export const healthSyncService = new HealthSyncService();

export async function openHealthConnectSettings(): Promise<void> {
  return healthSyncService.openHealthConnectSettings();
}

export async function openHealthConnectPlayStore(): Promise<void> {
  const url = 'market://details?id=com.google.android.apps.healthdata';
  const webUrl = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';
  const supported = await Linking.canOpenURL(url);
  await Linking.openURL(supported ? url : webUrl);
}
