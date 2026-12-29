import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocalDateString } from '../../src/utils/date';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  RefreshControl,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Utensils,
  Sparkles,
  ChevronRight,
  XCircle,
} from 'lucide-react-native';
import Svg, { Circle } from 'react-native-svg';
import { apiClient, getAuthToken } from '../../src/services/apiClient';
import { getCandidateApiUrls } from '../../src/config/api';
import { useCartStore } from '../../src/store/cartStore';
import { useAuthStore } from '../../src/store/useAuthStore';
import { QrCodeSvg } from '../../src/components/order/QrCodeSvg';
import { CardSkeleton, StateView } from '../../src/components/ui';
import { colors } from '../../src/theme/colors';

interface OrderItemSummary {
  id: string;
  name: string;
  quantity: number;
  protein: number;
  calories: number;
}

interface TrackedOrder {
  id: string;
  orderNumber: string;
  status: string;
  estimatedPrepMinutes?: number;
  createdAt?: string;
  totalAmount?: number;
  totalProtein?: number;
  totalCalories?: number;
  outlet?: {
    id?: string;
    name?: string;
    address?: string;
    gym?: {
      id?: string;
      name?: string;
      address?: string;
    };
  };
  items?: any[];
}

function parseOrderItems(items: any[] = []): OrderItemSummary[] {
  return items.map((item, idx) => {
    let meta: any = null;
    if (typeof item.productJson === 'string') {
      try {
        meta = JSON.parse(item.productJson);
      } catch {
        meta = null;
      }
    }
    const quantity = Number(item.quantity) || 1;
    const unitProtein = Number(item.product?.protein ?? meta?.protein ?? item.proteinGrams ?? 0);
    const unitCalories = Number(item.product?.calories ?? meta?.calories ?? item.calories ?? 0);

    return {
      id: String(item.productId || item.product?.id || item.id || `item-${idx}`),
      name: item.product?.name || meta?.name || item.name || 'NutriBooth Fuel Item',
      quantity,
      protein: Math.round(unitProtein * quantity * 10) / 10,
      calories: Math.round(unitCalories * quantity),
    };
  });
}

function isTerminalStatus(status?: string): boolean {
  const upper = (status || '').toUpperCase();
  return upper === 'COMPLETED' || upper === 'CANCELLED';
}

function computeRemainingSeconds(order: TrackedOrder | null): number {
  if (!order) return 0;
  const upper = (order.status || '').toUpperCase();
  if (upper === 'READY_FOR_PICKUP' || upper === 'COMPLETED' || upper === 'CANCELLED') {
    return 0;
  }
  const totalSec = Math.max(60, (Number(order.estimatedPrepMinutes) || 5) * 60);
  if (!order.createdAt) return totalSec;
  const createdMs = new Date(order.createdAt).getTime();
  if (isNaN(createdMs)) return totalSec;
  const elapsed = Math.max(0, Math.floor((Date.now() - createdMs) / 1000));
  return Math.max(0, totalSec - elapsed);
}

