import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as ReactNative from 'react-native';
const {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Platform,
  StatusBar: RNStatusBar,
} = ReactNative;
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { spacing } from '../theme/spacing';
import { KioskPickerModal } from './KioskPickerModal';
import { useAuthStore, authActions, computeAvatarInitials } from '../store/useAuthStore';
import { useCartStore, cartActions } from '../store/cartStore';
import { useDiaryStore } from '../store/diaryStore';
import { useHealthSync } from '../hooks/useHealthSync';
import { apiClient, subscribeNutritionSync } from '../services/apiClient';
import { getLocalDateString } from '../utils/date';

export type AppMode = 'order' | 'track';

export interface DualModeHeaderProps {
  activeTab?: AppMode;
  onTabChange?: (tab: AppMode) => void;
  kioskLocation?: string;
  onSelectKiosk?: (kioskName: string) => void;
  onAvatarPress?: () => void;
  orderSubtext?: string;
  trackSubtext?: string;
}

/**
 * DualModeHeader
 * Unified top header for NutriBooth in #2F7D16 (Forest Green) and #FCFDFC (Off-white) theme:
 * 1. Top row: Live Pickup Kiosk selector bound to cartStore.kioskName on top-left, user avatar initials on top-right.
 * 2. Segmented pill switcher below: "Order Food" (Ready in 5 min) and "Track Health" ({remainingCalories} kcal left).
 * 3. Dynamically syncs remainingCalories across diaryStore.todayCalories, useAuthStore, and /api/mobile/nutrition/summary.
 */
