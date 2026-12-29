import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Platform,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  Clock,
  CheckCircle2,
  ChevronRight,
  RotateCcw,
  Sparkles,
} from 'lucide-react-native';
import { useCartStore } from '../../src/store/cartStore';
import { useAuthStore } from '../../src/store/useAuthStore';
import { ApiError } from '../../src/services/apiClient';
import { apiRequestWithFallback } from '../../src/services/trackApi';
import { API_BASE_URL } from '../../src/config/api';
import { CardSkeleton, StateView } from '../../src/components/ui';
import { colors } from '../../src/theme/colors';

interface ParsedItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  calories: number;
  prepTimeMinutes: number;
  isVeg: boolean;
  imageUrl: string;
}

interface RawOrder {
  id: string;
  orderNumber: string;
  status: string;
  subtotal?: number;
  discount?: number;
  totalAmount: number;
  totalProtein?: number;
  totalCalories?: number;
  paymentStatus?: string;
  estimatedPrepMinutes?: number;
  createdAt: string;
  outlet?: {
    id?: string;
    name?: string;
    gym?: {
      name?: string;
    };
  };
  items?: any[];
}

const DEFAULT_FOOD_IMAGE =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=400&q=80';

function resolveImage(url?: string | null): string {
  if (!url || typeof url !== 'string' || !url.trim()) return DEFAULT_FOOD_IMAGE;
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/')) return `${API_BASE_URL.replace(/\/+$/, '')}${trimmed}`;
  return DEFAULT_FOOD_IMAGE;
}

function parseOrderItems(items: any[] = []): ParsedItem[] {
  return items.map((item, idx) => {
    let meta: any = null;
    if (typeof item.productJson === 'string') {
      try {
        meta = JSON.parse(item.productJson);
      } catch {
        meta = null;
      }
    }

    const name = item.product?.name || meta?.name || item.name || 'Fuel Item';
    const price =
      item.priceAtPurchase ?? item.product?.price ?? meta?.price ?? item.price ?? 199;
    const quantity = item.quantity || 1;
    const proteinGrams =
      item.product?.protein ?? meta?.protein ?? item.proteinGrams ?? 0;
    const carbsGrams =
      item.product?.carbs ?? meta?.carbs ?? item.carbsGrams ?? 0;
    const fatsGrams =
      item.product?.fats ?? meta?.fats ?? item.fatsGrams ?? 0;
    const calories =
      item.product?.calories ?? meta?.calories ?? item.calories ?? 0;
    const prepTimeMinutes = item.product?.preparationTimeMinutes ?? 5;
    const isVeg = item.product?.isVeg ?? (meta?.isVeg ?? true);
    const imageUrl = resolveImage(
      item.product?.imageUrl || meta?.imageUrl || item.imageUrl
    );

    return {
      id: item.productId || item.product?.id || `item-${idx}`,
      name,
      quantity,
      price,
      proteinGrams,
      carbsGrams,
      fatsGrams,
      calories,
      prepTimeMinutes,
      isVeg,
      imageUrl,
    };
  });
}

