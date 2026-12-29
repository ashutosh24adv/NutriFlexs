import React, { useCallback, useEffect, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { History } from 'lucide-react-native';
import { useAuthStore } from '../src/store/useAuthStore';
import {
  fetchRewardsDashboard,
  fetchRewardsHistoryPage,
  type RewardTransactionItem,
} from '../src/services/rewardsService';
import { TransactionRow } from '../src/components/rewards/TransactionRow';
import { CardSkeleton, ScreenHeader, StateView } from '../src/components/ui';

export default function RewardsHistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuthStore();
  const isGuest = !isAuthenticated || !user || Boolean(user.isGuest);

  const [transactions, setTransactions] = useState<RewardTransactionItem[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(!isGuest);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInitial = useCallback(async (isPull = false) => {
    if (isGuest) {
      setTransactions([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (!isPull) setLoading(true);
    setErrorMsg(null);
    try {
      const dash = await fetchRewardsDashboard();
      setTransactions(dash.transactions || []);
      setHasMore(Boolean(dash.hasMoreTransactions));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load points history.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isGuest]);

  useEffect(() => {
    loadInitial(false);
  }, [loadInitial]);

  const handleLoadMore = useCallback(async () => {
    if (!hasMore || loadingMore || transactions.length === 0) return;
    const lastId = transactions[transactions.length - 1]?.id;
    if (!lastId) return;

    setLoadingMore(true);
    try {
      const page = await fetchRewardsHistoryPage(lastId, 15);
      setTransactions((prev) => [...prev, ...page.transactions]);
      setHasMore(page.hasMore);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to load older transactions.');
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, transactions]);

  const renderItem = useCallback(
    ({ item }: { item: RewardTransactionItem }) => <TransactionRow item={item} />,
    []
  );
  const keyExtractor = useCallback((item: RewardTransactionItem) => item.id, []);

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Points History"
        icon={<History size={17} color="#2F7D16" />}
        onBack={() => router.back()}
      />

      {isGuest ? (
        <View style={styles.centerBox}>
          <StateView
            title="Sign in to view history"
            description="Your earned and redeemed FuelPoints transactions appear here."
            actionLabel="Sign In"
            onAction={() => router.push('/auth/login')}
          />
        </View>
      ) : loading && transactions.length === 0 ? (
        <View style={styles.skeletonList}>
          <CardSkeleton height={68} />
          <CardSkeleton height={68} />
          <CardSkeleton height={68} />
        </View>
      ) : errorMsg && transactions.length === 0 ? (
        <View style={styles.centerBox}>
          <StateView
            variant="error"
            title="Could not load history"
            description={errorMsg}
            actionLabel="Retry"
            onAction={() => loadInitial(false)}
          />
        </View>
      ) : (
        <FlatList
          data={transactions}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(32, insets.bottom + 20) },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadInitial(true);
              }}
              tintColor="#2F7D16"
              colors={['#2F7D16']}
            />
          }
          ListEmptyComponent={
            <StateView
              title="No transactions yet"
              description="Check in daily or log a meal to earn your first FuelPoints."
            />
          }
          ListFooterComponent={
            hasMore ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: loadingMore }}
                activeOpacity={0.8}
                disabled={loadingMore}
                onPress={handleLoadMore}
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  skeletonList: {
    padding: 16,
    gap: 10,
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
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
});
