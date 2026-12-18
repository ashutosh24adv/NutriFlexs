/**
 * NutriFlexs Mobile API Configuration
 *
 * Defaults to live Vercel cloud deployment: https://nutri-flexs.vercel.app
 * Ensures https:// protocol and no trailing slash.
 * Guards against the common typo "nutriflexs.vercel.app" (missing hyphen).
 * With fallbacks to local LAN Wi-Fi and USB reverse proxy for local testing.
 */

declare const __DEV__: boolean | undefined;

export const IS_DEV_ENV = typeof __DEV__ !== 'undefined' && __DEV__;

export const PROD_API_URL = 'https://nutri-flexs.vercel.app';
export const LOCAL_LAN_URL = IS_DEV_ENV ? 'http://10.91.111.142:3000' : '';
export const LOCAL_USB_URL = IS_DEV_ENV ? 'http://localhost:3000' : '';

/**
 * Normalizes and sanitizes any API URL string:
 * - Trims whitespace
 * - Corrects "nutriflexs.vercel.app" (missing hyphen) -> "nutri-flexs.vercel.app"
 * - Ensures valid protocol (defaults to https://; cleartext http:// is allowed ONLY in __DEV__)
 * - Removes any trailing slashes
 */
export function normalizeApiUrl(rawUrl?: string | null): string {
  let url = (rawUrl || '').trim();
  if (!url) {
    return PROD_API_URL;
  }

  // Auto-correct common typo: nutriflexs.vercel.app -> nutri-flexs.vercel.app
  if (url.includes('nutriflexs.vercel.app')) {
    url = url.replace('nutriflexs.vercel.app', 'nutri-flexs.vercel.app');
  }

  // Prepend protocol if omitted
  if (!/^https?:\/\//i.test(url)) {
    if (
      IS_DEV_ENV &&
      (url.startsWith('localhost') || url.startsWith('10.') || url.startsWith('192.168.') || url.startsWith('127.0.0.1'))
    ) {
      url = `http://${url}`;
    } else {
      url = `https://${url}`;
    }
  } else if (!IS_DEV_ENV && /^http:\/\//i.test(url)) {
    // Production builds must never send Bearer tokens over cleartext HTTP
    return PROD_API_URL;
  }

  // Strip trailing slashes cleanly
  return url.replace(/\/+$/, '');
}

/**
 * Returns candidate base URLs (or full endpoint URLs if path is provided).
 * Cleartext localhost/LAN HTTP fallbacks are strictly gated to __DEV__.
 */
export function getCandidateApiUrls(path = ''): string[] {
  const cleanPath = path ? (path.startsWith('/') ? path : `/${path}`) : '';
  const bases = [API_BASE_URL];
  if (IS_DEV_ENV) {
    if (LOCAL_USB_URL) bases.push(LOCAL_USB_URL);
    if (LOCAL_LAN_URL) bases.push(LOCAL_LAN_URL);
  }
  return Array.from(new Set(bases)).map((b) => `${b.replace(/\/+$/, '')}${cleanPath}`);
}

/**
 * Cleanly resolved base API URL for all mobile network requests.
 * Evaluates process.env.EXPO_PUBLIC_API_URL || "https://nutri-flexs.vercel.app" (strictly with zero trailing slash).
 */
const rawBaseUrl = (process.env.EXPO_PUBLIC_API_URL && process.env.EXPO_PUBLIC_API_URL.trim().length > 0)
  ? process.env.EXPO_PUBLIC_API_URL.trim()
  : 'https://nutri-flexs.vercel.app';

export const API_BASE_URL: string = normalizeApiUrl(rawBaseUrl).replace(/\/+$/, '');

/**
 * Helper to construct full endpoint URLs
 */
export function getApiEndpoint(path: string, baseUrl: string = API_BASE_URL): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizeApiUrl(baseUrl)}${cleanPath}`;
}

export interface NetworkDiagnostic {
  isHostResolutionError: boolean;
  isTimeout: boolean;
  title: string;
  message: string;
  hints: string[];
}

export function parseNetworkDiagnostic(
  error: any,
  _targetUrl: string = API_BASE_URL
): NetworkDiagnostic {
  if (error && typeof error === 'object' && 'isHostResolutionError' in error && 'hints' in error) {
    return error as NetworkDiagnostic;
  }

  const rawMsg = String(error?.message || error || '');
  const isUnknownHost =
    rawMsg.includes('UnknownHostException') ||
    rawMsg.includes('Unable to resolve host') ||
    rawMsg.includes('ENOTFOUND') ||
    rawMsg.includes('EAI_AGAIN') ||
    (rawMsg.includes('Network request failed') && !rawMsg.includes('timeout'));

  const isTimeout =
    rawMsg.includes('timeout') ||
    rawMsg.includes('timed out') ||
    rawMsg.includes('ETIMEDOUT') ||
    error?.name === 'AbortError';

  const title = isTimeout ? 'Connection Timed Out' : 'Connection Issue';
  const message = isTimeout
    ? 'The server took longer than expected to respond. Please check your connection and retry.'
    : 'Unable to connect to the server. Please check your internet connection and try again.';

  return {
    isHostResolutionError: isUnknownHost,
    isTimeout,
    title,
    message,
    hints: isTimeout
      ? ['Check your internet connection speed.', 'Please tap Retry to attempt reconnecting.']
      : ['Ensure your device has an active internet connection.', 'Please try again in a moment.'],
  };
}

let lastDiagnosticAlertAt = 0;
const DIAGNOSTIC_ALERT_COOLDOWN_MS = 10000;

/**
 * Displays a throttled, user-facing Alert when host resolution or connection fails.
 * Resolves react-native lazily so Node-based security tests can import this config module safely.
 */
export function showDiagnosticAlert(
  error: any,
  targetUrl: string = API_BASE_URL,
  onRetry?: () => void
): void {
  const now = Date.now();
  if (!onRetry && now - lastDiagnosticAlertAt < DIAGNOSTIC_ALERT_COOLDOWN_MS) {
    return;
  }
  lastDiagnosticAlertAt = now;

  const diag = parseNetworkDiagnostic(error, targetUrl);
  console.warn('[Network Diagnostic Alert]:', { ...diag, targetUrl });

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Alert } = require('react-native');
    if (!Alert || typeof Alert.alert !== 'function') return;

    const buttons: Array<{
      text: string;
      style?: 'cancel' | 'default' | 'destructive';
      onPress?: () => void;
    }> = [{ text: 'OK', style: 'cancel' }];

    if (onRetry) {
      buttons.push({
        text: 'Retry',
        style: 'default',
        onPress: onRetry,
      });
    }

    Alert.alert(diag.title, diag.message, buttons);
  } catch {
    // Safe no-op in non-RN environments
  }
}