function formatOrderDate(dateInput?: string | Date): string {
  if (!dateInput) return 'Recently';
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);

    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      d.getDate() === yesterday.getDate() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getFullYear() === yesterday.getFullYear();

    const timeStr = d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

    if (isToday) return `Today, ${timeStr}`;
    if (isYesterday) return `Yesterday, ${timeStr}`;

    return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${timeStr}`;
  } catch {
    return 'Recently';
  }
}

export default function OrdersScreen() {
  const router = useRouter();
  const { addItem, kioskName } = useCartStore();
  const { user, isAuthenticated } = useAuthStore();
  const isAuthed = Boolean(isAuthenticated && user && !user.isGuest);

  const [orders, setOrders] = useState<RawOrder[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    if (!isAuthed) {
      setOrders([]);
      setError(null);
      setIsLoading(false);
      setRefreshing(false);
      return;
    }

    setError(null);
    try {
      const res = await apiRequestWithFallback<{ orders?: RawOrder[] }>(
        '/api/mobile/orders',
        { method: 'GET', requireToken: true, suppressNetworkAlert: true }
      );
      if (!res) {
        setOrders([]);
        return;
      }
      const payload = res.data ?? res;
      const list = Array.isArray((payload as any)?.orders)
        ? (payload as any).orders
        : Array.isArray(payload)
        ? payload
        : [];
      setOrders(list);
    } catch (err: any) {
      if (err instanceof ApiError && err.isUnauthorized) {
        setOrders([]);
        return;
      }
      setError(err?.message || 'Unable to load your orders right now.');
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [isAuthed]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    setIsLoading(true);
    fetchOrders();
  }, [fetchOrders]);

  const handleReorder = (items: ParsedItem[]) => {
    if (!items || items.length === 0) return;
    for (const item of items) {
      addItem({
        id: item.id,
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        proteinGrams: item.proteinGrams,
        carbsGrams: item.carbsGrams,
        fatsGrams: item.fatsGrams,
        calories: item.calories,
        prepTimeMinutes: item.prepTimeMinutes,
        isVeg: item.isVeg,
        imageUrl: item.imageUrl,
      });
    }
    router.push('/cart');
  };

  const isActiveStatus = (status: string) => {
    const s = (status || '').toUpperCase();
    return (
      s === 'ORDER_PLACED' ||
      s === 'CONFIRMED' ||
      s === 'PREPARING' ||
      s === 'READY_FOR_PICKUP' ||
      s === 'PENDING'
    );
  };

  const activeOrders = orders.filter((o) => isActiveStatus(o.status));
  const pastOrders = orders.filter((o) => !isActiveStatus(o.status));

  return (
    <View style={styles.container}>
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
        {/* Screen Header */}
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>Your Fuel Orders</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Refresh orders"
              activeOpacity={0.7}
              onPress={() => {
                setIsLoading(true);
                fetchOrders();
              }}
              style={styles.refreshButton}
            >
              <RotateCcw size={14} color={colors.primary} />
            </TouchableOpacity>
          </View>
          <Text style={styles.subtitle}>
            Live express pickup tracker & one-tap gym reorders
          </Text>
        </View>

        {!isAuthed ? (
          <StateView
            variant="empty"
            title="Sign in to view your orders"
            description="Track live kitchen prep status, pickup PINs, and reorder your favorite gym meals."
            actionLabel="Sign In"
            onAction={() => router.push('/auth/login')}
          />
        ) : isLoading && !refreshing ? (
          <View style={styles.skeletonList}>
            <CardSkeleton height={150} />
            <CardSkeleton height={130} />
            <CardSkeleton height={130} />
          </View>
        ) : error ? (
          <StateView
            variant="error"
            title="Could not load orders"
            description={error}
            actionLabel="Retry"
            onAction={() => {
              setIsLoading(true);
              fetchOrders();
            }}
          />
        ) : orders.length === 0 ? (
          <StateView
            variant="empty"
            title="No orders yet"
            description="Grab a fresh high-protein meal ready in 5 mins."
            actionLabel="Browse Menu"
            onAction={() => router.push('/(order)')}
          />
        ) : (
          <>
            {/* Active Live Orders */}
            {activeOrders.length > 0 && (
              <View style={styles.activeSection}>
                <Text style={styles.sectionHeading}>ACTIVE ORDER</Text>
                {activeOrders.map((order) => {
                  const items = parseOrderItems(order.items);
                  const itemsSummary =
                    items.length > 0
                      ? items.map((i) => `${i.quantity}x ${i.name}`).join(' + ')
                      : 'NutriBooth Fuel Meal';
                  const orderKiosk =
                    order.outlet?.name ||
                    order.outlet?.gym?.name ||
                    kioskName ||
                    'Express Kiosk';
                  const statusUpper = (order.status || '').toUpperCase();
                  const statusLabel =
                    statusUpper === 'READY_FOR_PICKUP'
                      ? '● READY FOR PICKUP'
                      : statusUpper === 'PREPARING'
                      ? '● PREPARING'
                      : statusUpper === 'CONFIRMED'
                      ? '● CONFIRMED'
                      : '● ORDER PLACED';

                  const protein =
                    order.totalProtein ||
                    items.reduce((s, i) => s + i.proteinGrams * i.quantity, 0);
                  const calories =
                    order.totalCalories ||
                    items.reduce((s, i) => s + i.calories * i.quantity, 0);

                  return (
                    <View key={order.id} style={styles.activeCard}>
                      <View style={styles.activeBadgeRow}>
                        <View
                          style={[
                            styles.preparingBadge,
                            statusUpper === 'READY_FOR_PICKUP' &&
                              styles.readyBadge,
                          ]}
                        >
                          <Text
                            style={[
                              styles.preparingBadgeText,
                              statusUpper === 'READY_FOR_PICKUP' &&
                                styles.readyBadgeText,
                            ]}
                          >
                            {statusLabel}
                          </Text>
                        </View>
                        <Text style={styles.activePin}>
                          PIN #{order.orderNumber}
                        </Text>
                      </View>

                      <Text style={styles.activeItemsTitle} numberOfLines={2}>
                        {itemsSummary}
                      </Text>

                      <View style={styles.etaRow}>
                        <Clock size={14} color={colors.primary} />
                        <Text style={styles.etaText} numberOfLines={1}>
                          Ready in ~{order.estimatedPrepMinutes || 5} mins at{' '}
                          {orderKiosk}
                        </Text>
                      </View>

                      <View style={styles.activeMacroRow}>
                        <Sparkles size={14} color={colors.primary} />
                        <Text style={styles.activeMacroText}>
                          {protein}g Protein • {calories} kcal
                        </Text>
                      </View>

                      <TouchableOpacity
                        accessibilityRole="button"
                        activeOpacity={0.88}
                        onPress={() => router.push(`/orders/${order.id}`)}
                        style={styles.trackButton}
                      >
                        <Text style={styles.trackButtonText}>
                          Track Live Order
                        </Text>
                        <ChevronRight size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Past Orders Section */}
            {pastOrders.length > 0 && (
              <View style={styles.pastSection}>
                <Text style={styles.sectionHeading}>PAST ORDERS</Text>
                {pastOrders.map((order) => {
                  const items = parseOrderItems(order.items);
                  const itemsSummary =
                    items.length > 0
                      ? items.map((i) => `${i.quantity}x ${i.name}`).join(', ')
                      : 'NutriBooth Fuel Meal';
                  const orderKiosk =
                    order.outlet?.name ||
                    order.outlet?.gym?.name ||
                    kioskName ||
                    'Express Kiosk';
                  const dateStr = formatOrderDate(order.createdAt);
                  const protein =
                    order.totalProtein ||
                    items.reduce((s, i) => s + i.proteinGrams * i.quantity, 0);
                  const calories =
                    order.totalCalories ||
                    items.reduce((s, i) => s + i.calories * i.quantity, 0);
                  const statusUpper = (order.status || '').toUpperCase();
                  const isCancelled = statusUpper === 'CANCELLED';

                  return (
                    <View key={order.id} style={styles.pastCard}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        activeOpacity={0.85}
                        onPress={() => router.push(`/orders/${order.id}`)}
                      >
                        <View style={styles.pastCardHeader}>
                          <View>
                            <Text style={styles.orderNumberText}>
                              #{order.orderNumber}
                            </Text>
                            <Text style={styles.orderDateText}>{dateStr}</Text>
                          </View>
                          <View
                            style={[
                              styles.completedBadge,
                              isCancelled && styles.cancelledBadge,
                            ]}
                          >
                            <CheckCircle2
                              size={12}
                              color={isCancelled ? '#DC2626' : '#059669'}
                            />
                            <Text
                              style={[
                                styles.completedBadgeText,
                                isCancelled && styles.cancelledBadgeText,
                              ]}
                            >
                              {isCancelled ? 'CANCELLED' : 'PICKED UP'}
                            </Text>
                          </View>
                        </View>

                        <Text style={styles.pastItemsText} numberOfLines={2}>
                          {itemsSummary}
                        </Text>

                        <View style={styles.pastMetaRow}>
                          <Text style={styles.pastPriceText}>
                            ₹{order.totalAmount}
                          </Text>
                          <Text style={styles.pastMacroText}>
                            {protein}g Protein • {calories} kcal
                          </Text>
                        </View>
                      </TouchableOpacity>

                      <View style={styles.pastCardFooter}>
                        <Text style={styles.pastKioskText} numberOfLines={1}>
                          {orderKiosk}
                        </Text>
                        <TouchableOpacity
                          accessibilityRole="button"
                          activeOpacity={0.8}
                          onPress={(e?: any) => {
                            e?.stopPropagation?.();
                            handleReorder(items);
                          }}
                          style={styles.reorderBtn}
                        >
                          <RotateCcw size={13} color="#FFFFFF" />
                          <Text style={styles.reorderBtnText}>
                            1-Tap Reorder
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#111111',
  },
  refreshButton: {
    padding: 6,
    backgroundColor: '#EAF4E3',
    borderRadius: 8,
  },
  subtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  skeletonList: {
    gap: 12,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6B7280',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  activeSection: {
    marginBottom: 20,
  },
  activeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#2F7D16',
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#2F7D16',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.08,
        shadowRadius: 8,
      },
      android: {
        elevation: 3,
      },
      default: {},
    }),
  },
  activeBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  preparingBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  preparingBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#B45309',
  },
  readyBadge: {
    backgroundColor: '#ECFDF5',
  },
  readyBadgeText: {
    color: '#065F46',
  },
  activePin: {
    fontSize: 14,
    fontWeight: '800',
    color: '#2F7D16',
  },
  activeItemsTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 6,
  },
  etaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  etaText: {
    fontSize: 12,
    color: '#374151',
    fontWeight: '600',
    flexShrink: 1,
  },
  activeMacroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 12,
  },
  activeMacroText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#2F7D16',
  },
  trackButton: {
    backgroundColor: '#2F7D16',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trackButtonText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  pastSection: {},
  pastCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 12,
  },
  pastCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  orderNumberText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#111111',
  },
  orderDateText: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: 1,
  },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  cancelledBadge: {
    backgroundColor: '#FEF2F2',
  },
  completedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#065F46',
  },
  cancelledBadgeText: {
    color: '#DC2626',
  },
  pastItemsText: {
    fontSize: 13,
    color: '#374151',
    fontWeight: '600',
    marginBottom: 6,
  },
  pastMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  pastPriceText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#111111',
  },
  pastMacroText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2F7D16',
  },
  pastCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
    gap: 8,
  },
  pastKioskText: {
    fontSize: 11,
    color: '#6B7280',
    flex: 1,
  },
  reorderBtn: {
    backgroundColor: '#2F7D16',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  reorderBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
});
