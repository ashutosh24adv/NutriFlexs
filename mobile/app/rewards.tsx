import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  AlertCircle,
  LogIn,
  RefreshCw,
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
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => router.back()}
          style={styles.backBtn}
        >
          <ArrowLeft size={20} color="#111111" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Award size={18} color="#2F7D16" />
          <Text style={styles.headerTitle}>FuelPoints Rewards</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      {isGuest ? (
        <View style={styles.centerBox}>
          <View style={styles.emptyIconCircle}>
            <Award size={28} color="#2F7D16" />
          </View>
          <Text style={styles.stateTitle}>Sign in to view FuelPoints</Text>
          <Text style={styles.stateDesc}>
            Earn FuelPoints for daily check-ins, meal logging, hydration goals, and NutriFlexs orders.
          </Text>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/auth/login')}
            style={styles.primaryBtn}
          >
            <LogIn size={16} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      ) : loading && !data ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#2F7D16" />
          <Text style={styles.loadingText}>Loading your FuelPoints...</Text>
        </View>
      ) : errorMsg && !data ? (
        <View style={styles.centerBox}>
          <AlertCircle size={28} color="#EF4444" />
          <Text style={styles.stateTitle}>Could not load FuelPoints</Text>
          <Text style={styles.stateDesc}>{errorMsg}</Text>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => loadDashboard(false)}
            style={styles.primaryBtn}
          >
            <RefreshCw size={15} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Retry</Text>
          </TouchableOpacity>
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

              <FuelPointsHeroCard
                account={data.account}
                nextReward={data.nextReward}
              />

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
});
