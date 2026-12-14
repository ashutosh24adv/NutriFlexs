import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Award,
  CheckCircle2,
  AlertCircle,
  Gift,
  X,
} from 'lucide-react-native';
import { useAuthStore } from '../src/store/useAuthStore';
import {
  fetchRewardsDashboard,
  fetchRewardsHistoryPage,
  performDailyCheckIn,
  redeemFuelPointsReward,
  type RewardsDashboardData,
  type RewardCatalogueItem,
  type RewardTransactionItem,
} from '../src/services/rewardsService';
import { FuelPointsHeroCard } from '../src/components/rewards/FuelPointsHeroCard';
import { EarnPointsSection } from '../src/components/rewards/EarnPointsSection';
import { RedeemRewardsSection } from '../src/components/rewards/RedeemRewardsSection';
import { TransactionRow } from '../src/components/rewards/TransactionRow';
import { CardSkeleton, FadeInView, ScreenHeader, StateView } from '../src/components/ui';

export default function RewardsScreen() {
  const router = useRouter();
  const { user, isAuthenticated } = useAuthStore();
  const isGuest = !isAuthenticated || !user || Boolean(user.isGuest);

  const [data, setData] = useState<RewardsDashboardData | null>(null);
  const [loading, setLoading] = useState<boolean>(!isGuest);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [checkingIn, setCheckingIn] = useState<boolean>(false);
  const [redeeming, setRedeeming] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ text: string; isError?: boolean } | null>(null);
  const [redeemSuccess, setRedeemSuccess] = useState<{
    rewardName: string;
    couponCode: string;
    discountAmount: number;
    expiresAt: string;
  } | null>(null);
  const hasDataRef = useRef<boolean>(false);

  const loadDashboard = useCallback(async (isPullRefresh = false) => {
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
  }, [isGuest]);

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
        setBanner({
          text: `Redeemed ${reward.name}! Coupon code: ${res.couponCode}`,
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

  const handleLoadMoreHistory = useCallback(async () => {
    if (!data || loadingMore || !data.hasMoreTransactions) return;
    const lastId = data.transactions[data.transactions.length - 1]?.id;
    if (!lastId) return;

    setLoadingMore(true);
    try {
      const page = await fetchRewardsHistoryPage(lastId, 15);
      setData((prev) =>
        prev
          ? {
              ...prev,
              transactions: [...prev.transactions, ...page.transactions],
              hasMoreTransactions: page.hasMore,
            }
          : prev
      );
    } catch (err: any) {
      setBanner({
        text: err?.message || 'Unable to load older transactions.',
        isError: true,
      });
    } finally {
      setLoadingMore(false);
    }
  }, [data, loadingMore]);

  const renderTransaction = useCallback(
    ({ item }: { item: RewardTransactionItem }) => <TransactionRow item={item} />,
    []
  );

  const keyExtractor = useCallback((item: RewardTransactionItem) => item.id, []);

  return (
    <View style={styles.container}>
      {/* Top Bar */}
      <ScreenHeader
        title="FuelPoints Rewards"
        icon={<Award size={18} color="#2F7D16" />}
        onBack={() => router.back()}
      />

      {isGuest ? (
        <View style={styles.centerBox}>
          <StateView
            title="Sign in to view FuelPoints"
            description="Earn FuelPoints for daily check-ins, meal logging, hydration goals, and NutriFlexs orders."
            icon={<Award size={26} color="#2F7D16" />}
            actionLabel="Sign In"
            onAction={() => router.push('/auth/login')}
          />
        </View>
      ) : loading && !data ? (
        <View style={styles.skeletonList}>
          <CardSkeleton height={160} />
          <CardSkeleton height={120} />
          <CardSkeleton height={110} />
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
        <FlatList
          data={data.transactions}
          renderItem={renderTransaction}
          keyExtractor={keyExtractor}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#2F7D16"
              colors={['#2F7D16']}
            />
          }
          ListHeaderComponent={
            <View>
              {banner ? (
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
              ) : null}

              <FadeInView>
                <FuelPointsHeroCard
                  account={data.account}
                  nextReward={data.nextReward}
                />
              </FadeInView>

              <EarnPointsSection
                checkedInToday={data.dailyCheckIn.checkedInToday}
                sevenDayHistory={data.dailyCheckIn.sevenDayHistory}
                activities={data.activities}
                rules={data.rules}
                checkingIn={checkingIn}
                onDailyCheckIn={handleDailyCheckIn}
              />

              <RedeemRewardsSection
                availableBalance={data.account.availableBalance}
                catalogue={data.catalogue}
                redemptions={data.redemptions}
                redeeming={redeeming}
                onConfirmRedeem={handleConfirmRedeem}
              />

              <View style={styles.historyHeader}>
                <Text style={styles.historyTitle}>Points History</Text>
                <Text style={styles.historySubtitle}>
                  Chronological log of earned and redeemed FuelPoints
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyHistoryBox}>
              <Text style={styles.emptyHistoryTitle}>No transactions yet</Text>
              <Text style={styles.emptyHistoryDesc}>
                Complete your daily check-in or log a meal to earn your first FuelPoints.
              </Text>
            </View>
          }
          ListFooterComponent={
            data.hasMoreTransactions ? (
              <TouchableOpacity
                activeOpacity={0.8}
                disabled={loadingMore}
                onPress={handleLoadMoreHistory}
                style={styles.loadMoreBtn}
              >
                {loadingMore ? (
                  <ActivityIndicator size="small" color="#2F7D16" />
                ) : (
                  <Text style={styles.loadMoreText}>Load Older Transactions</Text>
                )}
              </TouchableOpacity>
            ) : null
          }
        />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7E2',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
  },
  listContent: {
    padding: 16,
    paddingBottom: 36,
  },
  skeletonList: {
    padding: 16,
    gap: 12,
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
  historyHeader: {
    marginBottom: 10,
  },
  historyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
  },
  historySubtitle: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 2,
  },
  emptyHistoryBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 20,
    alignItems: 'center',
  },
  emptyHistoryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  emptyHistoryDesc: {
    fontSize: 12,
    color: '#4B5563',
    textAlign: 'center',
    marginTop: 4,
  },
  loadMoreBtn: {
    marginTop: 8,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: '#F3F7EE',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    alignItems: 'center',
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#24630F',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EAF4E3',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111111',
    textAlign: 'center',
  },
  stateDesc: {
    fontSize: 13,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 19,
  },
  loadingText: {
    fontSize: 13,
    color: '#4B5563',
    marginTop: 6,
  },
  primaryBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#2F7D16',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 999,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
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
