import { apiClient } from './apiClient';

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

function extractApiPayload<T>(
  res: { data?: any; status?: number; success?: boolean; error?: string },
  fallbackMessage: string
): T {
  const raw = res?.data;
  if (typeof raw === 'string') {
    console.warn('[rewardsService] Non-JSON response:', { status: res?.status, preview: raw.slice(0, 120) });
    throw new Error(`${fallbackMessage} (unexpected response ${res?.status ?? ''})`.trim());
  }

  const payload = (raw && typeof raw === 'object' ? raw : res) as {
    success?: boolean;
    data?: T;
    error?: string;
  };

  if (!payload?.success || !payload?.data) {
    throw new Error(payload?.error || fallbackMessage);
  }
  return payload.data;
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
  const res = await apiClient.get<{ success: boolean; data: RewardsDashboardData; error?: string }>(
    '/api/rewards',
    { suppressNetworkAlert: true }
  );
  return extractApiPayload<RewardsDashboardData>(res, 'Unable to load FuelPoints rewards');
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
