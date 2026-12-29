import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
  ActivityIndicator,
  Switch,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ShieldCheck,
  MapPin,
  UserCheck,
  Receipt,
  HeartPulse,
  LogOut,
  ChevronRight,
  PlusCircle,
  Settings,
  LogIn,
  Lock,
  Wallet,
  Bell,
  Award,
} from 'lucide-react-native';
import { useAuthStore, computeAvatarInitials } from '../../src/store/useAuthStore';
import { useCartStore, cartActions } from '../../src/store/cartStore';
import { executeRazorpayWalletRecharge } from '../../src/services/walletService';
import {
  getNotificationPreferences,
  setNotificationPreferences,
} from '../../src/services/notifications';

export default function OrderProfileScreen() {
  const router = useRouter();
  const { user, isAuthenticated, passBalance, signOut, nutritionGoal } = useAuthStore();
  const { kioskName, autoLogToDiary } = useCartStore();
  const activeKioskDisplay = kioskName || user?.homeKiosk || 'Express Kiosk';
  const hasActiveSubscription = Boolean(
    (user as any)?.hasActiveSubscription ||
    (user as any)?.entitlements?.hasActiveSubscription ||
    (user as any)?.activeSubscription?.status === 'ACTIVE' ||
    (user as any)?.subscription?.status === 'ACTIVE' ||
    (user as any)?.subscriptionStatus === 'ACTIVE'
  );
  const membershipBadgeLabel = hasActiveSubscription
    ? (user?.membershipTier || 'PRO')
    : (user?.membershipTier && user.membershipTier !== 'PRO' ? user.membershipTier : 'MEMBER');
  const isGuest = !isAuthenticated || !user || Boolean(user.isGuest);
  const [isProcessingTopUp, setIsProcessingTopUp] = useState<boolean>(false);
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
    await setNotificationPreferences({ orderUpdates: val });
  };

  const handleToggleMealWaterReminders = async (val: boolean) => {
    setMealWaterReminders(val);
    await setNotificationPreferences({ reminders: val });
  };

  const handleTopUp = async (amount: number) => {
    if (isGuest) {
      router.push('/auth/login');
      return;
    }

    setIsProcessingTopUp(true);
    try {
      const { newBalance } = await executeRazorpayWalletRecharge(amount, user);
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

  const handleOpenWallet = () => {
    if (isGuest) {
      router.push('/auth/login');
      return;
    }
    router.push('/wallet');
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

            // 4. Clear cartStore
            try {
              cartActions.clearCart();
              cartActions.setPassApplied(false);
              cartActions.removeTrainerCode();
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
      >
        {/* Screen Title */}
        <View style={styles.header}>
          <Text style={styles.title}>My Profile</Text>
          <Text style={styles.subtitle}>
            Account details, wallet & preferences
          </Text>
        </View>

        {/* Identity Card OR Sign In Card */}
        {isGuest ? (
          <View style={styles.guestCard}>
            <View style={styles.guestTopRow}>
              <View style={styles.guestAvatarCircle}>
                <Lock size={22} color="#FFFFFF" />
              </View>
              <View style={styles.guestInfo}>
                <Text style={styles.guestTitle}>Sign In / Create Account</Text>
                <Text style={styles.guestSubtitle}>
                  Access your profile, orders, and kiosk express perks.
                </Text>
              </View>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.85}
              onPress={() => router.push('/auth/login')}
              style={styles.signInBtn}
            >
              <LogIn size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.signInBtnText}>Sign In / Create Account</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.userCard}>
            <View style={styles.userTopRow}>
              {/* Avatar Initials Circle */}
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarText}>
                  {user?.avatarInitials || computeAvatarInitials(user?.name)}
                </Text>
              </View>

              <View style={styles.userInfo}>
                <View style={styles.nameRow}>
                  <Text style={styles.userName}>{user?.name || 'Member'}</Text>
                  <View style={styles.verifiedBadge}>
                    <ShieldCheck size={13} color="#059669" />
                    <Text style={styles.verifiedText}>{membershipBadgeLabel}</Text>
                  </View>
                </View>
                {user?.phone ? <Text style={styles.phoneText}>{user.phone}</Text> : null}
                {user?.email ? <Text style={styles.emailText}>{user.email}</Text> : null}
              </View>
            </View>

            <View style={styles.userDivider} />

            {/* Home Kiosk */}
            <View style={styles.gymRow}>
              <MapPin size={16} color="#2F7D16" />
              <Text style={styles.gymText} numberOfLines={1}>
                Pickup Kiosk:{' '}
                <Text style={styles.gymName}>
                  {activeKioskDisplay}
                </Text>
              </Text>
            </View>
          </View>
        )}

        {/* NutriBooth Wallet Card */}
        <View style={styles.walletCard}>
          <View style={styles.walletHeader}>
            <View style={styles.walletTitleRow}>
              <Wallet size={18} color="#2F7D16" />
              <Text style={styles.walletTitle}>NUTRIBOOTH WALLET</Text>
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

          <Text style={styles.walletPerks}>
            {isGuest
              ? '⚡ Sign in to top-up wallet, 1-tap checkout, and fast kiosk pickup.'
              : '⚡ 1-Tap checkout at gym kiosks • Fast pickup'}
          </Text>

          <View style={styles.walletActionsRow}>
            {isGuest ? (
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => router.push('/auth/login')}
                style={styles.topUpBtn}
              >
                <PlusCircle size={15} color="#FFFFFF" />
                <Text style={styles.topUpBtnText}>Sign In to Top-Up</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isProcessingTopUp }}
                  activeOpacity={0.8}
                  onPress={() => handleTopUp(500)}
                  disabled={isProcessingTopUp}
                  style={styles.topUpBtn}
                >
                  {isProcessingTopUp ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <PlusCircle size={15} color="#FFFFFF" />
                  )}
                  <Text style={styles.topUpBtnText}>+₹500</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ disabled: isProcessingTopUp }}
                  activeOpacity={0.8}
                  onPress={() => handleTopUp(1000)}
                  disabled={isProcessingTopUp}
                  style={styles.topUpBtn}
                >
                  <PlusCircle size={15} color="#FFFFFF" />
                  <Text style={styles.topUpBtnText}>+₹1,000</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.8}
                  onPress={handleOpenWallet}
                  style={styles.manageWalletBtn}
                >
                  <Settings size={15} color="#2F7D16" />
                  <Text style={styles.manageWalletBtnText}>Manage</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* Nutrition Goals & Kiosk Card */}
        {!isGuest && (
          <View style={styles.nutritionCard}>
            <View style={styles.nutritionHeader}>
              <UserCheck size={18} color="#2F7D16" />
              <Text style={styles.nutritionCardTitle}>Nutrition Goals & Kiosk</Text>
            </View>

            <View style={styles.nutritionBody}>
              <View style={styles.nutritionInfoRow}>
                <Text style={styles.nutritionInfoLabel}>Primary Goal</Text>
                <Text style={styles.nutritionInfoValue}>
                  {nutritionGoal?.primaryGoal || (user as any)?.nutritionGoal?.primaryGoal || (user as any)?.primaryGoal || 'Strength & Recovery'}
                </Text>
              </View>

              <View style={styles.nutritionInfoRow}>
                <Text style={styles.nutritionInfoLabel}>Daily Target</Text>
                <Text style={styles.nutritionInfoValue}>
                  {nutritionGoal?.calorieTarget || nutritionGoal?.dailyCalorieGoal || (user as any)?.targets?.calories
                    ? `${(nutritionGoal?.proteinTarget || (user as any)?.targets?.proteinGrams || 0)}g Protein • ${(nutritionGoal?.calorieTarget || nutritionGoal?.dailyCalorieGoal || (user as any)?.targets?.calories || 0).toLocaleString('en-IN')} kcal`
                    : 'Not set yet'}
                </Text>
              </View>

              {(user as any)?.trainerCode || (user as any)?.couponCode ? (
                <View style={styles.nutritionInfoRow}>
                  <Text style={styles.nutritionInfoLabel}>Coupon Code</Text>
                  <View style={styles.couponCodeChip}>
                    <Text style={styles.couponCodeText}>{(user as any).couponCode || (user as any).trainerCode}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          </View>
        )}

        {/* Preferences & Shortcuts */}
        <View style={styles.menuCard}>
          {/* Order History */}
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.7}
            onPress={() => router.push('/(order)/orders')}
            style={styles.menuRow}
          >
            <View style={styles.menuIconContainer}>
              <Receipt size={18} color="#2F7D16" />
            </View>
            <View style={styles.menuTextContainer}>
              <Text style={styles.menuTitle}>Past Orders & Receipts</Text>
              <Text style={styles.menuSub}>View pickup tickets and history</Text>
            </View>
            <ChevronRight size={18} color="#9CA3AF" />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* Health Diary Integration */}
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.7}
            onPress={() => router.push('/(track)')}
            style={styles.menuRow}
          >
            <View style={styles.menuIconContainer}>
              <HeartPulse size={18} color="#2F7D16" />
            </View>
            <View style={styles.menuTextContainer}>
              <Text style={styles.menuTitle}>Health Diary Sync</Text>
              <Text style={styles.menuSub} numberOfLines={1}>
                {autoLogToDiary
                  ? `Auto-log enabled for ${activeKioskDisplay}`
                  : `Auto-log paused • ${activeKioskDisplay}`}
              </Text>
            </View>
            <ChevronRight size={18} color="#9CA3AF" />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* FuelPoints Rewards */}
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.7}
            onPress={() => router.push('/rewards')}
            style={styles.menuRow}
          >
            <View style={styles.menuIconContainer}>
              <Award size={18} color="#2F7D16" />
            </View>
            <View style={styles.menuTextContainer}>
              <Text style={styles.menuTitle}>FuelPoints Rewards</Text>
              <Text style={styles.menuSub}>Check-in, earn points & redeem coupons</Text>
            </View>
            <ChevronRight size={18} color="#9CA3AF" />
          </TouchableOpacity>
        </View>

        {/* Notifications & Reminders Card */}
        <View style={styles.notifCard}>
          <View style={styles.notifHeaderRow}>
            <View style={styles.notifIconCircle}>
              <Bell size={18} color="#2F7D16" />
            </View>
            <View>
              <Text style={styles.notifHeaderTitle}>Notifications & Alerts</Text>
              <Text style={styles.notifHeaderSub}>Order updates & health reminders</Text>
            </View>
          </View>

          <View style={styles.switchItemRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.switchItemTitle}>Order Updates</Text>
              <Text style={styles.switchItemSub}>
                Real-time alerts when your food is being prepared & ready at the kiosk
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

          <View style={styles.menuDivider} />

          <View style={styles.switchItemRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={styles.switchItemTitle}>Meal & Water Reminders</Text>
              <Text style={styles.switchItemSub}>
                Scheduled daily reminders to track calories, hit protein goals, and hydrate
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

        {/* Auth Action Button */}
        {isGuest ? (
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.85}
            onPress={() => router.push('/auth/login')}
            style={styles.bottomSignInButton}
          >
            <LogIn size={16} color="#2F7D16" />
            <Text style={styles.bottomSignInText}>Sign In / Create Account</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.8}
            onPress={handleSignOut}
            style={styles.signOutButton}
          >
            <LogOut size={16} color="#DC2626" />
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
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
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111111',
  },
  subtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  guestCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
      default: {},
    }),
  },
  guestTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  guestAvatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2F7D16',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  guestInfo: {
    flex: 1,
  },
  guestTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
  },
  guestSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
    lineHeight: 16,
  },
  signInBtn: {
    backgroundColor: '#2F7D16',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
  },
  signInBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  userCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
      default: {},
    }),
  },
  userTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#2F7D16',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  userInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111111',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  verifiedText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#065F46',
  },
  phoneText: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  emailText: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 1,
  },
  userDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 12,
  },
  gymRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  gymText: {
    fontSize: 12,
    color: '#4B5563',
  },
  gymName: {
    fontWeight: '700',
    color: '#111111',
  },
  walletCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#2F7D16',
    marginBottom: 14,
  },
  walletHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  walletTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  walletTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#2F7D16',
    letterSpacing: 0.5,
  },
  activePill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  activePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2F7D16',
  },
  inactivePill: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
  },
  inactivePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6B7280',
  },
  balanceSection: {
    marginVertical: 4,
  },
  balanceLabel: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
  },
  balanceAmount: {
    fontSize: 26,
    fontWeight: '900',
    color: '#111111',
    marginTop: 2,
  },
  walletPerks: {
    fontSize: 11.5,
    color: '#4B5563',
    marginVertical: 8,
    lineHeight: 16,
  },
  walletActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  topUpBtn: {
    flex: 1,
    backgroundColor: '#2F7D16',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  topUpBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  manageWalletBtn: {
    backgroundColor: '#EAF4E3',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  manageWalletBtnText: {
    color: '#2F7D16',
    fontSize: 12.5,
    fontWeight: '700',
  },
  nutritionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
  },
  nutritionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  nutritionCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
  },
  nutritionBody: {},
  nutritionInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 5,
  },
  nutritionInfoLabel: {
    fontSize: 12,
    color: '#6B7280',
  },
  nutritionInfoValue: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#111111',
  },
  couponCodeChip: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  couponCodeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 6,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 16,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  menuIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  menuTextContainer: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111111',
  },
  menuSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 1,
  },
  menuDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginHorizontal: 12,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 20,
  },
  signOutText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '700',
  },
  bottomSignInButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#C6DED4',
    paddingVertical: 12,
    borderRadius: 12,
    marginBottom: 20,
  },
  bottomSignInText: {
    color: '#2F7D16',
    fontSize: 13,
    fontWeight: '700',
  },
  notifCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 16,
  },
  notifHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  notifIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  notifHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  notifHeaderSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 1,
  },
  switchItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  switchItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111111',
  },
  switchItemSub: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 2,
    lineHeight: 15,
  },
});
