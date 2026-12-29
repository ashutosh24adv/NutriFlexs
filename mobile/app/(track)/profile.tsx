import { calculateBaselineGoals as computePersonalizedNutrition } from '@nutriflexs/shared/nutrition-baseline';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Switch,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../../src/theme/colors';
import { typography } from '../../src/theme/typography';
import { spacing } from '../../src/theme/spacing';
import { radii } from '../../src/theme/radii';
import { useAuthStore, computeAvatarInitials } from '../../src/store/useAuthStore';
import { useCartStore, cartActions } from '../../src/store/cartStore';
import { diaryActions } from '../../src/store/diaryStore';
import { useHealthSync } from '../../src/hooks/useHealthSync';
import { apiRequestWithFallback } from '../../src/services/trackApi';
import { AppButton, AppCard, CardSkeleton, StateView } from '../../src/components/ui';
import { executeRazorpayWalletRecharge } from '../../src/services/walletService';
import {
  getNotificationPreferences,
  setNotificationPreferences,
} from '../../src/services/notifications';
import {
  ShieldCheck,
  MapPin,
  LogOut,
  ChevronRight,
  PlusCircle,
  SlidersHorizontal,
  Check,
  Edit3,
  Mail,
  Phone,
  Sparkles,
  LogIn,
  Lock,
  Wallet,
  Bell,
  Award,
} from 'lucide-react-native';

const SEX_OPTIONS = ['Male', 'Female', 'Prefer not to say'] as const;
const WORKOUT_OPTIONS = ['0-3 days/wk', '4-6 days/wk', '7+ days/wk'] as const;
const GOAL_OPTIONS = [
  'Lose weight',
  'Maintain weight',
  'Build muscle',
  'Improve fitness',
  'Healthy habits',
] as const;
const DIET_OPTIONS = [
  'Vegetarian',
  'Eggetarian',
  'Non-vegetarian',
  'Vegan',
  'No specific',
] as const;
const DIETITIAN_OPTIONS = ['Yes', 'No', 'Currently consulting'] as const;

