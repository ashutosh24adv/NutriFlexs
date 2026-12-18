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
  throw new ApiError('Unable to reach NutriFlexs server.', 0, null, true);
}
