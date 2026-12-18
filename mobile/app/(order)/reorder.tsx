import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { RotateCcw } from 'lucide-react-native';
import { colors } from '../../src/theme/colors';
import { typography } from '../../src/theme/typography';
import { spacing } from '../../src/theme/spacing';
import { radii } from '../../src/theme/radii';
import { useCartStore } from '../../src/store/cartStore';
import { useAuthStore } from '../../src/store/authStore';
import { apiClient, ApiError } from '../../src/services/apiClient';
import { getCandidateApiUrls, API_BASE_URL } from '../../src/config/api';
import { CardSkeleton, StateView } from '../../src/components/ui';

interface ParsedItem {
  id: string;
  name: string;
  quantity: number;
  price: number;
  proteinGrams: number;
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

interface ReorderFavoriteItem {
  id: string;
  name: string;
  price: number;
  proteinGrams: number;
  calories: number;
  prepTimeMinutes: number;
  isVeg: boolean;
  imageUrl: string;
  lastOrderedDate: string;
  lastOrderedKiosk: string;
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

    return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  } catch {
    return 'Recently';
  }
}

export default function ReorderScreen() {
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
      const mobileOrderUrls = getCandidateApiUrls('/api/mobile/orders');
      let fetched: RawOrder[] = [];
      let success = false;
      let lastErrorMessage = 'Could not load your past favorites.';

      for (const url of mobileOrderUrls) {
        if (!url) continue;
        try {
          const res = await apiClient.get<{ orders?: RawOrder[] }>(url, {
            suppressNetworkAlert: true,
          });
          const payload = res.data ?? res;
          const list = Array.isArray((payload as any)?.orders)
            ? (payload as any).orders
            : Array.isArray(payload)
            ? payload
            : [];
          fetched = list;
          success = true;
          break;
        } catch (err: any) {
          if (err instanceof ApiError && err.isUnauthorized) {
            setOrders([]);
            return;
          }
          lastErrorMessage = err?.message || lastErrorMessage;
        }
      }

      if (!success) {
        setError(lastErrorMessage);
      } else {
        setOrders(fetched);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load past favorites.');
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

  const handleReorderItem = (item: ReorderFavoriteItem) => {
    addItem({
      id: item.id,
      name: item.name,
      price: item.price,
      proteinGrams: item.proteinGrams,
      calories: item.calories,
      prepTimeMinutes: item.prepTimeMinutes,
      isVeg: item.isVeg,
      imageUrl: item.imageUrl,
    });
    router.push('/cart');
  };

  // Derive unique past ordered items for quick 1-tap reordering
  const itemMap = new Map<string, ReorderFavoriteItem>();
  for (const order of orders) {
    const kiosk =
      order.outlet?.name ||
      order.outlet?.gym?.name ||
      kioskName ||
      'Express Kiosk';
    const dateFormatted = formatOrderDate(order.createdAt);
    const parsedItems = parseOrderItems(order.items);

    for (const item of parsedItems) {
      const key = item.id || item.name;
      if (!itemMap.has(key)) {
        itemMap.set(key, {
          id: item.id,
          name: item.name,
          price: item.price,
          proteinGrams: item.proteinGrams,
          calories: item.calories,
          prepTimeMinutes: item.prepTimeMinutes,
          isVeg: item.isVeg,
          imageUrl: item.imageUrl,
          lastOrderedDate: dateFormatted,
          lastOrderedKiosk: kiosk,
        });
      }
    }
  }

  const favoriteItems = Array.from(itemMap.values());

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
        <View style={styles.titleRow}>
          <Text style={styles.title}>Past Favorites & Quick Reorder</Text>
          <TouchableOpacity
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
          One-tap reorder your gym recovery fuel
        </Text>

        {!isAuthed ? (
          <StateView
            variant="empty"
            title="Sign in to reorder favorites"
            description="Sign in to quickly reorder meals from your previous gym pickups."
            actionLabel="Sign In"
            onAction={() => router.push('/auth/login')}
          />
        ) : isLoading && !refreshing ? (
          <View style={styles.cardsList}>
            <CardSkeleton height={116} />
            <CardSkeleton height={116} />
            <CardSkeleton height={116} />
          </View>
        ) : error ? (
          <StateView
            variant="error"
            title="Could not load favorites"
            description={error}
            actionLabel="Retry"
            onAction={() => {
              setIsLoading(true);
              fetchOrders();
            }}
          />
        ) : orders.length === 0 || favoriteItems.length === 0 ? (
          <StateView
            variant="empty"
            title="No orders yet"
            description="Grab a fresh high-protein meal ready in 5 mins."
            actionLabel="Browse Menu"
            onAction={() => router.push('/(order)')}
          />
        ) : (
          <View style={styles.cardsList}>
            {favoriteItems.map((item) => (
              <View key={item.id} style={styles.card}>
                <View style={styles.orderInfo}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  <Text style={styles.kioskText}>
                    Ordered {item.lastOrderedDate} at {item.lastOrderedKiosk}
                  </Text>
                  <Text style={styles.macroText}>
                    {item.proteinGrams}g protein • {item.calories} kcal
                  </Text>
                </View>

                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => handleReorderItem(item)}
                  style={styles.reorderButton}
                >
                  <Text style={styles.reorderButtonText}>
                    Reorder ₹{item.price}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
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
    padding: spacing.lg,
    paddingBottom: 40,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: typography.sizes.xl,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  refreshButton: {
    padding: 6,
    backgroundColor: '#EAF4E3',
    borderRadius: 8,
  },
  subtitle: {
    fontSize: typography.sizes.xs,
    color: colors.text.muted,
    marginTop: 4,
    marginBottom: spacing.lg,
  },
  cardsList: {
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  orderInfo: {
    marginBottom: spacing.md,
  },
  itemName: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.text.primary,
  },
  kioskText: {
    fontSize: typography.sizes.xs,
    color: colors.text.secondary,
    marginTop: 2,
  },
  macroText: {
    fontSize: typography.sizes.xs,
    color: colors.macros.protein,
    fontWeight: typography.weights.semiBold,
    marginTop: 4,
  },
  reorderButton: {
    backgroundColor: colors.brandGreen,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: spacing.touchTargetMin,
  },
  reorderButtonText: {
    color: colors.text.inverse,
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
  },
});
