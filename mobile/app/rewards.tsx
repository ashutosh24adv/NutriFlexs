import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Modal,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Award,
  CheckCircle2,
  AlertCircle,
  Gift,
  History,
  X,
} from 'lucide-react-native';
import { useAuthStore } from '../src/store/useAuthStore';
import {
  fetchRewardsDashboard,
  performDailyCheckIn,
  redeemFuelPointsReward,
  type RewardsDashboardData,
  type RewardCatalogueItem,
} from '../src/services/rewardsService';
import { FuelPointsHeroCard } from '../src/components/rewards/FuelPointsHeroCard';
import { DailyCheckInCard } from '../src/components/rewards/DailyCheckInCard';
import { EarnPointsSection } from '../src/components/rewards/EarnPointsSection';
import { RedeemRewardsSection } from '../src/components/rewards/RedeemRewardsSection';
import { MyCouponsSection } from '../src/components/rewards/MyCouponsSection';
import { CardSkeleton, FadeInView, ScreenHeader, StateView } from '../src/components/ui';

export default function RewardsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuthStore();
  const isGuest = !isAuthenticated || !user || Boolean(user.isGuest);

  const [data, setData] = useState<RewardsDashboardData | null>(null);
  const [loading, setLoading] = useState<boolean>(!isGuest);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [checkingIn, setCheckingIn] = useState<boolean>(false);
  const [redeeming, setRedeeming] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ text: string; isError?: boolean } | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<{
    rewardName: string;
    couponCode: string;
    discountAmount: number;
    expiresAt: string;
  } | null>(null);
  const hasDataRef = useRef<boolean>(false);

  const loadDashboard = useCallback(
    async (isPullRefresh = false) => {
      if (isGuest) {
        hasDataRef.current = false;
        setData(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!isPullRefresh && !hasDataRef.current) {
        setLoading(true);
      }
      setErrorMsg(null);

      try {
        const dashboard = await fetchRewardsDashboard();
        hasDataRef.current = true;
        setData(dashboard);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to load FuelPoints rewards.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isGuest]
  );

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    loadDashboard(true);
  }, [loadDashboard]);

  const handleDailyCheckIn = useCallback(async () => {
    if (checkingIn || data?.dailyCheckIn.checkedInToday) return;
    setCheckingIn(true);
    setBanner(null);

    try {
      const res = await performDailyCheckIn();
      setBanner({
        text: res.alreadyCheckedIn
          ? "Today's check-in is already completed."
          : `+${res.pointsEarned} FP earned for today's check-in!`,
      });
      await loadDashboard(true);
    } catch (err: any) {
      setBanner({
        text: err?.message || 'Unable to complete daily check-in.',
        isError: true,
      });
    } finally {
      setCheckingIn(false);
    }
  }, [checkingIn, data?.dailyCheckIn.checkedInToday, loadDashboard]);

  const handleConfirmRedeem = useCallback(
    async (reward: RewardCatalogueItem) => {
      if (redeeming) return;
      setRedeeming(true);
      setBanner(null);

      try {
        const res = await redeemFuelPointsReward(reward.id);
        setRedeemSuccess({
          rewardName: reward.name,
          couponCode: res.couponCode,
          discountAmount: reward.discountAmount,
          expiresAt: res.redemption?.expiresAt || '',
        });
        await loadDashboard(true);
      } catch (err: any) {
        setBanner({
          text: err?.message || 'Unable to redeem reward.',
          isError: true,
        });
      } finally {
        setRedeeming(false);
      }
    },
    [redeeming, loadDashboard]
  );

  const historyButton = !isGuest ? (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.75}
      onPress={() => router.push('/rewards-history')}
      style={styles.historyBtn}
      accessibilityLabel="Points History"
    >
      <History size={18} color="#111111" />
    </TouchableOpacity>
  ) : null;

  return (
    <View style={styles.container}>
      {/* Section A: Simple Header with History Action */}
      <ScreenHeader
        title="Rewards"
        onBack={() => router.back()}
        rightAction={historyButton}
      />

      {isGuest ? (
        <View style={styles.centerBox}>
          <StateView
            title="Sign in to view Rewards"
            description="Earn FuelPoints on daily check-ins, meals, and kiosk orders."
            icon={<Award size={26} color="#2F7D16" />}
            actionLabel="Sign In"
            onAction={() => router.push('/auth/login')}
          />
        </View>
      ) : loading && !data ? (
        <View style={styles.skeletonList}>
          <CardSkeleton height={152} />
          <CardSkeleton height={86} />
          <CardSkeleton height={180} />
        </View>
      ) : errorMsg && !data ? (
        <View style={styles.centerBox}>
          <StateView
            variant="error"
            title="Could not load FuelPoints"
            description={errorMsg}
            actionLabel="Retry"
            onAction={() => loadDashboard(false)}
          />
        </View>
      ) : data ? (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(32, insets.bottom + 20) },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#2F7D16"
              colors={['#2F7D16']}
            />
          }
        >
          {banner ? (
            <FadeInView duration={180} translateY={4}>
              <View
                style={[
                  styles.banner,
                  banner.isError ? styles.bannerError : styles.bannerSuccess,
                ]}
              >
                {banner.isError ? (
                  <AlertCircle size={16} color="#B91C1C" />
                ) : (
                  <CheckCircle2 size={16} color="#24630F" />
                )}
                <Text
                  style={[
                    styles.bannerText,
                    banner.isError && styles.bannerTextError,
                  ]}
                >
                  {banner.text}
                </Text>
              </View>
            </FadeInView>
          ) : null}

          {/* Section B: Deep Green Balance Card */}
          <FadeInView duration={220}>
            <FuelPointsHeroCard
              account={data.account}
              nextReward={data.nextReward}
            />
          </FadeInView>

          {/* Section C: 7-Day Daily Check-In Tracker */}
          <DailyCheckInCard
            checkedInToday={data.dailyCheckIn.checkedInToday}
            pointsToday={
              data.rules.find((r) => r.activityType === 'DAILY_CHECK_IN')?.points ?? 5
            }
            sevenDayHistory={data.dailyCheckIn.sevenDayHistory}
            checkingIn={checkingIn}
            onDailyCheckIn={handleDailyCheckIn}
          />

          {/* Section D: Compact Earn FuelPoints Rows */}
          <EarnPointsSection
            activities={data.activities}
            rules={data.rules}
          />

          {/* Section E: Two-Column Redeem FuelPoints */}
          <RedeemRewardsSection
            availableBalance={data.account.availableBalance}
            catalogue={data.catalogue}
            redeeming={redeeming}
            onConfirmRedeem={handleConfirmRedeem}
          />

          {/* Section F: My Coupons (Active, Used, Expired) */}
          <MyCouponsSection redemptions={data.redemptions} />

          {/* Section E: Subtle Link to Full Transaction History */}
          <TouchableOpacity
            accessibilityRole="button"
            activeOpacity={0.8}
            onPress={() => router.push('/rewards-history')}
            style={styles.historyLinkRow}
          >
            <View style={styles.historyLinkLeft}>
              <History size={16} color="#2F7D16" />
              <Text style={styles.historyLinkText}>View Points History</Text>
            </View>
            <Text style={styles.historyLinkCount}>
              {data.transactions.length > 0 ? 'See all →' : 'Empty'}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      ) : null}

      {/* Redemption Success Confirmation Modal */}
      <Modal
        visible={Boolean(redeemSuccess)}
        transparent
        animationType="fade"
        onRequestClose={() => setRedeemSuccess(null)}
      >
        <View style={styles.successOverlay}>
          <View style={styles.successCard}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Dismiss reward confirmation"
              onPress={() => setRedeemSuccess(null)}
              style={styles.successCloseBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={18} color="#4B5563" />
            </TouchableOpacity>
            <View style={styles.successIconCircle}>
              <Gift size={26} color="#2F7D16" />
            </View>
            <Text style={styles.successTitle}>Reward Redeemed!</Text>
            <Text style={styles.successSub}>
              {redeemSuccess?.rewardName} (₹{redeemSuccess?.discountAmount} OFF)
            </Text>
            <View style={styles.couponBox}>
              <Text style={styles.couponLabel}>COUPON CODE</Text>
              <Text style={styles.couponValue}>{redeemSuccess?.couponCode}</Text>
              {redeemSuccess?.expiresAt ? (
                <Text style={styles.couponExpiry}>
                  Valid until{' '}
                  {new Date(redeemSuccess.expiresAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.85}
              onPress={() => setRedeemSuccess(null)}
              style={styles.successDoneBtn}
            >
              <Text style={styles.successDoneText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  historyBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  skeletonList: {
    padding: 16,
    gap: 14,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  bannerSuccess: {
    backgroundColor: '#EAF4E3',
    borderColor: '#2F7D16',
  },
  bannerError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A5',
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#24630F',
  },
  bannerTextError: {
    color: '#B91C1C',
  },
  historyLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  historyLinkLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  historyLinkCount: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#2F7D16',
  },
  successOverlay: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 17, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  successCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 22,
    alignItems: 'center',
  },
  successCloseBtn: {
    alignSelf: 'flex-end',
  },
  successIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  successTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#111111',
  },
  successSub: {
    fontSize: 13,
    color: '#4B5563',
    marginTop: 4,
    marginBottom: 14,
  },
  couponBox: {
    width: '100%',
    backgroundColor: '#F3F7EE',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 14,
    alignItems: 'center',
    marginBottom: 16,
  },
  couponLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4B5563',
    letterSpacing: 0.8,
  },
  couponValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#24630F',
    letterSpacing: 0.8,
    marginTop: 4,
  },
  couponExpiry: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 4,
  },
  successDoneBtn: {
    width: '100%',
    backgroundColor: '#2F7D16',
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: 'center',
  },
  successDoneText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
