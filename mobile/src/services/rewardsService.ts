import { apiClient } from './apiClient';
import { useAuthStore } from '../store/useAuthStore';

export interface FuelPointsAccount {
  availableBalance: number;
  lifetimeEarned: number;
  lifetimeRedeemed: number;
}

export interface NextRewardProgress {
  id: string;
  name: string;
  pointsRequired: number;
  pointsNeeded: number;
  progressPercent: number;
}

export interface SevenDayCheckInItem {
  dateKey: string;
  label: string;
  checkedIn: boolean;
  isToday: boolean;
}

export interface RewardRuleItem {
  id: string;
  activityType: 'DAILY_CHECK_IN' | 'MEAL_LOGGING' | 'WATER_GOAL' | 'FOOD_PURCHASE' | string;
  label: string;
  description: string | null;
  points: number;
  rupeesPerPoint: number | null;
  enabled: boolean;
}

export interface RewardCatalogueItem {
  id: string;
  name: string;
  description: string | null;
  pointsRequired: number;
  discountAmount: number;
  minimumOrderValue: number;
  expiryDays: number;
  enabled: boolean;
}

export interface RewardRedemptionItem {
  id: string;
  couponCode: string;
  pointsSpent: number;
  discountAmount: number;
  status: string;
  expiresAt: string;
  createdAt: string;
  reward: {
    name: string;
    minimumOrderValue: number;
  };
}

export interface RewardTransactionItem {
  id: string;
  type: 'EARNED' | 'REDEEMED' | 'REVERSED' | 'ADJUSTED';
  source: string;
  sourceReference?: string | null;
  points: number;
  description: string;
  status?: string;
  createdAt: string;
}

export interface RewardsDashboardData {
  account: FuelPointsAccount;
  nextReward: NextRewardProgress | null;
  dailyCheckIn: {
    checkedInToday: boolean;
    sevenDayHistory: SevenDayCheckInItem[];
  };
  activities: {
    dailyCheckInCompleted: boolean;
    mealLoggingCompleted: boolean;
    waterGoalCompleted: boolean;
    todayFoodCount: number;
    totalWaterMl: number;
    waterGoalMl: number;
  };
  rules: RewardRuleItem[];
  catalogue: RewardCatalogueItem[];
  redemptions: RewardRedemptionItem[];
  transactions: RewardTransactionItem[];
  hasMoreTransactions?: boolean;
}

export interface DailyCheckInResult {
  checkedInToday: boolean;
  alreadyCheckedIn: boolean;
  pointsEarned: number;
  dateKey: string;
  account: FuelPointsAccount;
}

export interface RedeemRewardResult {
  couponCode: string;
  account: FuelPointsAccount | null;
  redemption: {
    id: string;
    pointsSpent: number;
    discountAmount: number;
    status: string;
    expiresAt: string;
  };
}

export interface RewardsHistoryPage {
  transactions: RewardTransactionItem[];
  hasMore: boolean;
  nextCursor: string | null;
}

const dashboardInFlightByUser = new Map<string, Promise<RewardsDashboardData>>();

function extractApiPayload<T>(
  res: { data?: any; status?: number; ok?: boolean; success?: boolean; error?: string },
  fallbackMessage: string
): T {
  const raw = res?.data;
  if (raw === null || raw === undefined) {
    throw new Error(`${fallbackMessage} (empty response ${res?.status ?? ''})`.trim());
  }
  if (typeof raw === 'string') {
    console.warn('[rewardsService] Non-JSON response:', { status: res?.status, preview: raw.slice(0, 120) });
    throw new Error(`${fallbackMessage} (unexpected response ${res?.status ?? ''})`.trim());
  }

  // Case 1: apiClient spread `...parsedData` overwrote `res.data` with `parsedData.data`
  // while keeping `res.success === true` at the top level.
  if (res?.success === true && raw && typeof raw === 'object') {
    if ('success' in raw && 'data' in raw) {
      if (!raw.success || raw.data === undefined || raw.data === null) {
        throw new Error(raw.error || fallbackMessage);
      }
      return raw.data as T;
    }
    return raw as T;
  }

  // Case 2: Standard `{ success, data }` envelope on `res.data`
  if (raw && typeof raw === 'object' && 'success' in raw) {
    if (!raw.success || raw.data === undefined || raw.data === null) {
      throw new Error(raw.error || fallbackMessage);
    }
    return raw.data as T;
  }

  console.warn('[rewardsService] Unexpected JSON payload:', {
    status: res?.status,
    topSuccess: res?.success,
    keys: raw && typeof raw === 'object' ? Object.keys(raw) : typeof raw,
    error: res?.error || raw?.error,
  });
  throw new Error(res?.error || raw?.error || fallbackMessage);
}

export async function fetchRewardsBalance(): Promise<FuelPointsAccount> {
  const res = await apiClient.get<{
    success: boolean;
    data: { account: FuelPointsAccount };
    error?: string;
  }>('/api/rewards', {
    params: { summary: 'balance' },
    suppressNetworkAlert: true,
  });
  const data = extractApiPayload<{ account: FuelPointsAccount }>(
    res,
    'Unable to load FuelPoints balance'
  );
  return data.account;
}

export async function fetchRewardsDashboard(): Promise<RewardsDashboardData> {
  const userId = useAuthStore.getState()?.user?.id || 'guest';
  for (const key of dashboardInFlightByUser.keys()) {
    if (key !== userId) {
      dashboardInFlightByUser.delete(key);
    }
  }

  const existing = dashboardInFlightByUser.get(userId);
  if (existing) {
    return existing;
  }

  let request: Promise<RewardsDashboardData> | null = null;
  request = (async () => {
    try {
      const res = await apiClient.get<{ success: boolean; data: RewardsDashboardData; error?: string }>(
        '/api/rewards',
        { suppressNetworkAlert: true }
      );
      return extractApiPayload<RewardsDashboardData>(res, 'Unable to load FuelPoints rewards');
    } catch (err: any) {
      console.warn('[rewardsService] fetchRewardsDashboard failed:', {
        message: err?.message,
        status: err?.status,
        isNetworkError: err?.isNetworkError,
      });
      throw err;
    } finally {
      if (request && dashboardInFlightByUser.get(userId) === request) {
        dashboardInFlightByUser.delete(userId);
      }
    }
  })();

  dashboardInFlightByUser.set(userId, request);
  return request;
}

export async function fetchRewardsHistoryPage(
  cursor: string,
  limit: number = 15
): Promise<RewardsHistoryPage> {
  const res = await apiClient.get<{ success: boolean; data: RewardsHistoryPage; error?: string }>(
    '/api/rewards',
    {
      params: { section: 'history', cursor, limit },
      suppressNetworkAlert: true,
    }
  );
  return extractApiPayload<RewardsHistoryPage>(res, 'Unable to load transaction history');
}

export async function performDailyCheckIn(): Promise<DailyCheckInResult> {
  const res = await apiClient.post<{ success: boolean; data: DailyCheckInResult; error?: string }>(
    '/api/rewards/check-in',
    undefined,
    { suppressNetworkAlert: true }
  );
  return extractApiPayload<DailyCheckInResult>(res, 'Daily check-in failed');
}

export async function redeemFuelPointsReward(rewardId: string): Promise<RedeemRewardResult> {
  const res = await apiClient.post<{ success: boolean; data: RedeemRewardResult; error?: string }>(
    '/api/rewards/redeem',
    { rewardId },
    { suppressNetworkAlert: true }
  );
  return extractApiPayload<RedeemRewardResult>(res, 'Failed to redeem reward');
}