export default function TrackProfileScreen() {
  const router = useRouter();
  const {
    user,
    passBalance,
    updateProfile,
    signOut,
    fetchMe,
    isLoading,
    isAuthenticated,
    error: authError,
    nutritionGoal,
    updateGoals,
  } = useAuthStore();
  const { targets, updateTargets } = useHealthSync();
  const { outletId: cartOutletId, kioskName: cartKioskName } = useCartStore();
  const isGuest = !isAuthenticated || !user || Boolean(user.isGuest);
  const hasActiveSubscription = Boolean(
    (user as any)?.hasActiveSubscription ||
      (user as any)?.entitlements?.hasActiveSubscription ||
      (user as any)?.subscription?.status === 'ACTIVE' ||
      (user as any)?.activeSubscription
  );
  const membershipBadgeLabel = hasActiveSubscription
    ? String((user as any)?.subscription?.planType || user?.membershipTier || 'PRO')
    : 'MEMBER';
  const resolvedHomeKiosk =
    (cartOutletId && cartKioskName) ||
    (user?.homeKiosk && !String(user.homeKiosk).includes('Cult.fit HSR Layout')
      ? user.homeKiosk
      : null) ||
    user?.homeKiosk ||
    'Not selected';
  const [isProcessingTopUp, setIsProcessingTopUp] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isSavingGoals, setIsSavingGoals] = useState(false);

  const effectiveGoal = nutritionGoal || (user as any)?.nutritionGoal || (user as any)?.goals;

  const effectiveCalories =
    effectiveGoal?.calorieTarget ??
    effectiveGoal?.dailyCalorieGoal ??
    user?.targets?.calories ??
    targets.calories ??
    0;
  const effectiveProtein =
    effectiveGoal?.proteinTarget ??
    effectiveGoal?.proteinGoal ??
    user?.targets?.proteinGrams ??
    targets.proteinGrams ??
    0;
  const effectiveCarbs =
    effectiveGoal?.carbsTarget ??
    effectiveGoal?.carbohydrateGoal ??
    user?.targets?.carbsGrams ??
    targets.carbsGrams ??
    0;
  const effectiveFat =
    effectiveGoal?.fatsTarget ??
    effectiveGoal?.fatGoal ??
    user?.targets?.fatGrams ??
    targets.fatGrams ??
    0;
  const effectiveWater =
    effectiveGoal?.waterGoalMl ??
    user?.targets?.waterMl ??
    targets.waterMl ??
    0;

  const [isEditingGoals, setIsEditingGoals] = useState(false);
  const [editCalories, setEditCalories] = useState(String(effectiveCalories));
  const [editProtein, setEditProtein] = useState(String(effectiveProtein));
  const [editCarbs, setEditCarbs] = useState(String(effectiveCarbs));
  const [editFat, setEditFat] = useState(String(effectiveFat));
  const [editWater, setEditWater] = useState(String(effectiveWater));
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  // Baseline & Diet Preferences State
  const realWeight = (user as any)?.weightKg ?? effectiveGoal?.weightKg ?? null;
  const realHeight = (user as any)?.heightCm ?? effectiveGoal?.heightCm ?? null;
  const realDiet = (user as any)?.dietPreference || effectiveGoal?.dietPreference || 'Vegetarian';
  const realRollover =
    typeof effectiveGoal?.calorieRollover === 'boolean'
      ? effectiveGoal.calorieRollover
      : typeof (user as any)?.calorieRollover === 'boolean'
      ? (user as any).calorieRollover
      : typeof (user as any)?.calorieRolloverEnabled === 'boolean'
      ? (user as any).calorieRolloverEnabled
      : false;

  const [isEditingBaseline, setIsEditingBaseline] = useState(false);
  const [editWeight, setEditWeight] = useState(realWeight ? String(realWeight) : '');
  const [editHeight, setEditHeight] = useState(realHeight ? String(realHeight) : '');
  const [editSex, setEditSex] = useState<string>((user as any)?.sex || (user as any)?.gender || effectiveGoal?.sex || '');
  const [editWorkoutFreq, setEditWorkoutFreq] = useState<string>((user as any)?.workoutFrequency || effectiveGoal?.workoutFrequency || '');
  const [editPrimaryGoal, setEditPrimaryGoal] = useState<string>((user as any)?.primaryGoal || effectiveGoal?.primaryGoal || '');
  const [editDietPref, setEditDietPref] = useState<string>(realDiet);
  const [editCalorieRollover, setEditCalorieRollover] = useState(realRollover);
  const [editDietitianHistory, setEditDietitianHistory] = useState<string>((user as any)?.dietitianConsulted || effectiveGoal?.dietitianConsulted || 'No');
  const [isSavingBaseline, setIsSavingBaseline] = useState(false);

  // Notification Preferences State
  const [orderUpdates, setOrderUpdates] = useState<boolean>(true);
  const [mealWaterReminders, setMealWaterReminders] = useState<boolean>(true);

  useEffect(() => {
    getNotificationPreferences().then((prefs) => {
      setOrderUpdates(prefs.orderUpdates);
      setMealWaterReminders(prefs.reminders);
    }).catch(() => null);
  }, []);

  const handleToggleOrderUpdates = async (val: boolean) => {
    setOrderUpdates(val);
    const res = await setNotificationPreferences({ orderUpdates: val });
    if (val) {
      setFeedbackNotice(
        res.orderUpdatesRegistered
          ? 'Order updates enabled.'
          : 'Order updates preference saved (push alerts unavailable in this build).'
      );
    } else {
      setFeedbackNotice('Order updates disabled.');
    }
  };

  const handleToggleMealWaterReminders = async (val: boolean) => {
    setMealWaterReminders(val);
    const res = await setNotificationPreferences({ reminders: val });
    if (val) {
      setFeedbackNotice(
        res.scheduled
          ? 'Meal & water reminders scheduled.'
          : 'Preference saved. Local reminders are unavailable in this build.'
      );
    } else {
      setFeedbackNotice('Meal & water reminders disabled.');
    }
  };

  useEffect(() => {
    fetchMe();
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await fetchMe();
    } finally {
      setRefreshing(false);
    }
  }, [fetchMe]);

  useEffect(() => {
    if (user || effectiveGoal) {
      const u = (user || {}) as any;
      const g = effectiveGoal || u.nutritionGoal || u.goals;
      const w = u.weightKg ?? g?.weightKg;
      const h = u.heightCm ?? g?.heightCm;
      const s = u.sex ?? u.gender ?? g?.sex;
      const f = u.workoutFrequency ?? u.activityLevel ?? g?.workoutFrequency;
      const p = u.primaryGoal ?? u.primaryNutritionGoal ?? g?.primaryGoal;
      const d = u.dietPreference ?? g?.dietPreference;
      const r =
        typeof g?.calorieRollover === 'boolean'
          ? g.calorieRollover
          : typeof u.calorieRollover === 'boolean'
          ? u.calorieRollover
          : typeof u.calorieRolloverEnabled === 'boolean'
          ? u.calorieRolloverEnabled
          : false;
      const dh = u.dietitianConsulted ?? g?.dietitianConsulted;

      if (w !== undefined && w !== null) setEditWeight(String(w));
      if (h !== undefined && h !== null) setEditHeight(String(h));
      if (s) setEditSex(s);
      if (f) setEditWorkoutFreq(f);
      if (p) setEditPrimaryGoal(p);
      if (d) setEditDietPref(d);
      setEditCalorieRollover(r);
      if (dh) setEditDietitianHistory(dh);
    }
  }, [user, effectiveGoal, nutritionGoal]);

  useEffect(() => {
    setEditCalories(String(effectiveCalories));
    setEditProtein(String(effectiveProtein));
    setEditCarbs(String(effectiveCarbs));
    setEditFat(String(effectiveFat));
    setEditWater(String(effectiveWater));
  }, [effectiveCalories, effectiveProtein, effectiveCarbs, effectiveFat, effectiveWater]);

  const saveGoalsToBackend = async (extraPayload: Record<string, any> = {}): Promise<boolean> => {
    const payload = {
      dailyCalorieGoal: parseInt(editCalories, 10) || 0,
      proteinGoal: parseInt(editProtein, 10) || 0,
      carbohydrateGoal: parseInt(editCarbs, 10) || 0,
      fatGoal: parseInt(editFat, 10) || 0,
      waterGoal: parseInt(editWater, 10) || 0,
      weightKg: parseFloat(editWeight) || undefined,
      heightCm: parseFloat(editHeight) || undefined,
      sex: editSex,
      workoutFrequency: editWorkoutFreq,
      primaryGoal: editPrimaryGoal,
      dietPreference: editDietPref,
      calorieRollover: editCalorieRollover,
      dietitianConsulted: editDietitianHistory,
      ...extraPayload,
    };

    try {
      await apiRequestWithFallback('/api/mobile/nutrition/goals', {
        method: 'PUT',
        body: payload,
        requireToken: true,
      });
      return true;
    } catch (err: any) {
      console.warn('[Profile] Error saving goals to backend:', err);
      setFeedbackNotice(err?.message || 'Saved locally, but failed to sync targets to server.');
      return false;
    }
  };

  const handleSaveGoals = async () => {
    const newCalories = parseInt(editCalories, 10);
    const newProtein = parseInt(editProtein, 10);
    const newCarbs = parseInt(editCarbs, 10);
    const newFat = parseInt(editFat, 10);
    const newWater = parseInt(editWater, 10);

    if (!Number.isFinite(newCalories) || newCalories < 500 || newCalories > 10000) {
      Alert.alert('Invalid Target', 'Daily calorie target must be between 500 and 10,000 kcal.');
      return;
    }
    if (!Number.isFinite(newProtein) || newProtein < 10 || newProtein > 500) {
      Alert.alert('Invalid Target', 'Daily protein target must be between 10 and 500g.');
      return;
    }
    if (!Number.isFinite(newCarbs) || newCarbs < 0 || newCarbs > 1500) {
      Alert.alert('Invalid Target', 'Daily carbs target must be between 0 and 1,500g.');
      return;
    }
    if (!Number.isFinite(newFat) || newFat < 0 || newFat > 500) {
      Alert.alert('Invalid Target', 'Daily fat target must be between 0 and 500g.');
      return;
    }
    if (!Number.isFinite(newWater) || newWater < 250 || newWater > 10000) {
      Alert.alert('Invalid Target', 'Daily water goal must be between 250 and 10,000 ml.');
      return;
    }

    const prevTargetsSnapshot = {
      calories: effectiveCalories,
      proteinGrams: effectiveProtein,
      carbsGrams: effectiveCarbs,
      fatGrams: effectiveFat,
      waterMl: effectiveWater,
    };
    const prevGoalSnapshot = nutritionGoal ? { ...nutritionGoal } : null;

    setIsSavingGoals(true);

    if (!isGuest) {
      const synced = await saveGoalsToBackend({
        dailyCalorieGoal: newCalories,
        calorieTarget: newCalories,
        proteinGoal: newProtein,
        proteinTarget: newProtein,
        carbohydrateGoal: newCarbs,
        carbsTarget: newCarbs,
        fatGoal: newFat,
        fatsTarget: newFat,
        waterGoal: newWater,
        waterGoalMl: newWater,
      });

      if (!synced) {
        // Roll back input drafts to persisted values and keep editor open so partial save never corrupts state
        setEditCalories(String(prevTargetsSnapshot.calories));
        setEditProtein(String(prevTargetsSnapshot.proteinGrams));
        setEditCarbs(String(prevTargetsSnapshot.carbsGrams));
        setEditFat(String(prevTargetsSnapshot.fatGrams));
        setEditWater(String(prevTargetsSnapshot.waterMl));
        setIsSavingGoals(false);
        Alert.alert('Save Failed', 'Could not save targets to server. Previous targets have been restored.');
        return;
      }
    }

    updateTargets({
      calories: newCalories,
      proteinGrams: newProtein,
      carbsGrams: newCarbs,
      fatGrams: newFat,
      waterMl: newWater,
    });

    try {
      await updateGoals({
        calorieTarget: newCalories,
        dailyCalorieGoal: newCalories,
        proteinTarget: newProtein,
        proteinGoal: newProtein,
        carbsTarget: newCarbs,
        carbohydrateGoal: newCarbs,
        fatsTarget: newFat,
        fatGoal: newFat,
        waterGoalMl: newWater,
      });
    } catch (storeErr) {
      console.warn('[Profile] Store goals update warning:', storeErr);
      updateTargets(prevTargetsSnapshot);
      if (prevGoalSnapshot) {
        await updateGoals(prevGoalSnapshot).catch(() => {});
      }
      setIsSavingGoals(false);
      return;
    }

    setIsEditingGoals(false);
    setIsSavingGoals(false);
    setFeedbackNotice(
      isGuest
        ? 'Targets updated locally (sign in to sync across devices).'
        : 'Nutrition & macro targets updated successfully!'
    );
  };

  const handleSaveBaseline = async () => {
    const trimmedWeight = editWeight.trim();
    const trimmedHeight = editHeight.trim();
    const parsedWeight = trimmedWeight ? parseFloat(trimmedWeight) : undefined;
    const parsedHeight = trimmedHeight ? parseFloat(trimmedHeight) : undefined;

    if (trimmedWeight && (!Number.isFinite(parsedWeight) || parsedWeight! < 25 || parsedWeight! > 300)) {
      Alert.alert('Invalid Weight', 'Please enter a valid weight between 25 and 300 kg.');
      return;
    }
    if (trimmedHeight && (!Number.isFinite(parsedHeight) || parsedHeight! < 90 || parsedHeight! > 250)) {
      Alert.alert('Invalid Height', 'Please enter a valid height between 90 and 250 cm.');
      return;
    }

    setIsSavingBaseline(true);

    // Automatically recalculate required calories, protein and all macros from new details!
    const calculated = computePersonalizedNutrition({
      weightKg: parsedWeight,
      heightCm: parsedHeight,
      sex: editSex,
      workoutFrequency: editWorkoutFreq,
      primaryGoal: editPrimaryGoal,
      dateOfBirth: user?.dateOfBirth,
    });

    const updates = {
      weightKg: parsedWeight,
      heightCm: parsedHeight,
      sex: editSex || undefined,
      workoutFrequency: editWorkoutFreq || undefined,
      primaryGoal: editPrimaryGoal || undefined,
      dietPreference: editDietPref,
      calorieRollover: editCalorieRollover,
      dietitianConsulted: editDietitianHistory,
      dailyCalorieGoal: calculated.dailyCalorieGoal,
      calorieTarget: calculated.dailyCalorieGoal,
      proteinGoal: calculated.proteinGoal,
      proteinTarget: calculated.proteinGoal,
      carbohydrateGoal: calculated.carbohydrateGoal,
      carbsTarget: calculated.carbohydrateGoal,
      fatGoal: calculated.fatGoal,
      fatsTarget: calculated.fatGoal,
      waterGoal: calculated.waterGoalMl,
      waterGoalMl: calculated.waterGoalMl,
    };

    if (!isGuest) {
      const synced = await saveGoalsToBackend({
        ...updates,
        recalculateGoals: true,
      });
      if (!synced) {
        setIsSavingBaseline(false);
        Alert.alert('Save Failed', 'Could not sync baseline stats to server. No changes were saved.');
        return;
      }
    }

    setEditCalories(String(calculated.dailyCalorieGoal));
    setEditProtein(String(calculated.proteinGoal));
    setEditCarbs(String(calculated.carbohydrateGoal));
    setEditFat(String(calculated.fatGoal));
    setEditWater(String(calculated.waterGoalMl));

    updateTargets({
      calories: calculated.dailyCalorieGoal,
      proteinGrams: calculated.proteinGoal,
      carbsGrams: calculated.carbohydrateGoal,
      fatGrams: calculated.fatGoal,
      waterMl: calculated.waterGoalMl,
    });

    try {
      await updateGoals(updates);
      updateProfile(updates);
    } catch (storeErr) {
      console.warn('[Profile] Store baseline update warning:', storeErr);
    }

    setIsSavingBaseline(false);
    setIsEditingBaseline(false);
    setFeedbackNotice(
      `Updated: ${calculated.dailyCalorieGoal} kcal • ${calculated.proteinGoal}g protein calculated from your stats!`
    );
  };

  const handlePresetSelect = (preset: 'hypertrophy' | 'fatloss' | 'maintenance') => {
    if (preset === 'hypertrophy') {
      setEditCalories('2400');
      setEditProtein('150');
      setEditCarbs('297');
      setEditFat('68');
      setEditWater('3500');
    } else if (preset === 'fatloss') {
      setEditCalories('1800');
      setEditProtein('135');
      setEditCarbs('180');
      setEditFat('60');
      setEditWater('3200');
    } else {
      setEditCalories('2000');
      setEditProtein('120');
      setEditCarbs('245');
      setEditFat('60');
      setEditWater('3000');
    }
  };

  const handleTopUp = async (amount: number) => {
    if (isGuest) {
      router.push('/auth/login');
      return;
    }

    setIsProcessingTopUp(true);
    try {
      const { newBalance } = await executeRazorpayWalletRecharge(amount, user);
      setFeedbackNotice(`Added ₹${amount.toLocaleString('en-IN')} to NutriBooth Wallet. New balance: ₹${newBalance.toLocaleString('en-IN')}`);
      Alert.alert(
        'Top-Up Successful',
        `₹${amount.toLocaleString('en-IN')} has been added to your NutriBooth Wallet.\nNew Balance: ₹${newBalance.toLocaleString('en-IN')}`,
        [{ text: 'Great!' }]
      );
    } catch (err: any) {
      const errorMsg = err?.message || 'Payment cancelled';
      const isCancelled =
        err?.isCancellation ||
        errorMsg.toLowerCase().includes('cancel') ||
        errorMsg.toLowerCase().includes('dismiss') ||
        errorMsg.toLowerCase().includes('closed') ||
        err?.code === 0 ||
        err?.code === 2;

      Alert.alert(
        isCancelled ? 'Payment Cancelled' : 'Payment Status',
        isCancelled
          ? 'Payment Cancelled — No amount was deducted.'
          : (errorMsg || 'Payment was not completed. No amount was deducted.')
      );
    } finally {
      setIsProcessingTopUp(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of your NutriBooth profile?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            // 1. Clear SecureStore
            try {
              const SecureStore = typeof require !== 'undefined' ? require('expo-secure-store') : null;
              if (SecureStore && typeof SecureStore.deleteItemAsync === 'function') {
                const secureKeys = ['token', 'auth_token', 'jwt_token', 'user_session_jwt', 'last_active_mode'];
                await Promise.allSettled(secureKeys.map((k: string) => SecureStore.deleteItemAsync(k)));
              }
            } catch {}

            // 2. Clear AsyncStorage session snapshot
            try {
              const asyncStorageMod = typeof require !== 'undefined' ? require('@react-native-async-storage/async-storage') : null;
              const AsyncStorage = asyncStorageMod?.default || asyncStorageMod;
              if (AsyncStorage && typeof AsyncStorage.removeItem === 'function') {
                const storageKeys = ['auth_session', 'user_profile', 'nutrition_goal', 'last_active_mode', 'cart_items'];
                await Promise.allSettled(storageKeys.map((k: string) => AsyncStorage.removeItem(k)));
              }
            } catch {}

            // 3. Clear useAuthStore
            try {
              await signOut();
            } catch {}

            // 4. Clear cartStore & diaryStore
            try {
              cartActions.clearCart();
              cartActions.setPassApplied(false);
              cartActions.removeTrainerCode();
              diaryActions.clearAll();
            } catch {}

            // 5. Clear TanStack cache
            try {
              const g = (typeof globalThis !== 'undefined' ? globalThis : global) as any;
              if (g?.queryClient && typeof g.queryClient.clear === 'function') {
                g.queryClient.clear();
              }
              if (g?.__REACT_QUERY_CLIENT__ && typeof g.__REACT_QUERY_CLIENT__.clear === 'function') {
                g.__REACT_QUERY_CLIENT__.clear();
              }
            } catch {}

            // 6. Call router.dismissAll() + router.replace('/welcome')
            try {
              if (typeof (router as any).dismissAll === 'function') {
                (router as any).dismissAll();
              }
            } catch {}
            router.replace('/welcome');
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>My Profile</Text>
          <Text style={styles.subtitle}>
            Account details, daily macro targets & wallet
          </Text>
        </View>

        {/* Feedback / Notification Banner */}
        {feedbackNotice && (
          <View style={styles.toastBanner}>
            <Text accessibilityLiveRegion="polite" style={styles.toastText}>{feedbackNotice}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={() => setFeedbackNotice(null)}>
              <Text style={styles.toastDismiss}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* 1. Athlete Identity Card OR Loading / Error / Sign In Card */}
        {isLoading && !user && isAuthenticated ? (
          <View style={styles.sectionPad}>
            <CardSkeleton height={130} />
          </View>
        ) : authError && !user && isAuthenticated ? (
          <View style={styles.sectionPad}>
            <StateView
              variant="error"
              title="Couldn't load profile"
              description={authError}
              actionLabel="Retry"
              onAction={() => fetchMe()}
            />
          </View>
        ) : isGuest ? (
          <AppCard padding="md" style={styles.guestCard}>
            <View style={styles.guestTopRow}>
              <View style={styles.guestAvatarCircle}>
                <Lock size={20} color="#FFFFFF" />
              </View>
              <View style={styles.guestInfo}>
                <Text style={styles.guestTitle}>Sign In / Create Account</Text>
                <Text style={styles.guestSubtitle}>
                  Sign in to access your profile, daily macro sync, and wallet.
                </Text>
              </View>
            </View>

            <AppButton
              label="Sign In / Create Account"
              variant="primary"
              size="sm"
              fullWidth
              leftIcon={<LogIn size={15} color="#FFFFFF" />}
              onPress={() => router.push('/auth/login')}
            />
          </AppCard>
        ) : (
          <View style={styles.athleteCard}>
            <View style={styles.athleteTopRow}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarText}>
                  {user?.avatarInitials || computeAvatarInitials(user?.name)}
                </Text>
              </View>

              <View style={styles.athleteInfo}>
                <View style={styles.nameRow}>
                  <Text style={styles.athleteName}>{user?.name || 'Member'}</Text>
                  <View style={styles.verifiedBadge}>
                    <ShieldCheck size={12} color="#059669" />
                    <Text style={styles.verifiedText}>{membershipBadgeLabel}</Text>
                  </View>
                </View>
                {user?.phone ? (
                  <View style={styles.contactRow}>
                    <Phone size={11} color="#6B7280" style={{ marginRight: 4 }} />
                    <Text style={styles.phoneText}>{user.phone}</Text>
                  </View>
                ) : null}
                {user?.email ? (
                  <View style={styles.contactRow}>
                    <Mail size={11} color="#6B7280" style={{ marginRight: 4 }} />
                    <Text style={styles.phoneText}>{user.email}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.athleteDivider} />

            <View style={styles.gymRow}>
              <MapPin size={15} color="#2F7D16" />
              <Text style={styles.gymText}>
                Home Kiosk:{' '}
                <Text style={styles.gymName}>{resolvedHomeKiosk}</Text>
              </Text>
            </View>

            <View style={styles.memberIdRow}>
              <Text style={styles.memberIdLabel}>Member ID:</Text>
              <Text style={styles.memberIdValue}>{user?.memberCode || (user?.id ? `NF-${user.id.slice(-4).toUpperCase()}` : 'NF-MEMBER')}</Text>
            </View>
          </View>
        )}

        {/* 2. NutriBooth Wallet Card */}
        <View style={styles.passCard}>
          <View style={styles.passHeader}>
            <View style={styles.passTitleRow}>
              <Wallet size={18} color="#2F7D16" />
              <Text style={styles.passTitle}>NUTRIBOOTH WALLET</Text>
            </View>
            <View style={isGuest ? styles.inactivePill : styles.activePill}>
              <Text style={isGuest ? styles.inactivePillText : styles.activePillText}>
                {isGuest ? 'INACTIVE' : 'ACTIVE'}
              </Text>
            </View>
          </View>

          <View style={styles.balanceSection}>
            <Text style={styles.balanceLabel}>Wallet Balance</Text>
            <Text style={styles.balanceAmount}>
              ₹{(isGuest ? 0 : passBalance).toLocaleString('en-IN')}
            </Text>
          </View>

          <View style={styles.topUpRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: isProcessingTopUp }}
              activeOpacity={0.8}
              onPress={() => (isGuest ? router.push('/auth/login') : handleTopUp(500))}
              disabled={isProcessingTopUp}
              style={styles.topUpPill}
            >
              {isProcessingTopUp ? (
                <ActivityIndicator size="small" color="#2F7D16" style={{ marginRight: 4 }} />
              ) : (
                <PlusCircle size={14} color="#2F7D16" style={{ marginRight: 4 }} />
              )}
              <Text style={styles.topUpText}>{isGuest ? 'Sign In to Top-Up' : '+₹500'}</Text>
            </TouchableOpacity>

            {!isGuest && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: isProcessingTopUp }}
                activeOpacity={0.8}
                onPress={() => handleTopUp(1000)}
                disabled={isProcessingTopUp}
                style={styles.topUpPill}
              >
                <PlusCircle size={14} color="#2F7D16" style={{ marginRight: 4 }} />
                <Text style={styles.topUpText}>+₹1,000</Text>
              </TouchableOpacity>
            )}

            {!isGuest && (
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => router.push('/wallet')}
                style={[styles.topUpPill, { backgroundColor: '#F3F4F6', borderColor: '#E5E7E2' }]}
              >
                <Text style={[styles.topUpText, { color: '#374151' }]}>View Wallet →</Text>
              </TouchableOpacity>
            )}
          </View>

          <Text style={styles.passDisclaimer}>
            {isGuest
              ? 'Sign in to use wallet balance & enable 1-tap checkout at NutriBooth kiosks.'
              : 'Instant 1-tap checkout enabled at all NutriBooth gym kiosks.'}
          </Text>
        </View>

        {/* 3. Daily Calorie & Macro Targets Editor */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardTitleWithIcon}>
              <SlidersHorizontal size={18} color="#2F7D16" style={{ marginRight: 6 }} />
              <Text style={styles.cardTitle}>Daily Macro Targets</Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.7}
              onPress={() => {
                if (isEditingGoals) {
                  handleSaveGoals();
                } else {
                  setIsEditingGoals(true);
                }
              }}
              style={styles.editBtn}
            >
              {isEditingGoals ? (
                <>
                  <Check size={14} color="#2F7D16" style={{ marginRight: 4 }} />
                  <Text style={styles.editBtnText}>Save</Text>
                </>
              ) : (
                <>
                  <Edit3 size={14} color="#2F7D16" style={{ marginRight: 4 }} />
                  <Text style={styles.editBtnText}>Edit</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.cardSubtitle}>
            Calibrated for metabolic burn &amp; strength recovery
          </Text>

          {isEditingGoals && (
            <View style={styles.presetRow}>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.75}
                onPress={() => handlePresetSelect('hypertrophy')}
                style={styles.presetBtn}
              >
                <Text style={styles.presetText}>Hypertrophy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.75}
                onPress={() => handlePresetSelect('fatloss')}
                style={styles.presetBtn}
              >
                <Text style={styles.presetText}>Fat Loss</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.75}
                onPress={() => handlePresetSelect('maintenance')}
                style={styles.presetBtn}
              >
                <Text style={styles.presetText}>Maintenance</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Target Fields Grid */}
          <View style={styles.goalsGrid}>
            {/* Calories */}
            <View style={styles.goalTile}>
              <Text style={styles.goalTileLabel}>Calories</Text>
              {isEditingGoals ? (
                <TextInput
                  accessibilityLabel="Daily calories"
                  style={styles.goalInput}
                  value={editCalories}
                  onChangeText={(val) => setEditCalories(val.slice(0, 5))}
                  keyboardType="numeric"
                />
              ) : (
                <Text style={styles.goalTileValue}>{effectiveCalories || '--'}</Text>
              )}
              <Text style={styles.goalTileUnit}>kcal / day</Text>
            </View>

            {/* Protein */}
            <View style={styles.goalTile}>
              <Text style={styles.goalTileLabel}>Protein</Text>
              {isEditingGoals ? (
                <TextInput
                  accessibilityLabel="Protein in grams"
                  style={styles.goalInput}
                  value={editProtein}
                  onChangeText={(val) => setEditProtein(val.slice(0, 4))}
                  keyboardType="numeric"
                />
              ) : (
                <Text style={styles.goalTileValue}>{effectiveProtein || '--'}</Text>
              )}
              <Text style={styles.goalTileUnit}>grams</Text>
            </View>

            {/* Carbs */}
            <View style={styles.goalTile}>
              <Text style={styles.goalTileLabel}>Carbs</Text>
              {isEditingGoals ? (
                <TextInput
                  accessibilityLabel="Carbohydrates in grams"
                  style={styles.goalInput}
                  value={editCarbs}
                  onChangeText={(val) => setEditCarbs(val.slice(0, 4))}
                  keyboardType="numeric"
                />
              ) : (
                <Text style={styles.goalTileValue}>{effectiveCarbs || '--'}</Text>
              )}
              <Text style={styles.goalTileUnit}>grams</Text>
            </View>

            {/* Fat */}
            <View style={styles.goalTile}>
              <Text style={styles.goalTileLabel}>Fat</Text>
              {isEditingGoals ? (
                <TextInput
                  accessibilityLabel="Fat in grams"
                  style={styles.goalInput}
                  value={editFat}
                  onChangeText={(val) => setEditFat(val.slice(0, 4))}
                  keyboardType="numeric"
                />
              ) : (
                <Text style={styles.goalTileValue}>{effectiveFat || '--'}</Text>
              )}
              <Text style={styles.goalTileUnit}>grams</Text>
            </View>

            {/* Water */}
            <View style={styles.goalTile}>
              <Text style={styles.goalTileLabel}>Water Goal</Text>
              {isEditingGoals ? (
                <TextInput
                  accessibilityLabel="Water in millilitres"
                  style={styles.goalInput}
                  value={editWater}
                  onChangeText={(val) => setEditWater(val.slice(0, 5))}
                  keyboardType="numeric"
                />
              ) : (
                <Text style={styles.goalTileValue}>{effectiveWater || '--'}</Text>
              )}
              <Text style={styles.goalTileUnit}>ml / day</Text>
            </View>
          </View>

          {isEditingGoals && (
            <AppButton
              label="Save Targets"
              variant="primary"
              size="md"
              fullWidth
              loading={isSavingGoals}
              onPress={handleSaveGoals}
              style={{ marginTop: spacing.md }}
            />
          )}
        </View>

        {/* Baseline Stats & Diet Preferences Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardTitleWithIcon}>
              <SlidersHorizontal size={18} color="#2F7D16" style={{ marginRight: 6 }} />
              <Text style={styles.cardTitle}>Baseline Stats & Preferences</Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.7}
              onPress={() => {
                if (isEditingBaseline) {
                  handleSaveBaseline();
                } else {
                  setIsEditingBaseline(true);
                }
              }}
              style={styles.editBtn}
            >
              {isEditingBaseline ? (
                <>
                  <Check size={14} color="#2F7D16" style={{ marginRight: 4 }} />
                  <Text style={styles.editBtnText}>Save</Text>
                </>
              ) : (
                <>
                  <Edit3 size={14} color="#2F7D16" style={{ marginRight: 4 }} />
                  <Text style={styles.editBtnText}>Edit</Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.cardSubtitle}>
            Update body metrics, diet type, rollover & dietitian history
          </Text>

          {/* Section: Weight & Height */}
          <View style={styles.baselineMetricsRow}>
            <View style={styles.baselineMetricTile}>
              <Text style={styles.baselineMetricLabel}>Current Weight</Text>
              {isEditingBaseline ? (
                <View style={styles.inlineInputRow}>
                  <TextInput
                    accessibilityLabel="Weight in kilograms"
                    style={styles.baselineInput}
                    value={editWeight}
                    onChangeText={setEditWeight}
                    keyboardType="numeric"
                    placeholder="Enter kg"
                  />
                  <Text style={styles.baselineUnit}>kg</Text>
                </View>
              ) : (
                <Text style={styles.baselineReadout}>
                  {editWeight ? `${editWeight} kg` : realWeight ? `${realWeight} kg` : 'Not set'}
                </Text>
              )}
            </View>

            <View style={styles.baselineMetricTile}>
              <Text style={styles.baselineMetricLabel}>Height</Text>
              {isEditingBaseline ? (
                <View style={styles.inlineInputRow}>
                  <TextInput
                    accessibilityLabel="Height in centimetres"
                    style={styles.baselineInput}
                    value={editHeight}
                    onChangeText={setEditHeight}
                    keyboardType="numeric"
                    placeholder="Enter cm"
                  />
                  <Text style={styles.baselineUnit}>cm</Text>
                </View>
              ) : (
                <Text style={styles.baselineReadout}>
                  {editHeight ? `${editHeight} cm` : realHeight ? `${realHeight} cm` : 'Not set'}
                </Text>
              )}
            </View>
          </View>

          {/* Section: Sex */}
          <View style={styles.preferenceSection}>
            <Text style={styles.prefSectionLabel}>Sex</Text>
            <View style={styles.chipsRow}>
              {SEX_OPTIONS.map((opt) => {
                const isSelected = editSex === opt;
                return (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!isEditingBaseline}
                    accessibilityState={{ selected: isSelected }}
                    key={opt}
                    activeOpacity={0.7}
                    onPress={() => isEditingBaseline && setEditSex(opt)}
                    style={[
                      styles.choiceChip,
                      isSelected && styles.choiceChipActive,
                      !isEditingBaseline && { opacity: isSelected ? 1 : 0.6 },
                    ]}
                  >
                    <Text style={[styles.choiceChipText, isSelected && styles.choiceChipTextActive]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Section: Workout Frequency */}
          <View style={styles.preferenceSection}>
            <Text style={styles.prefSectionLabel}>Workout Frequency</Text>
            <View style={styles.chipsRow}>
              {WORKOUT_OPTIONS.map((opt) => {
                const isSelected = editWorkoutFreq === opt;
                return (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!isEditingBaseline}
                    accessibilityState={{ selected: isSelected }}
                    key={opt}
                    activeOpacity={0.7}
                    onPress={() => isEditingBaseline && setEditWorkoutFreq(opt)}
                    style={[
                      styles.choiceChip,
                      isSelected && styles.choiceChipActive,
                      !isEditingBaseline && { opacity: isSelected ? 1 : 0.6 },
                    ]}
                  >
                    <Text style={[styles.choiceChipText, isSelected && styles.choiceChipTextActive]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Section: Primary Goal */}
          <View style={styles.preferenceSection}>
            <Text style={styles.prefSectionLabel}>Primary Fitness Goal</Text>
            <View style={styles.chipsRowWrap}>
              {GOAL_OPTIONS.map((opt) => {
                const isSelected = editPrimaryGoal === opt;
                return (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!isEditingBaseline}
                    accessibilityState={{ selected: isSelected }}
                    key={opt}
                    activeOpacity={0.7}
                    onPress={() => isEditingBaseline && setEditPrimaryGoal(opt)}
                    style={[
                      styles.choiceChip,
                      isSelected && styles.choiceChipActive,
                      !isEditingBaseline && { opacity: isSelected ? 1 : 0.6 },
                    ]}
                  >
                    <Text style={[styles.choiceChipText, isSelected && styles.choiceChipTextActive]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Section: Diet Preference */}
          <View style={styles.preferenceSection}>
            <Text style={styles.prefSectionLabel}>Diet Preference</Text>
            <View style={styles.chipsRowWrap}>
              {DIET_OPTIONS.map((opt) => {
                const activeDiet = isEditingBaseline ? editDietPref : (realDiet || editDietPref);
                const isSelected = activeDiet === opt;
                return (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!isEditingBaseline}
                    accessibilityState={{ selected: isSelected }}
                    key={opt}
                    activeOpacity={0.7}
                    onPress={() => isEditingBaseline && setEditDietPref(opt)}
                    style={[
                      styles.choiceChip,
                      isSelected && styles.choiceChipActive,
                      !isEditingBaseline && { opacity: isSelected ? 1 : 0.6 },
                    ]}
                  >
                    <Text style={[styles.choiceChipText, isSelected && styles.choiceChipTextActive]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Section: Calorie Rollover Switch */}
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.switchTitle}>Calorie Rollover</Text>
              <Text style={styles.switchSubtitle}>
                Carry up to 200 unused calories over to the next day's budget
              </Text>
            </View>
            <Switch
              accessibilityRole="switch"
              accessibilityState={{ checked: isEditingBaseline ? editCalorieRollover : realRollover }}
              accessibilityLabel="Calorie rollover"
              value={isEditingBaseline ? editCalorieRollover : realRollover}
              onValueChange={async (val) => {
                const prevVal = editCalorieRollover;
                setEditCalorieRollover(val);
                if (!isGuest) {
                  const synced = await saveGoalsToBackend({ calorieRollover: val });
                  if (!synced) {
                    setEditCalorieRollover(prevVal);
                    return;
                  }
                }
                try {
                  await updateGoals({ calorieRollover: val });
                  updateProfile({ calorieRollover: val });
                } catch {}
                setFeedbackNotice(
                  val
                    ? 'Calorie Rollover enabled: up to 200 unused kcal will roll over.'
                    : 'Calorie Rollover disabled.'
                );
              }}
              trackColor={{ false: '#D1D5DB', true: '#2F7D16' }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* Section: Dietitian History (Optional) */}
          <View style={styles.preferenceSection}>
            <Text style={styles.prefSectionLabel}>
              Dietitian History (Optional): Consulted a dietitian before?
            </Text>
            <View style={styles.chipsRowWrap}>
              {DIETITIAN_OPTIONS.map((opt) => {
                const isSelected = editDietitianHistory === opt;
                return (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={!isEditingBaseline}
                    accessibilityState={{ selected: isSelected }}
                    key={opt}
                    activeOpacity={0.7}
                    onPress={() => isEditingBaseline && setEditDietitianHistory(opt)}
                    style={[
                      styles.choiceChip,
                      isSelected && styles.choiceChipActive,
                      !isEditingBaseline && { opacity: isSelected ? 1 : 0.6 },
                    ]}
                  >
                    <Text style={[styles.choiceChipText, isSelected && styles.choiceChipTextActive]}>
                      {opt}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {isEditingBaseline && (
            <AppButton
              label="Save Baseline & Preferences"
              variant="primary"
              size="md"
              fullWidth
              loading={isSavingBaseline}
              onPress={handleSaveBaseline}
              style={{ marginTop: spacing.md }}
            />
          )}
        </View>

        {/* 4. Quick Link to Dedicated Activity Tab */}
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.8}
          onPress={() => router.push('/(track)/activity')}
          style={styles.linkCard}
        >
          <View style={styles.linkCardLeft}>
            <View style={styles.linkIconCircle}>
              <Sparkles size={18} color="#2F7D16" />
            </View>
            <View>
              <Text style={styles.linkCardTitle}>Activity & Health Sync</Text>
              <Text style={styles.linkCardSubtitle}>
                Manage watches, step tracking & sync logs
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color="#9CA3AF" />
        </TouchableOpacity>

        {/* FuelPoints Rewards */}
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.8}
          onPress={() => router.push('/rewards')}
          style={styles.linkCard}
        >
          <View style={styles.linkCardLeft}>
            <View style={styles.linkIconCircle}>
              <Award size={18} color="#2F7D16" />
            </View>
            <View>
              <Text style={styles.linkCardTitle}>FuelPoints Rewards</Text>
              <Text style={styles.linkCardSubtitle}>
                Daily check-in, earn points & redeem coupons
              </Text>
            </View>
          </View>
          <ChevronRight size={18} color="#9CA3AF" />
        </TouchableOpacity>

        {/* Notifications & Reminders Card */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardTitleWithIcon}>
              <Bell size={18} color="#2F7D16" style={{ marginRight: 8 }} />
              <View>
                <Text style={styles.cardTitle}>Notifications & Alerts</Text>
                <Text style={styles.cardSubtitle}>
                  Order updates & nutrition reminders
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.switchTitle}>Order Updates</Text>
              <Text style={styles.switchSubtitle}>
                Instant notifications when your meal is preparing and ready at the kiosk
              </Text>
            </View>
            <Switch
              accessibilityRole="switch"
              accessibilityState={{ checked: orderUpdates }}
              accessibilityLabel="Order updates"
              value={orderUpdates}
              onValueChange={handleToggleOrderUpdates}
              trackColor={{ false: '#D1D5DB', true: '#2F7D16' }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.switchRow, { marginBottom: 0 }]}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.switchTitle}>Meal & Water Reminders</Text>
              <Text style={styles.switchSubtitle}>
                Scheduled daily reminders to log meals, hit protein goals, and stay hydrated
              </Text>
            </View>
            <Switch
              accessibilityRole="switch"
              accessibilityState={{ checked: mealWaterReminders }}
              accessibilityLabel="Meal and water reminders"
              value={mealWaterReminders}
              onValueChange={handleToggleMealWaterReminders}
              trackColor={{ false: '#D1D5DB', true: '#2F7D16' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        <View style={[styles.sectionPad, { gap: 12, marginBottom: 16 }]}>
          <AppButton label="Meal Pass" variant="outline" fullWidth onPress={() => router.push('/membership?mode=passes')} />
          <AppButton label="Consult a dietitian" variant="outline" fullWidth onPress={() => router.push('/membership?mode=care')} />
          {!isGuest && <AppButton label="Delete account" variant="outline" fullWidth textStyle={{ color: '#B42318' }}
            onPress={() => router.push('/membership?mode=delete')} />}
        </View>
        {/* 5. Auth Action Button */}
        {isGuest ? (
          <View style={styles.sectionPad}>
            <AppButton
              label="Sign In / Create Account"
              variant="outline"
              size="md"
              fullWidth
              leftIcon={<LogIn size={16} color={colors.primary} />}
              onPress={() => router.push('/auth/login')}
              textStyle={{ color: colors.primary }}
            />
          </View>
        ) : (
          <View style={styles.sectionPad}>
            <AppButton
              label="Sign Out"
              variant="outline"
              size="md"
              fullWidth
              leftIcon={<LogOut size={16} color="#DC2626" />}
              onPress={handleSignOut}
              style={{ borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}
              textStyle={{ color: '#DC2626' }}
            />
          </View>
        )}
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
    paddingBottom: spacing.sm,
  },
  title: {
    fontSize: typography.sizes.xl,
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
  guestCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  guestTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  guestAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#2F7D16',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  guestInfo: {
    flex: 1,
  },
  guestTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  guestSubtitle: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 2,
    lineHeight: 15,
  },
  signInBtn: {
    backgroundColor: '#2F7D16',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: radii.pill,
  },
  signInBtnText: {
    color: '#FFFFFF',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
  },
  athleteCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  athleteTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2F7D16',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontFamilies.bold,
    color: '#FFFFFF',
  },
  athleteInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  athleteName: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginRight: 6,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  verifiedText: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.bold,
    color: '#059669',
    marginLeft: 2,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 1,
  },
  phoneText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
  },
  athleteDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: spacing.sm,
  },
  gymRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  gymText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#4B5563',
    marginLeft: 6,
  },
  gymName: {
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  memberIdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  memberIdLabel: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.medium,
    color: '#9CA3AF',
  },
  memberIdValue: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
    marginLeft: 4,
  },
  passCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  passHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  passTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  passTitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
    letterSpacing: 0.5,
    marginLeft: 6,
  },
  activePill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  activePillText: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.bold,
    color: '#059669',
  },
  inactivePill: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  inactivePillText: {
    fontSize: 9,
    fontFamily: typography.fontFamilies.bold,
    color: '#6B7280',
  },
  balanceSection: {
    marginVertical: 4,
  },
  balanceLabel: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
  },
  balanceAmount: {
    fontSize: 26,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  topUpRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.sm,
    marginBottom: 6,
  },
  topUpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  topUpText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  passDisclaimer: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#9CA3AF',
    marginTop: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  cardSubtitle: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 2,
    marginBottom: spacing.sm,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  editBtnText: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#2F7D16',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: spacing.sm,
  },
  presetBtn: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    paddingVertical: 6,
    borderRadius: radii.md,
    alignItems: 'center',
  },
  presetText: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.medium,
    color: '#374151',
  },
  goalsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  goalTile: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: '#FCFDFC',
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#EFEFEA',
  },
  goalTileLabel: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
  },
  goalTileValue: {
    fontSize: typography.sizes.md,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginVertical: 2,
  },
  goalTileUnit: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#9CA3AF',
  },
  goalInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#2F7D16',
    borderRadius: radii.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: typography.sizes.sm,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    marginVertical: 2,
  },
  saveGoalsBtn: {
    backgroundColor: '#2F7D16',
    borderRadius: radii.pill,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  saveGoalsBtnText: {
    color: '#FFFFFF',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
  },
  linkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  linkCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  linkIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EAF4E3',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  linkCardTitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  linkCardSubtitle: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 1,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
    paddingVertical: 12,
    borderRadius: radii.pill,
  },
  signOutText: {
    color: '#DC2626',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
  },
  bottomSignInButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
    paddingVertical: 12,
    borderRadius: radii.pill,
  },
  bottomSignInText: {
    color: '#2F7D16',
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
  },
  baselineMetricsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  baselineMetricTile: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  baselineMetricLabel: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#6B7280',
    marginBottom: 4,
  },
  inlineInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  baselineInput: {
    fontSize: 16,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
    borderBottomWidth: 1,
    borderBottomColor: '#2F7D16',
    paddingVertical: 2,
    minWidth: 50,
  },
  baselineUnit: {
    fontSize: 12,
    fontFamily: typography.fontFamilies.medium,
    color: '#9CA3AF',
    marginLeft: 4,
  },
  baselineReadout: {
    fontSize: 16,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  preferenceSection: {
    marginBottom: spacing.md,
  },
  prefSectionLabel: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.bold,
    color: '#374151',
    marginBottom: 6,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chipsRowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  choiceChipActive: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  choiceChipText: {
    fontSize: 11,
    fontFamily: typography.fontFamilies.medium,
    color: '#4B5563',
  },
  choiceChipTextActive: {
    color: '#FFFFFF',
    fontFamily: typography.fontFamilies.bold,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: spacing.md,
  },
  switchTitle: {
    fontSize: typography.sizes.xs,
    fontFamily: typography.fontFamilies.bold,
    color: '#111111',
  },
  switchSubtitle: {
    fontSize: 10,
    fontFamily: typography.fontFamilies.regular,
    color: '#6B7280',
    marginTop: 2,
  },
  sectionPad: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
});
