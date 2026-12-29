/**
 * NutriFlexs Unified Mobile API Client
 *
 * Automatically:
 * - Reads JWT from expo-secure-store (or in-memory session cache) and attaches `Authorization: Bearer <token>`
 * - Normalizes endpoints against configured API_BASE_URL (with optional __DEV__ candidate-URL fallback)
 * - Enforces AbortController request timeouts (12s default)
 * - Throttles network error alerts so parallel offline requests don't spam dialogs
 * - Restricts session wipe + /welcome redirect strictly to /api/mobile/auth/me or explicit token-invalid checks
 */

import { Alert, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, getCandidateApiUrls, normalizeApiUrl } from '../config/api';
import { useAuthStore, authActions } from '../store/useAuthStore';

const isWebPlatform = Platform?.OS === 'web';
const DEFAULT_TIMEOUT_MS = 12000;
const NETWORK_ALERT_COOLDOWN_MS = 10000;

// In-memory token cache (also supports rememberMe=false memory-only sessions)
let inMemoryToken: string | null = null;
let lastNetworkAlertAt = 0;

// Lightweight nutrition mutation listeners so DualModeHeader updates immediately
const nutritionSyncListeners = new Set<() => void>();

export function subscribeNutritionSync(listener: () => void): () => void {
  nutritionSyncListeners.add(listener);
  return () => {
    nutritionSyncListeners.delete(listener);
  };
}

function notifyNutritionSync(): void {
  for (const listener of nutritionSyncListeners) {
    try {
      listener();
    } catch {}
  }
}

const TOKEN_KEYS = [
  'jwt_token',
  'auth_token',
  'token',
  'refreshToken',
  'user_session',
] as const;

/**
 * Reliably retrieves stored JWT token from:
 * 1. Reactive useAuthStore in-memory state
 * 2. In-memory token cache
 * 3. expo-secure-store (native storage)
 * 4. localStorage (web fallback)
 */