export default function OrderTrackerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string; synced?: string }>();
  const rawParamId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const orderId = rawParamId || '';
  const { kioskName, lastSyncedOrderId } = useCartStore();

  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [isCancelling, setIsCancelling] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(300);

  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const orderLoadedRef = useRef<boolean>(false);
  const fullDetailsRef = useRef<Partial<TrackedOrder> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
  }, []);

  const fetchOrderStatus = useCallback(
    async (isInitialOrManual = false) => {
      if (!orderId) {
        setError('Missing order identifier.');
        setIsLoading(false);
        setRefreshing(false);
        stopPolling();
        return;
      }

      if (isInitialOrManual && !orderLoadedRef.current) {
        setIsLoading(true);
      }

      try {
        const token = await getAuthToken();
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        };
        if (token) {
          const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
          if (clean) headers.Authorization = `Bearer ${clean}`;
        }

        const fetchStatusCandidate = async (): Promise<Partial<TrackedOrder> | null> => {
          const statusUrls = getCandidateApiUrls(
            `/api/orders/${encodeURIComponent(orderId)}/status`
          );
          for (const url of statusUrls) {
            if (!url) continue;
            try {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 6000);
              const res = await fetch(url, {
                method: 'GET',
                headers,
                signal: controller.signal,
              });
              clearTimeout(timer);

              if (res.ok) {
                const data = await res.json();
                const candidate = data?.order || (data?.status ? data : null);
                if (candidate) {
                  return {
                    id: candidate.id || orderId,
                    orderNumber: candidate.orderNumber || orderId,
                    status: candidate.status || 'ORDER_PLACED',
                    estimatedPrepMinutes: candidate.estimatedPrepMinutes ?? 5,
                    createdAt: candidate.createdAt,
                    totalAmount: candidate.totalAmount,
                    totalProtein: candidate.totalProtein,
                    totalCalories: candidate.totalCalories,
                    outlet: candidate.outlet,
                    items: candidate.items,
                  };
                }
              }
            } catch {
              // Try next candidate
            }
          }
          return null;
        };

        const fetchMobileOrderMatch = async (): Promise<TrackedOrder | null> => {
          const mobileOrderUrls = getCandidateApiUrls('/api/mobile/orders');
          for (const url of mobileOrderUrls) {
            if (!url) continue;
            try {
              const controller = new AbortController();
              const timer = setTimeout(() => controller.abort(), 6000);
              const res = await fetch(url, {
                method: 'GET',
                headers,
                signal: controller.signal,
              });
              clearTimeout(timer);

              if (res.ok) {
                const data = await res.json();
                const list: any[] = Array.isArray(data?.orders)
                  ? data.orders
                  : Array.isArray(data)
                  ? data
                  : [];
                const match = list.find(
                  (o) => o?.id === orderId || o?.orderNumber === orderId
                );
                if (match) {
                  return match;
                }
              }
            } catch {
              // Try next candidate
            }
          }
          return null;
        };

        const needsFullDetails =
          isInitialOrManual ||
          !fullDetailsRef.current?.items?.length ||
          !fullDetailsRef.current?.outlet;

        const [statusCandidate, mobileMatch] = await Promise.all([
          fetchStatusCandidate(),
          needsFullDetails ? fetchMobileOrderMatch() : Promise.resolve(null),
        ]);

        let resolvedOrder: TrackedOrder | null = null;
        if (statusCandidate || mobileMatch) {
          const mergedItems =
            mobileMatch?.items && mobileMatch.items.length > 0
              ? mobileMatch.items
              : statusCandidate?.items && statusCandidate.items.length > 0
              ? statusCandidate.items
              : fullDetailsRef.current?.items;
          const mergedOutlet =
            mobileMatch?.outlet ||
            statusCandidate?.outlet ||
            fullDetailsRef.current?.outlet;

          resolvedOrder = {
            ...(fullDetailsRef.current || {}),
            ...(mobileMatch || {}),
            ...(statusCandidate || {}),
            id:
              statusCandidate?.id ||
              mobileMatch?.id ||
              fullDetailsRef.current?.id ||
              orderId,
            orderNumber:
              mobileMatch?.orderNumber ||
              statusCandidate?.orderNumber ||
              fullDetailsRef.current?.orderNumber ||
              orderId,
            status:
              statusCandidate?.status ||
              mobileMatch?.status ||
              fullDetailsRef.current?.status ||
              'ORDER_PLACED',
            estimatedPrepMinutes:
              statusCandidate?.estimatedPrepMinutes ??
              mobileMatch?.estimatedPrepMinutes ??
              fullDetailsRef.current?.estimatedPrepMinutes ??
              5,
            createdAt:
              statusCandidate?.createdAt ||
              mobileMatch?.createdAt ||
              fullDetailsRef.current?.createdAt,
            totalAmount:
              mobileMatch?.totalAmount ??
              statusCandidate?.totalAmount ??
              fullDetailsRef.current?.totalAmount,
            totalProtein:
              mobileMatch?.totalProtein ??
              statusCandidate?.totalProtein ??
              fullDetailsRef.current?.totalProtein,
            totalCalories:
              mobileMatch?.totalCalories ??
              statusCandidate?.totalCalories ??
              fullDetailsRef.current?.totalCalories,
            outlet: mergedOutlet,
            items: mergedItems,
          };

          if (mergedItems?.length || mergedOutlet) {
            fullDetailsRef.current = resolvedOrder;
          }
        }

        if (resolvedOrder) {
          orderLoadedRef.current = true;
          setOrder(resolvedOrder);
          setError(null);
          setSecondsRemaining(computeRemainingSeconds(resolvedOrder));

          if (isTerminalStatus(resolvedOrder.status)) {
            stopPolling();
          }
        } else if (!orderLoadedRef.current) {
          setError('Unable to locate live status for this order. Please retry.');
        }
      } catch {
        if (!orderLoadedRef.current) {
          setError('Unable to reach NutriBooth servers. Please check your connection.');
        }
      } finally {
        setIsLoading(false);
        setRefreshing(false);
      }
    },
    [orderId, stopPolling]
  );

  // Initial fetch + 5-second background polling (stops on COMPLETED / CANCELLED)
  useEffect(() => {
    orderLoadedRef.current = false;
    fullDetailsRef.current = null;
    fetchOrderStatus(true);

    pollIntervalRef.current = setInterval(() => {
      fetchOrderStatus(false);
    }, 5000);

    return () => {
      stopPolling();
    };
  }, [fetchOrderStatus, stopPolling]);

  // 1-second countdown display tick while order is actively preparing
  const statusUpper = (order?.status || 'ORDER_PLACED').toUpperCase();
  const isTerminal = isTerminalStatus(statusUpper);
  const isReady = statusUpper === 'READY_FOR_PICKUP';

  useEffect(() => {
    if (isTerminal || isReady || !order) return;
    const timer = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [isTerminal, isReady, order]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchOrderStatus(true);
  }, [fetchOrderStatus]);

  const handleCancelOrder = useCallback(() => {
    if (!order || isCancelling) return;
    Alert.alert(
      'Cancel Order?',
      'Are you sure you want to cancel this order? Any wallet amount used will be refunded immediately.',
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            setIsCancelling(true);
            try {
              const token = await getAuthToken();
              const headers: Record<string, string> = {
                Accept: 'application/json',
                'Content-Type': 'application/json',
              };
              if (token) {
                const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
                if (clean) headers.Authorization = `Bearer ${clean}`;
              }

              const targetId = order.id || orderId;
              const urls = getCandidateApiUrls(
                `/api/orders/${encodeURIComponent(targetId)}/status`
              );
              let cancelled = false;
              let errMsg = 'Unable to cancel this order right now.';

              for (const url of urls) {
                if (!url) continue;
                try {
                  const controller = new AbortController();
                  const timer = setTimeout(() => controller.abort(), 8000);
                  const res = await fetch(url, {
                    method: 'POST',
                    headers,
                    signal: controller.signal,
                    body: JSON.stringify({
                      status: 'CANCELLED',
                      reason: 'Cancelled by customer',
                    }),
                  });
                  clearTimeout(timer);
                  const data = await res.json().catch(() => ({}));
                  if (res.ok && data?.success) {
                    cancelled = true;
                    break;
                  }
                  if (data?.error) errMsg = data.error;
                  if (res.status >= 400 && res.status < 500) break;
                } catch {
                  // Try next candidate URL
                }
              }

              if (cancelled) {
                stopPolling();
                setOrder((prev) => (prev ? { ...prev, status: 'CANCELLED' } : prev));
                useAuthStore.fetchMe?.().catch(() => {});
                Alert.alert('Order Cancelled', 'Your order has been cancelled.');
              } else {
                Alert.alert('Cannot Cancel Order', errMsg);
              }
            } finally {
              setIsCancelling(false);
            }
          },
        },
      ]
    );
  }, [order, orderId, isCancelling, stopPolling]);

  const minutes = Math.floor(secondsRemaining / 60);
  const seconds = secondsRemaining % 60;
  const timeFormatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  const totalDuration = Math.max(60, (Number(order?.estimatedPrepMinutes) || 5) * 60);
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const progress =
    isReady || statusUpper === 'COMPLETED'
      ? 1
      : statusUpper === 'CANCELLED'
      ? 0
      : Math.min(1, Math.max(0, (totalDuration - secondsRemaining) / totalDuration));
  const strokeDashoffset = circumference * (1 - progress);

  const displayKiosk =
    order?.outlet?.name ||
    order?.outlet?.gym?.name ||
    kioskName ||
    'Express Kiosk';
  const displayPin = order?.orderNumber || orderId || '---';

  let statusText = 'ORDER PLACED';
  let statusDesc = `Kitchen display confirmed at ${displayKiosk}`;
  let activeStep = 1;

  if (statusUpper === 'CANCELLED') {
    statusText = 'ORDER CANCELLED';
    statusDesc = 'This order was cancelled. Any wallet amount is refunded.';
    activeStep = 0;
  } else if (statusUpper === 'COMPLETED') {
    statusText = 'PICKED UP';
    statusDesc = `Order collected from ${displayKiosk}. Enjoy your fuel!`;
    activeStep = 4;
  } else if (statusUpper === 'READY_FOR_PICKUP') {
    statusText = 'READY FOR PICKUP';
    statusDesc = `Your fresh order is waiting at ${displayKiosk}!`;
    activeStep = 3;
  } else if (statusUpper === 'PREPARING') {
    statusText = 'PREPARING FRESH';
    statusDesc = 'Kitchen team is freshly preparing your fuel order';
    activeStep = 2;
  } else if (statusUpper === 'CONFIRMED') {
    statusText = 'CONFIRMED';
    statusDesc = `Payment confirmed • Queued at ${displayKiosk}`;
    activeStep = 1;
  }

  const parsedItems = parseOrderItems(order?.items || []);
  const computedProtein =
    order?.totalProtein ??
    Math.round(parsedItems.reduce((sum, i) => sum + i.protein, 0) * 10) / 10;
  const computedCalories =
    order?.totalCalories ??
    Math.round(parsedItems.reduce((sum, i) => sum + i.calories, 0));

  const syncedFlag = Array.isArray(params?.synced) ? params.synced[0] : params?.synced;
  const isDiarySynced =
    syncedFlag === '1' ||
    Boolean(order?.id && lastSyncedOrderId === order.id) ||
    Boolean((order as any)?.diarySynced);
  const [portionMultiplier, setPortionMultiplier] = useState(1);
  const [loggedToTrack, setLoggedToTrack] = useState(false);
  const [loggingToTrack, setLoggingToTrack] = useState(false);
  const [trackMessage, setTrackMessage] = useState<string | null>(null);
  const orderItems = order?.items || [];

  useEffect(() => {
    let active = true;
    setLoggedToTrack(false);
    AsyncStorage.getItem(`@nutribooth/order_logged_${orderId}`).then(value => {
      if (active) setLoggedToTrack(value === '1');
    }).catch(() => {});
    return () => { active = false; };
  }, [orderId]);

  const handleConfirmMealToTrack = useCallback(async () => {
    if (loggedToTrack || loggingToTrack || orderItems.length === 0) return;
    setLoggingToTrack(true);
    setTrackMessage(null);
    try {
      const today = getLocalDateString();
      for (const [index, item] of orderItems.entries()) {
        const qty = Math.max(1, Number(item.quantity ?? 1)) * portionMultiplier;
        const name = item.product?.name || item.name || 'NutriBooth Meal';
        const calories = Math.round(Number(item.product?.calories ?? item.calories ?? 0) * qty);
        const protein = Math.round(Number(item.product?.protein ?? item.protein ?? item.proteinGrams ?? 0) * qty);
        const carbs = Math.round(Number(item.product?.carbs ?? 0) * qty);
        const fat = Math.round(Number(item.product?.fat ?? 0) * qty);
        await apiClient.post(
          '/api/mobile/nutrition/food-log',
          {
            foodName: name,
            mealType: 'LUNCH',
            quantity: qty,
            unit: 'serving',
            calories,
            protein,
            carbs,
            fat,
            date: today,
            clientLogId: `order_${orderId}_${item.id || index}`,
          },
          { suppressNetworkAlert: true }
        );
      }
      await AsyncStorage.setItem(`@nutribooth/order_logged_${orderId}`, '1');
      setLoggedToTrack(true);
      setTrackMessage('Confirmed and added to NutriBooth Track.');
    } catch (err: any) {
      setTrackMessage(err?.message || 'Could not log meal right now.');
    } finally {
      setLoggingToTrack(false);
    }
  }, [loggedToTrack, loggingToTrack, orderItems, orderId, portionMultiplier]);

  const qrPayload = `NUTRIFLEX:${displayPin}|${order?.id || orderId}`;

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.7}
          onPress={() => router.replace('/(order)/orders')}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color="#111111" />
          <Text style={styles.backText}>Orders</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Live Express Tracker</Text>
        <View style={styles.kioskPill}>
          <Text style={styles.kioskPillText} numberOfLines={1}>
            {displayKiosk}
          </Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {isLoading && !order ? (
          <View style={styles.skeletonWrap}>
            <CardSkeleton height={240} />
            <CardSkeleton height={220} />
            <CardSkeleton height={160} />
          </View>
        ) : error && !order ? (
          <StateView
            variant="error"
            title="Could not load order"
            description={error}
            actionLabel="Retry"
            onAction={() => fetchOrderStatus(true)}
          />
        ) : (
          <>
            {/* Countdown Hero Card with Circular SVG Ring */}
            <View style={styles.heroCard}>
              <View style={styles.statusBadgeRow}>
                <View
                  style={[
                    styles.statusBadge,
                    statusUpper === 'CANCELLED'
                      ? styles.statusCancelled
                      : statusUpper === 'READY_FOR_PICKUP' || statusUpper === 'COMPLETED'
                      ? styles.statusReady
                      : statusUpper === 'PREPARING'
                      ? styles.statusPreparing
                      : styles.statusPlaced,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusBadgeText,
                      statusUpper === 'CANCELLED'
                        ? styles.statusCancelledText
                        : statusUpper === 'READY_FOR_PICKUP' || statusUpper === 'COMPLETED'
                        ? styles.statusReadyText
                        : statusUpper === 'PREPARING'
                        ? styles.statusPreparingText
                        : styles.statusPlacedText,
                    ]}
                  >
                    ● {statusText}
                  </Text>
                </View>
                <Text style={styles.kioskCounterText}>
                  {order?.outlet?.address ? 'Express Kiosk' : 'Express Counter'}
                </Text>
              </View>

              {/* SVG Circular Countdown Ring */}
              <View style={styles.ringWrapper}>
                <Svg width={160} height={160} viewBox="0 0 160 160">
                  <Circle
                    cx={80}
                    cy={80}
                    r={radius}
                    stroke="#E5E7E2"
                    strokeWidth={10}
                    fill="none"
                  />
                  <Circle
                    cx={80}
                    cy={80}
                    r={radius}
                    stroke={statusUpper === 'CANCELLED' ? colors.status.error : '#2F7D16'}
                    strokeWidth={10}
                    strokeDasharray={`${circumference} ${circumference}`}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                    fill="none"
                    transform="rotate(-90 80 80)"
                  />
                </Svg>

                <View style={styles.centerReadout}>
                  {statusUpper === 'COMPLETED' ? (
                    <>
                      <CheckCircle2 size={34} color="#2F7D16" />
                      <Text style={styles.timeSubtext}>Picked up</Text>
                    </>
                  ) : statusUpper === 'CANCELLED' ? (
                    <>
                      <XCircle size={34} color={colors.status.error} />
                      <Text style={[styles.timeSubtext, { color: colors.status.error }]}>
                        Cancelled
                      </Text>
                    </>
                  ) : isReady ? (
                    <>
                      <Text style={[styles.timeText, { color: '#2F7D16', fontSize: 22 }]}>
                        READY
                      </Text>
                      <Text style={styles.timeSubtext}>at counter</Text>
                    </>
                  ) : (
                    <>
                      <Text style={styles.timeText}>{timeFormatted}</Text>
                      <Text style={styles.timeSubtext}>est. remaining</Text>
                    </>
                  )}
                </View>
              </View>

              <Text style={styles.statusDescription}>{statusDesc}</Text>
              <Text style={styles.pickupLocationSub}>
                📍 {order?.outlet?.address || displayKiosk}
              </Text>
            </View>

            {/* Counter Pickup Ticket Card */}
            <View style={styles.ticketCard}>
              <View style={styles.ticketHeader}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.ticketLabel}>COUNTER PICKUP TICKET</Text>
                  <Text style={styles.kioskTitle} numberOfLines={1}>
                    {displayKiosk}
                  </Text>
                </View>
                <View style={styles.ticketPinPill}>
                  <Text style={styles.pinLabel}>PIN</Text>
                </View>
              </View>

              <View style={styles.pinSection}>
                <Text accessibilityLabel={`Pickup PIN ${String(displayPin).split("").join(" ")}`} style={styles.pinNumber}>#{displayPin}</Text>
                <Text style={styles.pinInstruction}>
                  Show this PIN or scan QR code at pickup counter
                </Text>
              </View>

              <View style={styles.qrContainer}>
                <QrCodeSvg
                  value={qrPayload}
                  size={136}
                  fgColor="#2F7D16"
                  bgColor="#FFFFFF"
                />
              </View>

              {!isDiarySynced && !loggedToTrack && statusUpper !== 'CANCELLED' && orderItems.length > 0 && (
              <View style={styles.confirmTrackInner}>
                <Text style={styles.confirmTrackTitle}>
                  Confirm Consumed Meal to Track
                </Text>
                <Text style={styles.confirmTrackSub}>
                  Choose portion consumed before adding to your daily log:
                </Text>
                <View style={styles.portionRow}>
                  {[0.5, 1, 1.5, 2].map((mult) => {
                    const active = portionMultiplier === mult;
                    return (
                      <TouchableOpacity
                        key={mult}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        onPress={() => setPortionMultiplier(mult)}
                        style={[
                          styles.portionChip,
                          active && styles.portionChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.portionChipText,
                            active && styles.portionChipTextActive,
                          ]}
                        >
                          {mult}x
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TouchableOpacity
                  activeOpacity={0.85}
                  accessibilityRole="button"
                    disabled={loggingToTrack}
                  onPress={handleConfirmMealToTrack}
                  style={styles.confirmLogBtn}
                >
                  {loggingToTrack ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.confirmLogBtnText}>
                      Confirm &amp; Log to Track
                    </Text>
                  )}
                </TouchableOpacity>
                {trackMessage ? (
                  <Text style={styles.confirmTrackSub}>{trackMessage}</Text>
                ) : null}
              </View>
              )}
              {(isDiarySynced || loggedToTrack) && (
                <View style={styles.autoLogBadge}>
                  <CheckCircle2 size={16} color="#2F7D16" />
                  <Text style={styles.autoLogBadgeText}>
                    Synced to Health Diary
                  </Text>
                </View>
              )}
            </View>

            {/* 3-Step Kitchen Progress Stepper */}
            {statusUpper !== 'CANCELLED' && (
              <View style={styles.stepperCard}>
                <Text style={styles.stepperCardTitle}>Kitchen Live Status</Text>

                {/* Step 1 */}
                <View style={styles.stepItem}>
                  <View style={styles.stepLeft}>
                    <View
                      style={[
                        styles.stepDot,
                        activeStep >= 1 ? styles.stepDotDone : styles.stepDotPending,
                      ]}
                    >
                      <Check size={14} color="#FFFFFF" />
                    </View>
                    <View
                      style={[
                        styles.stepLine,
                        activeStep >= 2 ? styles.stepLineDone : styles.stepLinePending,
                      ]}
                    />
                  </View>
                  <View style={styles.stepContent}>
                    <Text
                      style={[
                        styles.stepTitle,
                        activeStep >= 1 && styles.stepTitleActive,
                      ]}
                    >
                      1. Order Received
                    </Text>
                    <Text style={styles.stepSub}>
                      Kiosk kitchen display confirmed • #{displayPin}
                    </Text>
                  </View>
                </View>

                {/* Step 2 */}
                <View style={styles.stepItem}>
                  <View style={styles.stepLeft}>
                    <View
                      style={[
                        styles.stepDot,
                        activeStep >= 2
                          ? activeStep === 2
                            ? styles.stepDotActive
                            : styles.stepDotDone
                          : styles.stepDotPending,
                      ]}
                    >
                      {activeStep > 2 ? (
                        <Check size={14} color="#FFFFFF" />
                      ) : (
                        <Utensils size={13} color="#FFFFFF" />
                      )}
                    </View>
                    <View
                      style={[
                        styles.stepLine,
                        activeStep >= 3 ? styles.stepLineDone : styles.stepLinePending,
                      ]}
                    />
                  </View>
                  <View style={styles.stepContent}>
                    <Text
                      style={[
                        styles.stepTitle,
                        activeStep >= 2 && styles.stepTitleActive,
                      ]}
                    >
                      2. Preparing Fresh
                    </Text>
                    <Text style={styles.stepSub}>
                      Freshly preparing your order at {displayKiosk}
                    </Text>
                  </View>
                </View>

                {/* Step 3 */}
                <View style={styles.stepItemLast}>
                  <View style={styles.stepLeft}>
                    <View
                      style={[
                        styles.stepDot,
                        activeStep >= 3 ? styles.stepDotDone : styles.stepDotPending,
                      ]}
                    >
                      <Check size={14} color={activeStep >= 3 ? '#FFFFFF' : '#606D7B'} />
                    </View>
                  </View>
                  <View style={styles.stepContent}>
                    <Text
                      style={[
                        styles.stepTitle,
                        activeStep >= 3 && styles.stepTitleActive,
                      ]}
                    >
                      3. Ready at Express Counter
                    </Text>
                    <Text style={styles.stepSub}>
                      {statusUpper === 'COMPLETED'
                        ? 'Order collected — enjoy your meal!'
                        : `Collect at ${displayKiosk}`}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* Order Details & Health Integration Summary */}
            <View style={styles.orderSummaryCard}>
              <Text style={styles.summaryTitle}>Meal Nutrition Breakdown</Text>

              {parsedItems.length > 0 ? (
                parsedItems.map((item) => (
                  <View key={item.id} style={styles.summaryItemRow}>
                    <Text style={styles.summaryItemName}>
                      {item.quantity}x {item.name}
                    </Text>
                    <Text style={styles.summaryItemMacro}>
                      {item.protein}g P • {item.calories} kcal
                    </Text>
                  </View>
                ))
              ) : (
                <View style={styles.summaryItemRow}>
                  <Text style={styles.summaryItemName}>NutriBooth Fuel Order</Text>
                  <Text style={styles.summaryItemMacro}>
                    {computedProtein}g P • {computedCalories} kcal
                  </Text>
                </View>
              )}

              <View style={styles.summaryDivider} />

              <View style={styles.summaryTotalRow}>
                <Text style={styles.summaryTotalLabel}>Total Fuel Macros</Text>
                <Text style={styles.summaryTotalValue}>
                  {computedProtein}g Protein • {computedCalories} kcal
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.8}
                onPress={() => router.push('/(tabs)/track')}
                style={styles.diaryLinkBtn}
              >
                <Sparkles size={16} color="#2F7D16" />
                <Text style={styles.diaryLinkText}>View in Health Diary</Text>
                <ChevronRight size={16} color="#2F7D16" />
              </TouchableOpacity>
            </View>

            {statusUpper === 'ORDER_PLACED' && order && (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: isCancelling }}
                activeOpacity={0.85}
                onPress={handleCancelOrder}
                disabled={isCancelling}
                style={[styles.cancelOrderBtn, isCancelling && { opacity: 0.65 }]}
              >
                {isCancelling ? (
                  <ActivityIndicator size="small" color="#DC2626" />
                ) : (
                  <XCircle size={16} color="#DC2626" />
                )}
                <Text style={styles.cancelOrderText}>
                  {isCancelling ? 'Cancelling Order...' : 'Cancel Order'}
                </Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      {/* Bottom Sticky Action */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.85}
          onPress={() => router.replace('/(order)')}
          style={styles.doneButton}
        >
          <Text style={styles.doneButtonText}>Back to Fuel Menu</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  confirmTrackInner: {
    backgroundColor: '#EFF5EA',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  confirmTrackTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#18251E',
  },
  confirmTrackSub: {
    fontSize: 12,
    color: '#526653',
  },
  portionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  portionChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E1E8DC',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  portionChipActive: {
    backgroundColor: '#174A33',
    borderColor: '#174A33',
  },
  portionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#18251E',
  },
  portionChipTextActive: {
    color: '#FFFFFF',
  },
  confirmLogBtn: {
    backgroundColor: '#174A33',
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: 'center',
  },
  confirmLogBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  header: {
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7E2',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111111',
  },
  headerTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#111111',
  },
  kioskPill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    maxWidth: 110,
  },
  kioskPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2F7D16',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 90,
  },
  skeletonWrap: {
    gap: 14,
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
      default: {},
    }),
  },
  statusBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 14,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  statusPlaced: {
    backgroundColor: '#EBF4FF',
  },
  statusPlacedText: {
    color: '#1E40AF',
    fontSize: 11,
    fontWeight: '800',
  },
  statusPreparing: {
    backgroundColor: '#FEF3C7',
  },
  statusPreparingText: {
    color: '#B45309',
    fontSize: 11,
    fontWeight: '800',
  },
  statusReady: {
    backgroundColor: '#ECFDF5',
  },
  statusReadyText: {
    color: '#065F46',
    fontSize: 11,
    fontWeight: '800',
  },
  statusCancelled: {
    backgroundColor: '#FEF2F2',
  },
  statusCancelledText: {
    color: '#DC2626',
    fontSize: 11,
    fontWeight: '800',
  },
  kioskCounterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6B7280',
  },
  ringWrapper: {
    position: 'relative',
    width: 160,
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  centerReadout: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeText: {
    fontSize: 28,
    fontWeight: '900',
    color: '#111111',
    letterSpacing: 0.5,
  },
  timeSubtext: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
    marginTop: 2,
  },
  statusDescription: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
    textAlign: 'center',
    marginTop: 8,
  },
  pickupLocationSub: {
    fontSize: 11.5,
    color: '#4B5563',
    textAlign: 'center',
    marginTop: 4,
  },
  ticketCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#2F7D16',
    marginBottom: 16,
    alignItems: 'center',
  },
  ticketHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    paddingBottom: 10,
  },
  ticketLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#2F7D16',
    letterSpacing: 0.5,
  },
  kioskTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#111111',
    marginTop: 2,
  },
  ticketPinPill: {
    backgroundColor: '#2F7D16',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  pinLabel: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  pinSection: {
    alignItems: 'center',
    marginVertical: 14,
  },
  pinNumber: {
    fontSize: 28,
    fontWeight: '900',
    color: '#2F7D16',
    letterSpacing: 1.5,
    textAlign: 'center',
  },
  pinInstruction: {
    fontSize: 11.5,
    color: '#6B7280',
    marginTop: 4,
    textAlign: 'center',
  },
  qrContainer: {
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 14,
  },
  autoLogBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  autoLogBadgeText: {
    color: '#2F7D16',
    fontSize: 12,
    fontWeight: '700',
  },
  stepperCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 16,
  },
  stepperCardTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 14,
  },
  stepItem: {
    flexDirection: 'row',
    minHeight: 52,
  },
  stepItemLast: {
    flexDirection: 'row',
  },
  stepLeft: {
    alignItems: 'center',
    width: 28,
    marginRight: 12,
  },
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: {
    backgroundColor: '#2F7D16',
  },
  stepDotActive: {
    backgroundColor: '#F59E0B',
  },
  stepDotPending: {
    backgroundColor: '#E5E7E2',
  },
  stepLine: {
    width: 2,
    flex: 1,
    marginVertical: 4,
  },
  stepLineDone: {
    backgroundColor: '#2F7D16',
  },
  stepLinePending: {
    backgroundColor: '#E5E7E2',
  },
  stepContent: {
    flex: 1,
    paddingTop: 1,
  },
  stepTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6B7280',
  },
  stepTitleActive: {
    color: '#111111',
    fontWeight: '800',
  },
  stepSub: {
    fontSize: 11,
    color: '#606D7B',
    marginTop: 2,
  },
  orderSummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 16,
  },
  summaryTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 10,
  },
  summaryItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  summaryItemName: {
    fontSize: 12,
    color: '#374151',
    flex: 1,
    paddingRight: 8,
  },
  summaryItemMacro: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2F7D16',
  },
  summaryDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 8,
  },
  summaryTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  summaryTotalLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#111111',
  },
  summaryTotalValue: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#2F7D16',
  },
  diaryLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 12,
    gap: 6,
  },
  diaryLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2F7D16',
    flex: 1,
  },
  cancelOrderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingVertical: 12,
    marginBottom: 16,
  },
  cancelOrderText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  bottomBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7E2',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  doneButton: {
    backgroundColor: '#2F7D16',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
