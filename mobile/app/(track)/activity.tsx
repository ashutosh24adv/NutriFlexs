import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../src/theme/colors';
import { typography } from '../../src/theme/typography';
import { spacing } from '../../src/theme/spacing';
import { radii } from '../../src/theme/radii';
import { ActivityChart } from '../../src/components/ui/ActivityChart';
import { useHealthSync } from '../../src/hooks/useHealthSync';
import { HealthTelemetry } from '../../src/services/healthSync';

function formatRelativeSyncTime(timestamp?: string | number | Date): string {
  if (!timestamp) return 'Logged';
  const ts = new Date(timestamp).getTime();
  if (isNaN(ts)) return 'Logged';
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function TrackActivityScreen() {
  const {
    telemetry,
    history7Days,
    hasPermissions,
    syncHistory,
    isSyncing: hookIsSyncing,
    syncNow,
    requestPermissions,
    openHealthConnectSettings,
    openSettings,
  } = useHealthSync();

  const isIOS = Platform.OS === 'ios';
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const isSyncActive = hookIsSyncing || isSyncing;
  const [liveTelemetry, setLiveTelemetry] = useState<HealthTelemetry | null>(null);
  const displayTelemetry = liveTelemetry || telemetry;

  const handleSyncNow = async () => {
    setIsSyncing(true);
    try {
      const synced = await syncNow();
      const current = synced || telemetry;
      setLiveTelemetry(current);

      const steps = Number(current.steps) || 0;
      const kcal = Number(current.activeBurned ?? current.activeCalories ?? 0);
      const isFailure = current.status === 'error' || current.status === 'sdk_unavailable';
      const summaryText = isFailure
        ? current.errorMessage || 'Health sync failed. Tap Sync Now to retry.'
        : `Synced • ${steps.toLocaleString()} steps, ${kcal} kcal`;

      setToastMessage(summaryText);
    } catch (err: any) {
      console.warn('[ActivityScreen] Manual sync error:', err);
      setToastMessage(err?.message || 'Health sync failed. Tap Sync Now to retry.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleManualSync = handleSyncNow;

  const handleConnectPlatform = async () => {
    setIsConnecting(true);
    try {
      const granted = await requestPermissions();
      if (granted) {
        setToastMessage('Health permissions granted! Syncing data...');
        await handleSyncNow();
      } else {
        setToastMessage('Permissions not granted. You can enable them in Health Settings.');
      }
    } catch (err: any) {
      const errMsg = err?.message || String(err);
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
      } else {
        setToastMessage('Could not request health permissions. Check system settings.');
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleOpenSettings = async () => {
    if (!isIOS && typeof openHealthConnectSettings === 'function') {
      await openHealthConnectSettings();
    } else if (typeof openSettings === 'function') {
      await openSettings();
    }
  };

  const displayedHistory = syncHistory;

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <ActivityChart history7Days={history7Days} hasPermissions={hasPermissions} />
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <View style={styles.headerIconCircle}>
              <Ionicons name="pulse" size={20} color="#FFFFFF" />
            </View>
            <View>
              <Text style={styles.title}>Activity & Health Sync</Text>
              <Text style={styles.subtitle}>
                Sync your daily steps, workouts & calories burned
              </Text>
            </View>
          </View>
        </View>

        {/* Subtle Confirmation Banner */}
        {toastMessage && (
          <View style={styles.toastBanner}>
            <View style={styles.toastBannerLeft}>
              <Ionicons name="checkmark-circle" size={16} color="#059669" style={{ marginRight: 8 }} />
              <Text accessibilityLiveRegion="polite" style={styles.toastText}>{toastMessage}</Text>
            </View>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={() => setToastMessage(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.toastDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 1. Today's Activity */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.titleWithIcon}>
              <Ionicons name="fitness-outline" size={18} color="#2F7D16" style={{ marginRight: 6 }} />
              <Text style={styles.sectionTitle}>Today's Activity</Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: isSyncActive }}
              accessibilityLabel="Sync activity"
              activeOpacity={0.8}
              onPress={handleManualSync}
              disabled={isSyncActive}
              style={styles.syncBtn}
            >
              {isSyncActive ? (
                <ActivityIndicator size="small" color="#2F7D16" />
              ) : (
                <>
                  <Ionicons name="refresh" size={13} color="#2F7D16" style={{ marginRight: 4 }} />
                  <Text style={styles.syncBtnText}>Sync Now</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.telemetryGrid}>
            {/* Steps Tile */}
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => {
                if (!hasPermissions) handleConnectPlatform();
              }}
              style={styles.sensorTile}
            >
              <View style={styles.sensorTileTop}>
                <View style={[styles.sensorIconCircle, { backgroundColor: '#EAF4E3' }]}>
                  <Ionicons name="footsteps-outline" size={18} color="#2F7D16" />
                </View>
                <Text style={styles.sensorLabel}>Steps Today</Text>
              </View>
              <Text style={styles.sensorValue}>
                {!hasPermissions
                  ? '—'
                  : displayTelemetry.steps > 0
                  ? displayTelemetry.steps.toLocaleString()
                  : '0'}
              </Text>
              <Text style={styles.sensorSub}>
                {hasPermissions ? 'Daily steps' : 'Tap to Connect'}
              </Text>
            </TouchableOpacity>

            {/* Active Calories Burned Tile */}
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => {
                if (!hasPermissions) handleConnectPlatform();
              }}
              style={styles.sensorTile}
            >
              <View style={styles.sensorTileTop}>
                <View style={[styles.sensorIconCircle, { backgroundColor: '#FFF7ED' }]}>
                  <Ionicons name="flame-outline" size={18} color="#EA580C" />
                </View>
                <Text style={styles.sensorLabel}>Calories Burned</Text>
              </View>
              <Text style={styles.sensorValue}>
                {displayTelemetry.activeBurned > 0 ? `${displayTelemetry.activeBurned} kcal` : '0 kcal'}
              </Text>
              <Text style={styles.sensorSub}>
                {hasPermissions ? 'Calories burned' : 'Tap to Connect'}
              </Text>
            </TouchableOpacity>

            {/* Heart Rate Tile (Avg & Resting) */}
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => {
                if (!hasPermissions) handleConnectPlatform();
              }}
              style={styles.sensorTile}
            >
              <View style={styles.sensorTileTop}>
                <View style={[styles.sensorIconCircle, { backgroundColor: '#FEE2E2' }]}>
                  <Ionicons name="heart-outline" size={18} color="#DC2626" />
                </View>
                <Text style={styles.sensorLabel}>Heart Rate</Text>
              </View>
              <Text style={styles.sensorValue}>
                {displayTelemetry.avgHeartRate > 0 ? `${displayTelemetry.avgHeartRate} bpm` : '--'}
              </Text>
              <Text style={styles.sensorSub}>
                {displayTelemetry.restingHeartRate > 0
                  ? `Resting: ${displayTelemetry.restingHeartRate} bpm`
                  : hasPermissions
                  ? 'Heart rate'
                  : 'Tap to Connect'}
              </Text>
            </TouchableOpacity>

            {/* Distance Tile */}
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={() => {
                if (!hasPermissions) handleConnectPlatform();
              }}
              style={styles.sensorTile}
            >
              <View style={styles.sensorTileTop}>
                <View style={[styles.sensorIconCircle, { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons name="navigate-outline" size={18} color="#2563EB" />
                </View>
                <Text style={styles.sensorLabel}>Distance</Text>
              </View>
              <Text style={styles.sensorValue}>
                {displayTelemetry.distanceMeters > 0
                  ? `${(displayTelemetry.distanceMeters / 1000).toFixed(2)} km`
                  : '0.00 km'}
              </Text>
              <Text style={styles.sensorSub}>
                {hasPermissions ? 'Walking & running distance' : 'Tap to Connect'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 2. Platform Connection Cards */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.titleWithIcon}>
              <Ionicons name="link-outline" size={18} color="#2F7D16" style={{ marginRight: 6 }} />
              <Text style={styles.sectionTitle}>Platform Connections</Text>
            </View>
          </View>

          {/* Primary Platform Card (Android Health Connect or Apple HealthKit) */}
          <View style={styles.platformCard}>
            <View style={styles.platformTopRow}>
              <View style={[styles.platformIconCircle, { backgroundColor: isIOS ? '#FEE2E2' : '#EAF4E3' }]}>
                <Ionicons
                  name={isIOS ? 'fitness' : 'heart-circle'}
                  size={24}
                  color={isIOS ? '#DC2626' : '#2F7D16'}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={[styles.platformTitleRow, { flexWrap: 'wrap' }]}>
                  <Text style={[styles.platformName, { flex: 1 }]}>
                    {isIOS ? 'Apple HealthKit' : 'Google Health Connect'}
                  </Text>
                  <View
                    style={[
                      styles.statusPill,
                      { alignSelf: 'flex-start', marginTop: 2 },
                      hasPermissions ? styles.pillConnected : styles.pillDisconnected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillLabel,
                        hasPermissions ? styles.pillTextConnected : styles.pillTextDisconnected,
                      ]}
                    >
                      {hasPermissions ? 'Connected' : 'Action Needed'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.platformDesc}>
                  {isIOS
                    ? 'Syncs Apple Watch workouts, active energy, heart rate & steps'
                    : 'Connects Samsung Health, Google Fit & watches'}
                </Text>
              </View>
            </View>

            <View style={styles.platformDivider} />

            <View style={styles.platformActionRow}>
              {!hasPermissions ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isConnecting }}
                  activeOpacity={0.85}
                  onPress={handleConnectPlatform}
                  disabled={isConnecting}
                  style={styles.connectNowBtn}
                >
                  {isConnecting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="shield-checkmark" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.connectNowBtnText}>Connect Now</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : (
                <View style={styles.connectedBadgeRow}>
                  <Ionicons name="checkmark-circle" size={16} color="#059669" style={{ marginRight: 6 }} />
                  <Text style={styles.connectedBadgeText}>Permissions Active</Text>
                </View>
              )}

              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={handleOpenSettings}
                style={styles.openSettingsBtn}
              >
                <Ionicons name="settings-outline" size={14} color="#2F7D16" style={{ marginRight: 4 }} />
                <Text style={styles.openSettingsBtnText}>Open Settings</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Samsung Health Direct Card (Android only) */}
          {!isIOS && (
            <View style={styles.platformCard}>
              <View style={styles.platformTopRow}>
                <View style={[styles.platformIconCircle, { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons name="watch-outline" size={24} color="#2563EB" />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={styles.platformTitleRow}>
                    <Text style={styles.platformName}>Samsung Health</Text>
                    <Switch
                      accessibilityRole="switch"
                      accessibilityState={{ checked: hasPermissions }}
                      accessibilityLabel="Health sync"
                      value={hasPermissions}
                      onValueChange={() => {
                        if (!hasPermissions) {
                          handleConnectPlatform();
                        } else {
                          handleOpenSettings();
                        }
                      }}
                      trackColor={{ false: '#E5E7E2', true: '#C6DED4' }}
                      thumbColor={hasPermissions ? '#2F7D16' : '#606D7B'}
                    />
                  </View>
                  <Text style={styles.platformDesc}>
                    Syncs steps &amp; workouts via Health Connect
                  </Text>
                </View>
              </View>

              <View style={styles.platformActionRow}>
                <View style={[styles.leftTextContainer, { flex: 1, paddingRight: 8, minWidth: 140 }]}>
                  <Text style={styles.packageHint} numberOfLines={1} ellipsizeMode="tail">
                    Samsung Health
                  </Text>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={handleOpenSettings}
                  style={[styles.textActionLink, { flexShrink: 0 }]}
                >
                  <Text style={styles.textActionLinkText}>Manage Permissions →</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>



        {/* 4. Workout Sessions List */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.titleWithIcon}>
              <Ionicons name="barbell-outline" size={18} color="#2F7D16" style={{ marginRight: 6 }} />
              <Text style={styles.sectionTitle}>Workout Sessions</Text>
            </View>
            <View style={styles.workoutCountPill}>
              <Text style={styles.workoutCountText}>
                {displayTelemetry.workoutsCount} session{displayTelemetry.workoutsCount === 1 ? '' : 's'}
              </Text>
            </View>
          </View>

          {displayTelemetry.workoutsCount > 0 ? (
            <View style={styles.workoutSessionItem}>
              <View style={styles.workoutIconBox}>
                <Ionicons name="fitness" size={20} color="#2F7D16" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.workoutSessionTitle}>
                  {(displayTelemetry as any).latestWorkoutName ||
                    (displayTelemetry.workoutsCount === 1
                      ? 'Wearable Workout Session'
                      : `${displayTelemetry.workoutsCount} Wearable Workout Sessions`)}
                </Text>
                <Text style={styles.workoutSessionSub}>
                  {displayTelemetry.activeBurned > 0
                    ? `${displayTelemetry.activeBurned} kcal active burn`
                    : 'Tracked via wearable'}
                </Text>
              </View>
              <View style={styles.verifiedWorkoutBadge}>
                <Ionicons name="checkmark-circle" size={12} color="#059669" style={{ marginRight: 3 }} />
                <Text style={styles.verifiedWorkoutText}>Synced</Text>
              </View>
            </View>
          ) : (
            <View style={styles.emptyWorkoutsCard}>
              <Ionicons name="barbell-outline" size={22} color="#606D7B" style={{ marginBottom: 6 }} />
              <Text style={styles.emptyWorkoutsText}>
                No workout sessions logged today yet.
              </Text>
              <Text style={styles.emptyWorkoutsSub}>
                Strength, cardio, and HIIT sessions recorded in Samsung Health or Apple Fitness sync automatically.
              </Text>
            </View>
          )}
        </View>

        {/* 5. Sync History */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.titleWithIcon}>
              <Ionicons name="time-outline" size={18} color="#2F7D16" style={{ marginRight: 6 }} />
              <Text style={styles.sectionTitle}>Sync History</Text>
            </View>
          </View>

          {displayedHistory.length > 0 ? (
            displayedHistory.map((item) => {
              const isConfirmed = item.status === 'confirmed' || (item as any).status === 'Confirmed';
              const isFailed = item.status === 'failed' || (item as any).status === 'Failed';
              const relTime = formatRelativeSyncTime(item.timestamp);
              const cleanSummary =
                item.telemetrySummary && !item.telemetrySummary.startsWith('Synced just now')
                  ? item.telemetrySummary
                  : `${item.steps?.toLocaleString() || 0} steps • ${item.activeCalories || 0} kcal burned`;

              return (
                <View key={item.id} style={styles.historyRow}>
                  <View style={styles.historyStatusIndicator}>
                    <View
                      style={[
                        styles.historyDot,
                        isConfirmed ? styles.dotGreen : isFailed ? styles.dotError : styles.dotAmber,
                      ]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.historyTopLine}>
                      <Text style={styles.historyTimestamp}>
                        {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                      <View style={[styles.syncStatusPill, isFailed && styles.syncStatusPillFailed]}>
                        <Text style={[styles.syncStatusPillText, isFailed && styles.syncStatusPillTextFailed]}>
                          {isFailed ? 'Failed' : isConfirmed ? `Synced • ${relTime}` : relTime}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.historySummary}>{cleanSummary}</Text>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={styles.emptyHistoryCard}>
              <Ionicons name="cloud-upload-outline" size={20} color="#606D7B" style={{ marginBottom: 6 }} />
              <Text style={styles.emptyHistoryText}>
                No sync events yet. Tap 'Sync Now' to sync your activity data.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  scrollContent: {
    paddingBottom: 80,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#2F7D16',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  title: {
    fontSize: typography.sizes.lg,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  subtitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 2,
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radii.md,
  },
  toastBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  toastText: {
    flex: 1,
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.medium,
    color: '#2F7D16',
  },
  toastDismiss: {
    fontSize: typography.sizes.sm,
    color: '#2F7D16',
    paddingLeft: spacing.sm,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  titleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  syncBtnText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  telemetryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  sensorTile: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: '#FCFDFC',
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#EFEFEA',
  },
  sensorTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  sensorIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  sensorLabel: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
  },
  sensorValue: {
    fontSize: typography.sizes.lg,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginVertical: 2,
  },
  sensorSub: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
  },
  platformCard: {
    backgroundColor: '#F9FAFB',
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    overflow: 'hidden',
  },
  platformTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  platformIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  platformTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  platformName: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  platformDesc: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  pillConnected: {
    backgroundColor: '#EAF4E3',
  },
  pillDisconnected: {
    backgroundColor: '#FEF3C7',
  },
  statusPillLabel: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.bold,
  },
  pillTextConnected: {
    color: '#059669',
  },
  pillTextDisconnected: {
    color: '#D97706',
  },
  platformDivider: {
    height: 1,
    backgroundColor: '#E5E7E2',
    marginVertical: spacing.sm,
  },
  platformActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  connectNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2F7D16',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.pill,
    flexShrink: 0,
  },
  connectNowBtnText: {
    color: '#FFFFFF',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
  },
  connectedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  connectedBadgeText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#059669',
  },
  openSettingsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C6DED4',
    backgroundColor: '#FFFFFF',
    flexShrink: 0,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  openSettingsBtnText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.medium,
    color: '#2F7D16',
  },
  leftTextContainer: {
    flex: 1,
    paddingRight: 8, // flex-1 pr-2
  },
  samsungLeftContainer: {
    flex: 1,
    paddingRight: 8, // flex-1 pr-2
  },
  packageHint: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.mono,
    color: '#606D7B',
  },
  textActionLink: {
    paddingVertical: 4,
  },
  textActionLinkText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  sourceItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  sourceIconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sourceName: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  sourcePackage: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.mono,
    color: '#6B7280',
  },
  sourceCountBadge: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  sourceCountText: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.medium,
    color: '#2F7D16',
  },
  emptySourceCard: {
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: radii.md,
  },
  emptySourceText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    textAlign: 'center',
  },
  workoutCountPill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  workoutCountText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  workoutSessionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    padding: spacing.sm,
    borderRadius: radii.md,
  },
  workoutIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EAF4E3',
    justifyContent: 'center',
    alignItems: 'center',
  },
  workoutSessionTitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  workoutSessionSub: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
  },
  verifiedWorkoutBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  verifiedWorkoutText: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.bold,
    color: '#059669',
  },
  emptyWorkoutsCard: {
    padding: spacing.md,
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: radii.md,
  },
  emptyWorkoutsText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#374151',
  },
  emptyWorkoutsSub: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 2,
  },
  historyRow: {
    flexDirection: 'row',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  historyStatusIndicator: {
    width: 16,
    alignItems: 'center',
    paddingTop: 4,
    marginRight: 8,
  },
  historyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotGreen: {
    backgroundColor: '#22C55E',
  },
  dotAmber: {
    backgroundColor: '#F59E0B',
  },
  dotError: {
    backgroundColor: colors.status.error,
  },
  historyTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyTimestamp: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  syncStatusPill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  syncStatusPillFailed: {
    backgroundColor: colors.status.errorBg,
  },
  syncStatusPillText: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  syncStatusPillTextFailed: {
    color: colors.status.error,
  },
  historySummary: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#4B5563',
    marginTop: 2,
  },
  historyRowId: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.mono,
    color: '#606D7B',
    marginTop: 1,
  },
  emptyHistoryCard: {
    padding: spacing.md,
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: radii.md,
  },
  emptyHistoryText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    textAlign: 'center',
  },
});