export const DualModeHeader: React.FC<DualModeHeaderProps> = ({
  activeTab: propActiveTab,
  onTabChange,
  kioskLocation: propKioskLocation,
  onSelectKiosk: propOnSelectKiosk,
  onAvatarPress: propOnAvatarPress,
  orderSubtext = 'Ready in 5 min',
  trackSubtext: customTrackSubtext,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  const authStore = useAuthStore();
  const { user, isAuthenticated, nutritionGoal } = authStore;
  const isAuthed = Boolean(isAuthenticated && user && !user.isGuest && authStore.token);
  const initials = user?.name
    ? computeAvatarInitials(user.name)
    : (user?.avatarInitials || authStore.avatarInitials || '?');

  const { kioskName: cartKioskName } = useCartStore();
  const displayKiosk = propKioskLocation || cartKioskName || user?.homeKiosk || 'Select Kiosk';

  const { todayCalories, todayMeals } = useDiaryStore();
  const { telemetry } = useHealthSync();

  // Remote summary state for consumed calories & target from GET /api/mobile/nutrition/summary
  const [remoteConsumed, setRemoteConsumed] = useState<number | null>(null);
  const [remoteTarget, setRemoteTarget] = useState<number | null>(null);
  const [baselineLocalCalories, setBaselineLocalCalories] = useState<number>(0);

  const todayCaloriesRef = useRef<number>(todayCalories || 0);
  todayCaloriesRef.current = todayCalories || 0;
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Ensure Android status bar keeps high-contrast light icons over #2F7D16 Forest Green
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    try {
      RNStatusBar?.setBarStyle?.('light-content');
      RNStatusBar?.setBackgroundColor?.('#2F7D16');
    } catch {}
  }, [pathname]);

  const loadSummary = useCallback(async () => {
    if (!isAuthed || !authStore.token) {
      if (isMountedRef.current) {
        setRemoteConsumed(null);
        setRemoteTarget(null);
        setBaselineLocalCalories(0);
      }
      return;
    }

    const localAtStart = todayCaloriesRef.current;
    try {
      const todayDateStr = getLocalDateString();
      const res = await apiClient.get('/api/mobile/nutrition/summary', {
        params: { date: todayDateStr },
        suppressNetworkAlert: true,
      });

      if (!isMountedRef.current) return;
      const payload = res?.data && typeof res.data === 'object' ? res.data : res;
      const summary = payload?.summary || payload;

      if (summary?.consumed?.calories !== undefined) {
        setRemoteConsumed(Math.round(Number(summary.consumed.calories) || 0));
        setBaselineLocalCalories(localAtStart);
      }

      const tgt =
        summary?.targets?.calorieTarget ||
        summary?.targets?.calories ||
        summary?.targets?.dailyCalorieGoal;
      if (tgt) {
        setRemoteTarget(Math.round(Number(tgt) || 0));
      }
    } catch {
      // Fallback cleanly to local store values
    }
  }, [isAuthed, authStore.token]);

  // Initial load & refresh on auth/route changes
  useEffect(() => {
    loadSummary();
  }, [loadSummary, pathname]);

  // Refresh when local diary changes (meal added or deleted) or nutrition API mutations complete
  useEffect(() => {
    if (!isAuthed) return;
    const timer = setTimeout(() => {
      loadSummary();
    }, 180);
    return () => clearTimeout(timer);
  }, [isAuthed, todayCalories, todayMeals.length, loadSummary]);

  useEffect(() => {
    return subscribeNutritionSync(() => {
      loadSummary();
    });
  }, [loadSummary]);

  // Kiosk Location modal
  const [modalVisible, setModalVisible] = useState(false);

  const handleKioskPress = () => {
    setModalVisible(true);
  };

  const handleSelectKiosk = (name: string) => {
    propOnSelectKiosk?.(name);
    setModalVisible(false);
  };

  const handleSelectOutlet = (outlet: { outletId: string | null; kioskName: string }) => {
    cartActions.setSelectedOutlet(outlet.outletId, outlet.kioskName);
    propOnSelectKiosk?.(outlet.kioskName);
    setModalVisible(false);
  };

  const handleAvatarPress = () => {
    if (propOnAvatarPress) {
      propOnAvatarPress();
    } else {
      const mode = activeTab === 'track' ? 'track' : 'order';
      router.push(`/(${mode})/profile` as any);
    }
  };

  // Dynamic real calorie budget calculation bound to useAuthStore, diaryStore, and /api/mobile/nutrition/summary
  const authGoal =
    nutritionGoal ||
    (authStore as any)?.nutritionGoal ||
    (user as any)?.nutritionGoal ||
    (user as any)?.goals;

  const calorieTarget =
    authStore.calorieTarget ||
    authGoal?.calorieTarget ||
    authGoal?.dailyCalorieGoal ||
    authGoal?.calories ||
    remoteTarget ||
    (user as any)?.targets?.calorieTarget ||
    (user as any)?.targets?.calories ||
    (user as any)?.dailyCalorieGoal ||
    (user as any)?.calorieTarget ||
    0;

  const localDelta = (todayCalories || 0) - baselineLocalCalories;
  const consumed =
    remoteConsumed !== null
      ? Math.max(0, remoteConsumed + localDelta)
      : (todayCalories || 0);

  const burned =
    telemetry?.activeCaloriesBurned ??
    telemetry?.activeBurned ??
    telemetry?.activeCalories ??
    0;

  const remainingCalories =
    calorieTarget > 0 ? Math.max(0, calorieTarget - consumed + burned) : 0;

  const liveTrackSubtext =
    customTrackSubtext ??
    (calorieTarget > 0 ? `${remainingCalories.toLocaleString()} kcal left` : 'Daily Tracker');

  const activeTab: AppMode =
    propActiveTab ?? (pathname?.includes('track') ? 'track' : 'order');

  const [containerWidth, setContainerWidth] = useState(0);
  const slideAnim = useRef(new Animated.Value(activeTab === 'order' ? 0 : 1)).current;
  const pressScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    (Animated as any).spring(slideAnim, {
      toValue: activeTab === 'order' ? 0 : 1,
      useNativeDriver: true,
      tension: 140,
      friction: 14,
    }).start();
  }, [activeTab, slideAnim]);

  const handleTabChange = (tab: AppMode) => {
    try {
      if (Platform.OS === 'android' || Platform.OS === 'ios') {
        const vibration = (ReactNative as any).Vibration;
        if (vibration && typeof vibration.vibrate === 'function') {
          vibration.vibrate(20);
        }
      }
    } catch {}

    Animated.sequence([
      Animated.timing(pressScale, { toValue: 0.97, duration: 70, useNativeDriver: true }),
      Animated.timing(pressScale, { toValue: 1, duration: 90, useNativeDriver: true }),
    ]).start();

    (Animated as any).spring(slideAnim, {
      toValue: tab === 'order' ? 0 : 1,
      useNativeDriver: true,
      tension: 150,
      friction: 14,
    }).start();

    try {
      authActions.setLastMode(tab);
    } catch {}
    if (onTabChange) {
      onTabChange(tab);
    } else {
      if (tab === 'order') {
        router.replace('/(order)');
      } else {
        router.replace('/(track)');
      }
    }
  };

  const pillWidth = containerWidth > 0 ? (containerWidth - 8) / 2 : 0;
  const translateX = slideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [4, containerWidth > 0 ? containerWidth / 2 : 160],
  });

  return (
    <>
      <StatusBar style="light" backgroundColor="#2F7D16" />
      <View style={[styles.container, { paddingTop: insets.top + spacing.xs }]}>
        {/* Top Row: Live Pickup Kiosk selector pill on the left + circular avatar initials on the right */}
        <View style={styles.topRow}>
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.75}
            onPress={handleKioskPress}
            style={styles.kioskPill}
          >
            <Text style={styles.kioskPinIcon}>📍</Text>
            <Text style={styles.kioskPillText} numberOfLines={1}>
              Pickup at {displayKiosk}
            </Text>
            <Text style={styles.kioskDropdownArrow}> ▾</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Open profile"
            activeOpacity={0.8}
            onPress={handleAvatarPress}
            style={styles.avatarButton}
          >
            <View style={styles.avatar}>
              {initials && initials !== '?' ? (
                <Text style={styles.avatarText}>{initials}</Text>
              ) : (
                <Ionicons name="person" size={16} color="rgba(255, 255, 255, 0.9)" />
              )}
            </View>
          </TouchableOpacity>
        </View>

        {/* Animated Segmented Capsule Switcher Below: Order Food | Track Health */}
        <Animated.View
          style={[styles.segmentedRow, { transform: [{ scale: pressScale }] }]}
          onLayout={(e: any) => setContainerWidth(e?.nativeEvent?.layout?.width || 0)}
        >
          {pillWidth > 0 && (
            <Animated.View
              style={[
                styles.slidingIndicator,
                {
                  width: pillWidth,
                  transform: [{ translateX }],
                },
              ]}
            />
          )}

          {/* Order Food Pill */}
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'order' }}
            activeOpacity={0.85}
            onPress={() => handleTabChange('order')}
            style={styles.tabPill}
          >
            <View style={styles.tabTitleRow}>
              <Ionicons
                name="fast-food-outline"
                size={13}
                color={activeTab === 'order' ? '#2F7D16' : '#FFFFFF'}
                style={{ marginRight: 4 }}
              />
              <Text
                style={[
                  styles.tabTitle,
                  activeTab === 'order' ? styles.titleActive : styles.titleInactive,
                ]}
              >
                Order Food
              </Text>
            </View>
            <Text
              style={[
                styles.tabSubtext,
                activeTab === 'order' ? styles.subtextActive : styles.subtextInactive,
              ]}
            >
              {orderSubtext}
            </Text>
          </TouchableOpacity>

          {/* Track Health Pill */}
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === 'track' }}
            activeOpacity={0.85}
            onPress={() => handleTabChange('track')}
            style={styles.tabPill}
          >
            <View style={styles.tabTitleRow}>
              <Ionicons
                name="fitness-outline"
                size={13}
                color={activeTab === 'track' ? '#2F7D16' : '#FFFFFF'}
                style={{ marginRight: 4 }}
              />
              <Text
                style={[
                  styles.tabTitle,
                  activeTab === 'track' ? styles.titleActive : styles.titleInactive,
                ]}
              >
                Track Health
              </Text>
            </View>
            <Text
              style={[
                styles.tabSubtext,
                activeTab === 'track' ? styles.subtextActive : styles.subtextInactive,
              ]}
            >
              {liveTrackSubtext}
            </Text>
          </TouchableOpacity>
        </Animated.View>
      </View>

      {/* Interactive Kiosk Selection Modal */}
      <KioskPickerModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        selectedKiosk={displayKiosk}
        onSelectKiosk={handleSelectKiosk}
        onSelectOutlet={handleSelectOutlet}
      />
    </>
  );
};

export default DualModeHeader;

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#2F7D16',
  },
  topRow: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kioskPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    maxWidth: '78%',
  },
  kioskPinIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  kioskPillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  kioskDropdownArrow: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 3,
  },
  avatarButton: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.55)',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  segmentedRow: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    marginTop: spacing.xs,
    marginBottom: spacing.xs + 2,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
    borderRadius: 24,
    padding: 4,
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  slidingIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    backgroundColor: '#FCFDFC',
    borderRadius: 20,
    shadowColor: '#24630F',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 2,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
    minHeight: 46,
  },
  tabTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tabTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  titleActive: {
    color: '#2F7D16',
  },
  titleInactive: {
    color: '#FFFFFF',
  },
  tabSubtext: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  subtextActive: {
    color: '#24630F',
  },
  subtextInactive: {
    color: 'rgba(255, 255, 255, 0.72)',
  },
});