export async function getAuthToken(): Promise<string | null> {
  // 1. Check in-memory reactive state from useAuthStore
  try {
    const storeState = useAuthStore.getState?.();
    const storeToken = storeState?.token;
    if (storeToken && typeof storeToken === 'string' && storeToken.trim().length > 0) {
      inMemoryToken = storeToken.trim();
      return inMemoryToken;
    }
  } catch {}

  // 2. Check local in-memory token cache
  if (inMemoryToken) return inMemoryToken;

  // 3. Check expo-secure-store
  try {
    if (SecureStore && typeof SecureStore.getItemAsync === 'function') {
      for (const key of TOKEN_KEYS) {
        const val = await SecureStore.getItemAsync(key);
        if (val && typeof val === 'string' && val.trim().length > 0) {
          inMemoryToken = val.trim();
          return inMemoryToken;
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }

  // 4. Check web localStorage ONLY when running on web
  if (isWebPlatform && typeof localStorage !== 'undefined') {
    for (const key of TOKEN_KEYS) {
      try {
        const val = localStorage.getItem(key);
        if (val && typeof val === 'string' && val.trim().length > 0) {
          inMemoryToken = val.trim();
          return inMemoryToken;
        }
      } catch {}
    }
  }

  return inMemoryToken;
}

/**
 * Saves JWT token into in-memory cache and optionally expo-secure-store / web localStorage.
 * When persist=false (rememberMe unchecked), stores only in memory and removes persisted copies.
 */
export async function setAuthToken(
  token: string,
  options: { persist?: boolean } = {}
): Promise<void> {
  const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
  const shouldPersist = options.persist !== false;

  if (!shouldPersist) {
    await clearAuthToken();
    inMemoryToken = clean;
    return;
  }

  inMemoryToken = clean;
  try {
    if (SecureStore && typeof SecureStore.setItemAsync === 'function') {
      await Promise.allSettled([
        SecureStore.setItemAsync('jwt_token', clean),
        SecureStore.setItemAsync('token', clean),
      ]);
    }
  } catch {
    // Ignore storage write errors
  }
  if (isWebPlatform && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('jwt_token', clean);
      localStorage.setItem('token', clean);
    } catch {}
  }
}

/**
 * Clears all authentication tokens from expo-secure-store, web localStorage, and in-memory backup
 */
export async function clearAuthToken(): Promise<void> {
  inMemoryToken = null;
  try {
    if (SecureStore && typeof SecureStore.deleteItemAsync === 'function') {
      await Promise.allSettled(
        TOKEN_KEYS.map((k) => SecureStore.deleteItemAsync(k))
      );
    }
  } catch {
    // Ignore storage deletion errors
  }
  if (isWebPlatform && typeof localStorage !== 'undefined') {
    try {
      TOKEN_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch {}
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  headers?: Record<string, string>;
  body?: any;
  params?: Record<string, string | number | boolean | undefined>;
  baseUrl?: string;
  skipAuth?: boolean;
  suppressNetworkAlert?: boolean;
  timeoutMs?: number;
  useCandidateFallback?: boolean;
  wipeSessionOn401?: boolean;
}

export interface ApiResponse<T = any> {
  data: T;
  status: number;
  ok: boolean;
  headers?: any;
  [key: string]: any;
}

export class ApiError extends Error {
  status: number;
  data: any;
  isNetworkError: boolean;
  isUnauthorized: boolean;

  constructor(message: string, status: number = 0, data: any = null, isNetworkError: boolean = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.isNetworkError = isNetworkError;
    this.isUnauthorized = status === 401;
  }
}

/**
 * Navigates to /welcome screen safely via expo-router
 */
function navigateToWelcome(): void {
  try {
    // @ts-ignore
    const { router } = require('expo-router');
    if (router && typeof router.replace === 'function') {
      router.replace('/welcome');
    }
  } catch (err) {
    console.warn('[apiClient] Route redirection to /welcome failed:', err);
  }
}

function maybeAlertNetworkError(isTimeout: boolean): void {
  const now = Date.now();
  if (now - lastNetworkAlertAt < NETWORK_ALERT_COOLDOWN_MS) {
    return;
  }
  lastNetworkAlertAt = now;
  Alert.alert(
    isTimeout ? 'Connection Timed Out' : 'Connection Error',
    isTimeout
      ? 'The server took too long to respond. Please check your internet connection and try again.'
      : 'Unable to connect to NutriFlex servers. Please check your internet connection and try again.'
  );
}

function appendQueryParams(
  url: string,
  params?: Record<string, string | number | boolean | undefined>
): string {
  if (!params) return url;
  const queryParts: string[] = [];
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null) {
      queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
    }
  }
  if (queryParts.length === 0) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${queryParts.join('&')}`;
}

function shouldWipeSessionOn401(
  fullUrl: string,
  sentAuthHeader: boolean,
  parsedData: any,
  explicitWipe?: boolean
): boolean {
  if (explicitWipe) return true;
  const isAuthMeCheck = /\/api\/mobile\/auth\/me(?:[?#]|$)/.test(fullUrl);
  if (isAuthMeCheck && sentAuthHeader) return true;

  const code = typeof parsedData?.code === 'string' ? parsedData.code.toUpperCase() : '';
  if (
    parsedData?.tokenInvalid === true ||
    code === 'TOKEN_INVALID' ||
    code === 'TOKEN_EXPIRED' ||
    code === 'SESSION_REVOKED'
  ) {
    return true;
  }
  return false;
}

/**
 * Core Request Dispatcher
 */
export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<ApiResponse<T>> {
  const method = options.method || 'GET';
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;

  const isAbsoluteUrl =
    endpoint.startsWith('http://') || endpoint.startsWith('https://');

  let candidateUrls: string[];
  if (isAbsoluteUrl) {
    candidateUrls = [appendQueryParams(endpoint, options.params)];
  } else if (options.baseUrl) {
    const base = normalizeApiUrl(options.baseUrl);
    const path = `${base}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
    candidateUrls = [appendQueryParams(path, options.params)];
  } else if (options.useCandidateFallback !== false) {
    const cleanPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    candidateUrls = getCandidateApiUrls(cleanPath).map((u) =>
      appendQueryParams(u, options.params)
    );
  } else {
    const path = `${API_BASE_URL}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
    candidateUrls = [appendQueryParams(path, options.params)];
  }

  // Construct request headers
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers || {}),
  };

  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  // Automatically attach Authorization Bearer token from secure storage / authStore
  const existingAuthKey = Object.keys(headers).find(
    (k) => k.toLowerCase() === 'authorization'
  );

  let sentAuthHeader = Boolean(existingAuthKey && headers[existingAuthKey]);
  if (!options.skipAuth && !sentAuthHeader) {
    const token = await getAuthToken();
    if (token) {
      const cleanToken = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
      headers['Authorization'] = `Bearer ${cleanToken}`;
      sentAuthHeader = true;
    }
  }

  const requestBody =
    options.body !== undefined
      ? typeof options.body === 'object' && !(options.body instanceof FormData)
        ? JSON.stringify(options.body)
        : options.body
      : undefined;

  let response: any = null;
  if (sentAuthHeader) {
    const trusted = new Set(getCandidateApiUrls('/').map(url => new URL(url).origin));
    if (candidateUrls.some(url => !trusted.has(new URL(url).origin))) {
      throw new Error('Untrusted API origin');
    }
  }

  let activeUrl = candidateUrls[0] || endpoint;
  let lastNetErr: any = null;

  for (const url of candidateUrls) {
    if (!url) continue;
    activeUrl = url;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const requestInit: any = {
        method,
        headers,
        signal: controller.signal,
      };
      if (requestBody !== undefined) {
        requestInit.body = requestBody;
      }
      response = await fetch(url, requestInit);
      lastNetErr = null;
      break;
    } catch (netErr: any) {
      lastNetErr = netErr;
      response = null;
    } finally {
      clearTimeout(timer);
    }
  }

  if (!response) {
    const errText = String(lastNetErr?.message || lastNetErr || '');
    const isTimeout =
      lastNetErr?.name === 'AbortError' ||
      errText.includes('AbortError') ||
      errText.includes('timeout') ||
      errText.includes('timed out');

    if (!options.suppressNetworkAlert) {
      maybeAlertNetworkError(isTimeout);
    }

    throw new ApiError(
      isTimeout
        ? 'Request timed out. Please check your network connection and retry.'
        : 'Network connection failed. Please check your network connection.',
      0,
      null,
      true
    );
  }

  // Parse response body safely (read text once so non-JSON bodies are never silently lost as null)
  let parsedData: any = null;
  const rawContentType = response.headers?.get ? response.headers.get('content-type') : '';
  const contentType = String(rawContentType || '').toLowerCase();
  try {
    const rawText = await response.text();
    const trimmed = rawText ? rawText.trim() : '';
    if (
      trimmed &&
      (contentType.includes('application/json') ||
        trimmed.startsWith('{') ||
        trimmed.startsWith('['))
    ) {
      try {
        parsedData = JSON.parse(trimmed);
      } catch {
        parsedData = trimmed;
      }
    } else {
      parsedData = trimmed || null;
    }
  } catch {
    parsedData = null;
  }

  // Handle 401 Unauthenticated: only wipe session & redirect on /api/mobile/auth/me or explicit token-invalid checks
  if (response.status === 401) {
    if (shouldWipeSessionOn401(activeUrl, sentAuthHeader, parsedData, options.wipeSessionOn401)) {
      try {
        await clearAuthToken();
        await authActions.signOut();
      } catch {
        // Safe cleanup
      }
      navigateToWelcome();
      throw new ApiError('Session expired. Please log in again.', 401, parsedData);
    }

    const msg401 =
      parsedData?.error ||
      parsedData?.message ||
      'Authentication required for this action.';
    throw new ApiError(msg401, 401, parsedData);
  }

  if (!response.ok) {
    const serverMessage =
      parsedData?.error ||
      parsedData?.message ||
      `Request failed with status ${response.status}`;
    throw new ApiError(serverMessage, response.status, parsedData);
  }

  if (method !== 'GET' && activeUrl.includes('/api/mobile/nutrition/')) {
    notifyNutritionSync();
  }

  const result: ApiResponse<T> = {
    data: parsedData,
    status: response.status,
    ok: response.ok,
    headers: response.headers,
    ...(parsedData && typeof parsedData === 'object' ? parsedData : {}),
  };

  return result;
}

/**
 * apiClient method wrappers
 */
export const apiClient = Object.assign(
  function <T = any>(endpoint: string, options?: RequestOptions) {
    return apiRequest<T>(endpoint, options);
  },
  {
    get: <T = any>(endpoint: string, options?: Omit<RequestOptions, 'method'>) =>
      apiRequest<T>(endpoint, { ...options, method: 'GET' }),

    post: <T = any>(endpoint: string, body?: any, options?: Omit<RequestOptions, 'method' | 'body'>) =>
      apiRequest<T>(endpoint, { ...options, method: 'POST', body }),

    put: <T = any>(endpoint: string, body?: any, options?: Omit<RequestOptions, 'method' | 'body'>) =>
      apiRequest<T>(endpoint, { ...options, method: 'PUT', body }),

    delete: <T = any>(endpoint: string, options?: Omit<RequestOptions, 'method'>) =>
      apiRequest<T>(endpoint, { ...options, method: 'DELETE' }),

    patch: <T = any>(endpoint: string, body?: any, options?: Omit<RequestOptions, 'method' | 'body'>) =>
      apiRequest<T>(endpoint, { ...options, method: 'PATCH', body }),

    request: <T = any>(endpoint: string, options?: RequestOptions) =>
      apiRequest<T>(endpoint, options),

    getAuthToken,
    setAuthToken,
    clearAuthToken,
    subscribeNutritionSync,
  }
);

export default apiClient;
