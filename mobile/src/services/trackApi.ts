import { apiClient, ApiError, ApiResponse, getAuthToken, RequestOptions } from './apiClient';
import { getCandidateApiUrls } from '../config/api';

export interface CandidateRequestOptions extends Omit<RequestOptions, 'baseUrl'> {
  /**
   * When true, skips the request and returns null if no auth token exists.
   * Prevents guest browsing on (track)/* screens from triggering 401 redirects.
   */
  requireToken?: boolean;
}

/**
 * Executes an apiClient request against candidate base URLs
 * (production API_BASE_URL first, plus __DEV__ local fallbacks).
 * Only falls back to the next host on network-level failures; HTTP responses
 * from a reachable server surface immediately.
 */
export async function apiRequestWithFallback<T = any>(
  endpoint: string,
  options: CandidateRequestOptions = {}
): Promise<ApiResponse<T> | null> {
  const { requireToken = false, ...requestOptions } = options;

  if (requireToken) {
    const token = await getAuthToken();
    if (!token) {
      return null;
    }
  }

  const baseUrls = getCandidateApiUrls();
  let lastError: unknown = null;

  for (const baseUrl of baseUrls) {
    try {
      return await apiClient.request<T>(endpoint, {
        ...requestOptions,
        baseUrl,
        suppressNetworkAlert: requestOptions.suppressNetworkAlert ?? true,
      });
    } catch (err: any) {
      lastError = err;
      if (err instanceof ApiError && !err.isNetworkError && err.status > 0) {
        throw err;
      }
    }
  }

  if (lastError instanceof Error) {
    throw lastError;
  }
  throw new ApiError('Unable to reach NutriBooth server.', 0, null, true);
}

// ---------------------------------------------------------------------------
// Smart Meal Logger V2 Typed API Helpers
// ---------------------------------------------------------------------------

export interface FoodLogPatchPayload {
  foodNameSnapshot?: string;
  mealType?: string;
  quantity?: number;
  unit?: string;
  servingUnitSnapshot?: string;
  gramsCalculated?: number | null;
  calories?: number;
  protein?: number;
  carbohydrates?: number;
  fat?: number;
  totalSugar?: number | null;
  addedSugar?: number | null;
  hasSugarData?: boolean;
  loggedAt?: string;
  dateKey?: string;
  recomputeFromRef?: boolean;
  catalogId?: string | null;
}

export interface OnlineParsedMealItem {
  rawText: string;
  foodName: string;
  matched: boolean;
  matchScore?: number;
  catalogMatch?: Record<string, any> | null;
  quantity?: number | null;
  unit?: string | null;
  utensilSize?: string | null;
  fillFraction?: number | null;
  variantHint?: string | null;
  ambiguityReason?: string | null;
  candidateDishes?: string[];
  candidateMatches?: Array<Record<string, any>>;
  [key: string]: any;
}

export interface ParseMealNoteOnlineResponse {
  success: boolean;
  source: 'gemini';
  modelUsed?: string;
  mealType?: string;
  items: OnlineParsedMealItem[];
}

export interface SavedMealItemPayload {
  foodName: string;
  foodItemId?: string | null;
  foodVariantId?: string | null;
  productId?: string | null;
  variantNameSnapshot?: string | null;
  quantity: number;
  unit: string;
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  caloriesPer100g?: number;
  servingWeightGrams?: number;
}

export interface CreateSavedMealPayload {
  name: string;
  description?: string | null;
  items: SavedMealItemPayload[];
}

export interface SavedMealResponse {
  id: string;
  name: string;
  description: string | null;
  items: SavedMealItemPayload[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface LogSavedMealPayload {
  mealType: string;
  dateKey?: string;
  loggedAt?: string | number;
  clientLogIdPrefix?: string;
}

export interface LogSavedMealResponse {
  success: boolean;
  mealId: string;
  mealName: string;
  loggedItemsCount: number;
  createdCount: number;
  deduplicatedCount: number;
  deduplicated: boolean;
  fuelPointsEarned: number;
  logs: any[];
}

export interface CreateCustomFoodPayload {
  name: string;
  category?: string;
  description?: string | null;
  brand?: string | null;
  caloriesPer100g: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fiber?: number | null;
  totalSugar?: number | null;
  addedSugar?: number | null;
  defaultServingSize?: number;
  defaultServingUnit?: string;
  servingWeightGrams?: number;
  servingUnits?: Array<{ unit: string; label?: string; name?: string; grams: number }>;
}

export async function updateFoodLog<T = { success: boolean; entry: any }>(
  id: string,
  patch: FoodLogPatchPayload
): Promise<ApiResponse<T>> {
  return apiClient.patch<T>(
    `/api/mobile/nutrition/food-log/${encodeURIComponent(id)}`,
    patch,
    { suppressNetworkAlert: true }
  );
}

export async function parseMealNoteOnline<T = ParseMealNoteOnlineResponse>(
  note: string,
  mealType?: string
): Promise<ApiResponse<T>> {
  return apiClient.post<T>(
    '/api/mobile/nutrition/parse-note',
    mealType ? { note, mealType } : { note },
    { suppressNetworkAlert: true }
  );
}

export async function fetchSavedMeals<
  T = { success: boolean; meals: SavedMealResponse[] }
>(): Promise<ApiResponse<T>> {
  return apiClient.get<T>('/api/mobile/nutrition/saved-meals', {
    suppressNetworkAlert: true,
  });
}

export async function createSavedMeal<
  T = { success: boolean; meal: SavedMealResponse }
>(payload: CreateSavedMealPayload): Promise<ApiResponse<T>> {
  return apiClient.post<T>('/api/mobile/nutrition/saved-meals', payload, {
    suppressNetworkAlert: true,
  });
}

export async function deleteSavedMeal<
  T = { success: boolean; id: string; message?: string }
>(id: string): Promise<ApiResponse<T>> {
  return apiClient.delete<T>(
    `/api/mobile/nutrition/saved-meals/${encodeURIComponent(id)}`,
    { suppressNetworkAlert: true }
  );
}

export async function logSavedMeal<T = LogSavedMealResponse>(
  id: string,
  payload: LogSavedMealPayload
): Promise<ApiResponse<T>> {
  return apiClient.post<T>(
    `/api/mobile/nutrition/saved-meals/${encodeURIComponent(id)}/log`,
    payload,
    { suppressNetworkAlert: true }
  );
}

export async function fetchCustomFoods<
  T = { success: boolean; foods: any[] }
>(): Promise<ApiResponse<T>> {
  return apiClient.get<T>('/api/mobile/nutrition/custom-foods', {
    suppressNetworkAlert: true,
  });
}

export async function createCustomFood<
  T = { success: boolean; food: any }
>(payload: CreateCustomFoodPayload): Promise<ApiResponse<T>> {
  return apiClient.post<T>('/api/mobile/nutrition/custom-foods', payload, {
    suppressNetworkAlert: true,
  });
}
