import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  StyleSheet,
  Platform,
  RefreshControl,
  Image,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Search, Sparkles, X, Clock } from 'lucide-react-native';
import Svg, { Polygon } from 'react-native-svg';
import { ProductCard } from '../../src/components/ProductCard';
import { QuickReorderStrip, QuickReorderItem } from '../../src/components/QuickReorderStrip';
import { FloatingCartBar } from '../../src/components/FloatingCartBar';
import { FuelPointsBanner } from '../../src/components/rewards/FuelPointsBanner';
import { AppCard, CardSkeleton, Skeleton, StateView } from '../../src/components/ui';
import { useCartStore } from '../../src/store/cartStore';
import { useAuthStore } from '../../src/store/useAuthStore';
import { getAuthToken } from '../../src/services/apiClient';
import { getCandidateApiUrls, API_BASE_URL } from '../../src/config/api';
import { colors } from '../../src/theme/colors';

interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
}

interface MenuItem {
  id: string;
  name: string;
  isVeg: boolean;
  rating: number;
  prepTimeMinutes: number;
  proteinGrams: number;
  carbsGrams: number;
  fatsGrams: number;
  calories: number;
  totalSugar?: number | null;
  addedSugar?: number | null;
  price: number;
  description: string;
  imageUrl: string;
  categoryId?: string | null;
  categorySlug?: string | null;
  categoryName?: string | null;
  isFeatured?: boolean;
  isPopular?: boolean;
  ingredients?: string[];
  dietGoals?: string[];
}

interface RecommendationEntry {
  product: MenuItem;
  primaryReason: string;
  isPersonalized: boolean;
}

const DEFAULT_FOOD_IMAGE =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=400&q=80';

const QUICK_CHIPS = [
  '⚡ Under 5 Mins',
  'High Protein 30g+',
  'Under ₹199',
] as const;

function resolveProductImageUrl(url?: string | null, baseUrl: string = API_BASE_URL): string {
  if (!url || typeof url !== 'string' || !url.trim()) return DEFAULT_FOOD_IMAGE;
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `${baseUrl.replace(/\/+$/, '')}${trimmed}`;
  }
  return DEFAULT_FOOD_IMAGE;
}

function toTitleCase(input: string): string {
  return input
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function normalizeProduct(raw: any, baseUrl: string = API_BASE_URL): MenuItem {
  const rawIngredients = Array.isArray(raw.ingredients)
    ? raw.ingredients
        .map((ing: any) =>
          typeof ing === 'string'
            ? ing
            : ing?.ingredient?.name || ing?.name || ''
        )
        .filter((name: string) => name && !/\b(bottle|packaging|container)\b/i.test(name))
    : [];
  const rawDietGoals = Array.isArray(raw.dietGoals)
    ? raw.dietGoals
        .map((dg: any) => (typeof dg === 'string' ? dg : dg?.goal || ''))
        .filter(Boolean)
    : [];

  return {
    id: String(raw.id),
    name: raw.name || 'NutriBooth Fuel Item',
    isVeg: Boolean(raw.isVeg ?? true),
    rating: typeof raw.rating === 'number' ? raw.rating : raw.isFeatured ? 4.9 : 4.8,
    prepTimeMinutes: Number(raw.preparationTimeMinutes ?? raw.prepTimeMinutes) || 5,
    proteinGrams: Number(raw.protein ?? raw.proteinGrams) || 0,
    carbsGrams: Number(raw.carbs ?? raw.carbohydrates ?? raw.carbsGrams) || 0,
    fatsGrams: Number(raw.fats ?? raw.fat ?? raw.fatsGrams) || 0,
    calories: Number(raw.calories) || 0,
    totalSugar: typeof raw.totalSugar === 'number' ? raw.totalSugar : null,
    addedSugar: typeof raw.addedSugar === 'number' ? raw.addedSugar : null,
    price: Number(raw.price) || 0,
    description: raw.description || '',
    imageUrl: resolveProductImageUrl(raw.imageUrl, baseUrl),
    categoryId: raw.categoryId || raw.category?.id || null,
    categorySlug: raw.category?.slug || null,
    categoryName: raw.category?.name || null,
    isFeatured: Boolean(raw.isFeatured),
    isPopular: Boolean(raw.isPopular),
    ingredients: rawIngredients,
    dietGoals: rawDietGoals,
  };
}

async function fetchFromCandidates(
  path: string,
  headers: Record<string, string> = {},
  timeoutMs = 12000
): Promise<{ data: any; baseUrl: string } | null> {
  const candidates = getCandidateApiUrls(path);
  const retry = path === '/api/products' || path === '/api/categories';
  const urls = retry ? [...candidates, ...candidates] : candidates;
  const bases = getCandidateApiUrls('');

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    if (i === candidates.length) await new Promise(resolve => setTimeout(resolve, 500));
    const baseUrl = bases[i % candidates.length] || API_BASE_URL;
    if (!url) continue;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...headers,
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = await res.json();
        return { data, baseUrl };
      }
    } catch {
      // Try next candidate URL
    }
  }
  return null;
}

export default function OrderHomeScreen() {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [pureVegOnly, setPureVegOnly] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<string>('All');

  const { user, isAuthenticated } = useAuthStore();
  const [products, setProducts] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendationEntry[]>([]);
  const [recContextLabel, setRecContextLabel] = useState<string>('Recommended For You');
  const [pastOrders, setPastOrders] = useState<any[]>([]);

  const [isLoadingMenu, setIsLoadingMenu] = useState<boolean>(true);
  const [isLoadingRecs, setIsLoadingRecs] = useState<boolean>(true);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [detailItem, setDetailItem] = useState<MenuItem | null>(null);

  const loadCatalog = useCallback(async () => {
    setMenuError(null);
    try {
      const [prodResult, catResult] = await Promise.all([
        fetchFromCandidates('/api/products'),
        fetchFromCandidates('/api/categories'),
      ]);

      if (!prodResult) {
        setMenuError('Unable to load the fresh fuel menu. Please check your connection and try again.');
        return;
      }

      const rawProducts = Array.isArray(prodResult.data?.products)
        ? prodResult.data.products
        : Array.isArray(prodResult.data)
        ? prodResult.data
        : [];
      setProducts(
        rawProducts
          .filter((p: any) => p?.isAvailable !== false)
          .map((p: any) => normalizeProduct(p, prodResult.baseUrl))
      );

      if (catResult) {
        const rawCats = Array.isArray(catResult.data?.categories)
          ? catResult.data.categories
          : Array.isArray(catResult.data)
          ? catResult.data
          : [];
        setCategories(
          rawCats.map((c: any) => ({
            id: String(c.id),
            name: String(c.name),
            slug: String(c.slug || c.name).toLowerCase(),
            description: c.description || null,
          }))
        );
      }
    } catch {
      setMenuError('Unable to load the fresh fuel menu. Please check your connection and try again.');
    } finally {
      setIsLoadingMenu(false);
    }
  }, []);

  const loadRecommendations = useCallback(async () => {
    setIsLoadingRecs(true);
    try {
      const token = await getAuthToken().catch(() => null);
      const headers: Record<string, string> = {};
      if (token) {
        const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
        if (clean) headers.Authorization = `Bearer ${clean}`;
      }

      const query = pureVegOnly ? '?vegMode=true&limit=6' : '?limit=6';
      const recResult = await fetchFromCandidates(`/api/recommendations${query}`, headers, 6000);
      if (recResult?.data) {
        const rawRecs = Array.isArray(recResult.data?.recommendations)
          ? recResult.data.recommendations
          : [];
        const mapped: RecommendationEntry[] = rawRecs
          .filter((r: any) => r?.product?.id)
          .map((r: any) => ({
            product: normalizeProduct(r.product, recResult.baseUrl),
            primaryReason: r.primaryReason || 'Curated for your workout fuel',
            isPersonalized: Boolean(r.isPersonalized),
          }));
        setRecommendations(mapped);

        const mealLabel = recResult.data?.context?.mealPeriodLabel;
        if (mealLabel) {
          const formattedLabel = toTitleCase(String(mealLabel));
          setRecContextLabel(
            recResult.data?.context?.isPersonalized
              ? `Picked for Your ${formattedLabel}`
              : `Top ${formattedLabel} Fuel`
          );
        } else {
          setRecContextLabel('Recommended For You');
        }
      }
    } catch {
      // Non-fatal: omit recommendations gracefully if offline
    } finally {
      setIsLoadingRecs(false);
    }
  }, [pureVegOnly]);

  const loadPastOrders = useCallback(async () => {
    if (!isAuthenticated || !user || user.isGuest) {
      setPastOrders([]);
      return;
    }
    try {
      const token = await getAuthToken();
      if (!token) {
        setPastOrders([]);
        return;
      }
      const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
      const res = await fetchFromCandidates(
        '/api/mobile/orders',
        { Authorization: `Bearer ${clean}` },
        5000
      );
      if (res?.data) {
        const list = Array.isArray(res.data?.orders)
          ? res.data.orders
          : Array.isArray(res.data)
          ? res.data
          : [];
        setPastOrders(list);
      }
    } catch {
      setPastOrders([]);
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    setIsLoadingMenu(true);
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    loadRecommendations();
  }, [loadRecommendations, isAuthenticated, user?.id]);

  useEffect(() => {
    loadPastOrders();
  }, [loadPastOrders]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadCatalog(), loadRecommendations(), loadPastOrders()]);
    setRefreshing(false);
  }, [loadCatalog, loadRecommendations, loadPastOrders]);

  const reorderItems = useMemo<QuickReorderItem[]>(() => {
    if (!pastOrders || pastOrders.length === 0) return [];
    const itemsMap = new Map<string, QuickReorderItem>();
    for (const order of pastOrders) {
      const items = order.items || [];
      for (const item of items) {
        let meta: any = null;
        if (typeof item.productJson === 'string') {
          try {
            meta = JSON.parse(item.productJson);
          } catch {}
        }
        const id = item.productId || item.product?.id || item.id;
        if (id && !itemsMap.has(id)) {
          itemsMap.set(id, {
            id,
            name: item.product?.name || meta?.name || item.name || 'Fuel Item',
            isVeg: item.product?.isVeg ?? (meta?.isVeg ?? true),
            price: item.priceAtPurchase ?? item.product?.price ?? meta?.price ?? item.price ?? 199,
            prepTimeMinutes: item.product?.preparationTimeMinutes ?? 5,
            proteinGrams: item.product?.protein ?? meta?.protein ?? item.proteinGrams ?? 0,
            calories: item.product?.calories ?? meta?.calories ?? item.calories ?? 0,
            imageUrl: resolveProductImageUrl(
              item.product?.imageUrl || meta?.imageUrl || item.imageUrl
            ),
            lastOrderedText: 'Previously ordered',
          });
        }
      }
    }
    return Array.from(itemsMap.values());
  }, [pastOrders]);

  // Shared Cart Store
  const {
    items: cartItemsMap,
    totalCount,
    totalAmount,
    kioskName,
    kioskLocation,
    addItem,
    increment,
    decrement,
  } = useCartStore();

  const activeKioskDisplay = kioskName || kioskLocation || 'Express Kiosk';

  const handleIncrement = (id: string) => {
    const product =
      products.find((m) => m.id === id) ||
      recommendations.find((r) => r.product.id === id)?.product;

    if (product) {
      addItem({
        id: product.id,
        name: product.name,
        price: product.price,
        proteinGrams: product.proteinGrams,
        carbsGrams: product.carbsGrams,
        fatsGrams: product.fatsGrams,
        calories: product.calories,
        prepTimeMinutes: product.prepTimeMinutes,
        isVeg: product.isVeg,
        imageUrl: product.imageUrl,
      });
      return;
    }

    const reorderMatch = reorderItems.find((r) => r.id === id);
    if (reorderMatch) {
      addItem({
        id: reorderMatch.id,
        name: reorderMatch.name,
        price: reorderMatch.price,
        proteinGrams: reorderMatch.proteinGrams,
        calories: reorderMatch.calories,
        prepTimeMinutes: reorderMatch.prepTimeMinutes,
        isVeg: reorderMatch.isVeg,
        imageUrl: reorderMatch.imageUrl || DEFAULT_FOOD_IMAGE,
      });
      return;
    }

    increment(id);
  };

  const handleDecrement = (id: string) => {
    decrement(id);
  };

  const handleQuickReorder = (item: QuickReorderItem) => {
    handleIncrement(item.id);
  };

  // Dynamic Filter Chips combining "All", live categories, and quick macro filters
  const filterChips = useMemo(() => {
    const categoryNames = categories.map((c) => c.name);
    return ['All', ...categoryNames, ...QUICK_CHIPS];
  }, [categories]);

  const filteredMenu = useMemo(() => {
    return products.filter((item) => {
      if (pureVegOnly && !item.isVeg) return false;

      if (selectedFilter === '⚡ Under 5 Mins') {
        if (item.prepTimeMinutes > 5) return false;
      } else if (selectedFilter === 'High Protein 30g+') {
        if (item.proteinGrams < 30) return false;
      } else if (selectedFilter === 'Under ₹199') {
        if (item.price > 199) return false;
      } else if (selectedFilter !== 'All') {
        const matchesCat =
          item.categoryName?.toLowerCase() === selectedFilter.toLowerCase() ||
          item.categorySlug?.toLowerCase() === selectedFilter.toLowerCase();
        if (!matchesCat) return false;
      }

      if (searchQuery.trim().length > 0) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesDesc = item.description.toLowerCase().includes(query);
        const matchesCat = item.categoryName?.toLowerCase().includes(query);
        if (!matchesName && !matchesDesc && !matchesCat) return false;
      }

      return true;
    });
  }, [products, pureVegOnly, selectedFilter, searchQuery]);

  const filteredRecommendations = useMemo(() => {
    return recommendations.filter((r) => (!pureVegOnly ? true : r.product.isVeg));
  }, [recommendations, pureVegOnly]);

  const cartQuantities = useMemo(() => {
    const res: Record<string, number> = {};
    for (const [id, item] of Object.entries(cartItemsMap)) {
      res[id] = item.quantity;
    }
    return res;
  }, [cartItemsMap]);

  return (
    <View style={styles.container}>
      {/* Sticky Header: Search Bar + Pure Veg Toggle + Category & Filter Chips */}
      <View style={styles.stickyHeader}>
        <View style={styles.searchBarRow}>
          <View style={styles.searchInputWrapper}>
            <Search size={18} color="#6B7280" style={styles.searchIcon} />
            <TextInput
              accessibilityLabel="Search menu"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search shakes, bowls, cold-pressed..."
              placeholderTextColor="#606D7B"
              style={styles.searchInput}
              clearButtonMode="while-editing"
            />
          </View>

          <View style={styles.pureVegContainer}>
            <View style={styles.fssaiDotWrapper}>
              <View style={styles.fssaiDot} />
            </View>
            <Text
              style={[
                styles.pureVegLabel,
                pureVegOnly && styles.pureVegLabelActive,
              ]}
            >
              VEG
            </Text>
            <Switch
              accessibilityRole="switch"
              accessibilityState={{ checked: pureVegOnly }}
              accessibilityLabel="Vegetarian only"
              value={pureVegOnly}
              onValueChange={setPureVegOnly}
              trackColor={{ false: '#D1D5DB', true: '#2F7D16' }}
              thumbColor={pureVegOnly ? '#FFFFFF' : '#F9FAFB'}
              ios_backgroundColor="#D1D5DB"
              style={styles.switchControl}
            />
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterChipsScroll}
        >
          {filterChips.map((chip) => {
            const isSelected = selectedFilter === chip;
            return (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                key={chip}
                activeOpacity={0.75}
                onPress={() => setSelectedFilter(chip)}
                style={[
                  styles.filterChip,
                  isSelected && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    isSelected && styles.filterChipTextActive,
                  ]}
                >
                  {chip}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Main Content Area */}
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
        {/* Prominent FuelPoints Rewards Entry */}
        <FuelPointsBanner style={{ marginHorizontal: 16, marginTop: 12, marginBottom: 4 }} />

        {/* Personalized Fuel Recommendations */}
        {isLoadingRecs && recommendations.length === 0 ? (
          <View style={styles.recSection}>
            <Skeleton width="55%" height={18} style={{ marginHorizontal: 16, marginBottom: 10 }} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recScroll}
            >
              <CardSkeleton height={138} style={{ width: 240 }} />
              <CardSkeleton height={138} style={{ width: 240 }} />
            </ScrollView>
          </View>
        ) : filteredRecommendations.length > 0 ? (
          <View style={styles.recSection}>
            <View style={styles.recHeaderRow}>
              <View style={styles.recTitleRow}>
                <Sparkles size={15} color={colors.primary} />
                <Text style={styles.recSectionTitle}>{recContextLabel}</Text>
              </View>
              <Text style={styles.recSectionSub}>{isAuthenticated && !user?.isGuest ? 'Personalized Fuel' : 'Menu highlights'}</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recScroll}
            >
              {filteredRecommendations.map((rec, index) => {
                const item = rec.product;
                const qty = cartQuantities[item.id] || 0;
                return (
                  <AppCard
                    key={item.id}
                    variant={index === 0 ? 'highlight' : 'sage'}
                    padding="sm"
                    style={styles.recCard}
                  >
                    <TouchableOpacity
                      accessibilityRole="button"
                      activeOpacity={0.85}
                      onPress={() => setDetailItem(item)}
                      style={styles.recTopRow}
                    >
                      <Image
                        source={{ uri: item.imageUrl }}
                        style={styles.recImage}
                        resizeMode="cover"
                      />
                      <View style={styles.recInfo}>
                        <Text style={styles.recName} numberOfLines={2}>
                          {item.name}
                        </Text>
                        <Text style={styles.recReason} numberOfLines={2}>
                          {rec.primaryReason}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <View style={styles.recBottomRow}>
                      <View>
                        <Text style={styles.recMacros}>
                          {item.proteinGrams}g P • {item.calories} kcal
                        </Text>
                        <Text style={styles.recPrice}>₹{item.price}</Text>
                      </View>

                      {qty === 0 ? (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`Add ${item.name} to cart`}
                          activeOpacity={0.8}
                          onPress={() => handleIncrement(item.id)}
                          style={styles.recAddBtn}
                        >
                          <Text style={styles.recAddBtnText}>ADD</Text>
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.recStepper}>
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`Decrease quantity of ${item.name}`}
                            onPress={() => handleDecrement(item.id)}
                            style={styles.recStepperBtn}
                          >
                            <Text style={styles.recStepperText}>−</Text>
                          </TouchableOpacity>
                          <Text style={styles.recStepperText}>{qty}</Text>
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`Increase quantity of ${item.name}`}
                            onPress={() => handleIncrement(item.id)}
                            style={styles.recStepperBtn}
                          >
                            <Text style={styles.recStepperText}>+</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </AppCard>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Horizontal Quick Reorder Strip: 'Order Again in 1 Tap' (only when past orders exist) */}
        {pastOrders.length > 0 && reorderItems.length > 0 && (
          <QuickReorderStrip
            items={reorderItems}
            onReorder={handleQuickReorder}
            cartQuantities={cartQuantities}
          />
        )}

        {/* Menu Section Header */}
        <View style={styles.sectionHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle} numberOfLines={1}>
              Fresh at {activeKioskDisplay}
            </Text>
            <Text style={styles.sectionSubtitle}>
              {isLoadingMenu
                ? 'Loading fresh menu...'
                : `${filteredMenu.length} ${filteredMenu.length === 1 ? 'item' : 'items'} available • Express Pickup`}
            </Text>
          </View>
        </View>

        {/* Full-Width Horizontal Dish Cards / Loading / Error / Empty */}
        <View style={styles.menuList}>
          {isLoadingMenu && products.length === 0 ? (
            <>
              <CardSkeleton height={138} style={{ marginBottom: 12 }} />
              <CardSkeleton height={138} style={{ marginBottom: 12 }} />
              <CardSkeleton height={138} style={{ marginBottom: 12 }} />
            </>
          ) : menuError && products.length === 0 ? (
            <StateView
              variant="error"
              title="Menu temporarily unavailable"
              description={menuError}
              actionLabel="Retry"
              onAction={() => {
                setIsLoadingMenu(true);
                loadCatalog();
                loadRecommendations();
              }}
            />
          ) : filteredMenu.length === 0 ? (
            <StateView
              variant="empty"
              title="No matching fuel items"
              description="Try adjusting your search or filters to see more fresh options."
              actionLabel={
                selectedFilter !== 'All' || pureVegOnly || searchQuery
                  ? 'Reset Filters'
                  : undefined
              }
              onAction={() => {
                setSelectedFilter('All');
                setPureVegOnly(false);
                setSearchQuery('');
              }}
            />
          ) : (
            filteredMenu.map((item) => (
              <ProductCard
                key={item.id}
                id={item.id}
                name={item.name}
                isVeg={item.isVeg}
                rating={item.rating}
                prepTimeMinutes={item.prepTimeMinutes}
                proteinGrams={item.proteinGrams}
                calories={item.calories}
                price={item.price}
                description={item.description}
                imageUrl={item.imageUrl}
                quantity={cartQuantities[item.id] || 0}
                onAdd={() => handleIncrement(item.id)}
                onIncrement={() => handleIncrement(item.id)}
                onDecrement={() => handleDecrement(item.id)}
                onPress={() => setDetailItem(item)}
              />
            ))
          )}
        </View>
      </ScrollView>

      {/* Pinned Floating Cart Bar: Tapping View Cart navigates to /cart */}
      <FloatingCartBar
        itemCount={totalCount}
        totalAmount={totalAmount}
        kioskName={activeKioskDisplay}
        pickupSlot="⚡ Ready in 5m"
        onViewCart={() => router.push('/cart')}
      />

      {/* Product Quick-Detail Modal */}
      <Modal
        visible={Boolean(detailItem)}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailItem(null)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            accessible={false}
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={() => setDetailItem(null)}
          />
          {detailItem && (
            <View style={styles.modalSheet}>
              <View style={styles.modalHandle} />
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Close product details"
                onPress={() => setDetailItem(null)}
                style={styles.modalCloseBtn}
                activeOpacity={0.75}
              >
                <X size={20} color="#4B5563" />
              </TouchableOpacity>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.modalScroll}
              >
                <Image
                  source={{ uri: detailItem.imageUrl }}
                  style={styles.modalImage}
                  resizeMode="cover"
                />

                <View style={styles.modalMetaRow}>
                  <View
                    style={[
                      styles.modalFssaiBox,
                      detailItem.isVeg ? styles.modalFssaiVeg : styles.modalFssaiNonVeg,
                    ]}
                  >
                    {detailItem.isVeg ? (
                      <View style={styles.modalFssaiDot} />
                    ) : (
                      <Svg width={8} height={8} viewBox="0 0 10 10">
                        <Polygon points="5,1 9,9 1,9" fill="#8B4513" />
                      </Svg>
                    )}
                  </View>
                  <View style={styles.modalRatingBadge}>
                    <Text style={styles.modalRatingText}>
                      ★ {detailItem.rating.toFixed(1)}
                    </Text>
                  </View>
                  <View style={styles.modalPrepBadge}>
                    <Clock size={12} color="#374151" />
                    <Text style={styles.modalPrepText}>
                      Ready in {detailItem.prepTimeMinutes} mins
                    </Text>
                  </View>
                  {detailItem.categoryName ? (
                    <Text style={styles.modalCategoryText}>
                      {detailItem.categoryName}
                    </Text>
                  ) : null}
                </View>

                <Text style={styles.modalTitle}>{detailItem.name}</Text>
                {detailItem.description ? (
                  <Text style={styles.modalDescription}>
                    {detailItem.description}
                  </Text>
                ) : null}

                {/* Macros Grid */}
                <View style={styles.macroGrid}>
                  <View style={[styles.macroBox, { backgroundColor: '#EAF4E3' }]}>
                    <Text style={[styles.macroValue, { color: '#24630F' }]}>
                      {detailItem.proteinGrams}g
                    </Text>
                    <Text style={styles.macroLabel}>Protein</Text>
                  </View>
                  <View style={[styles.macroBox, { backgroundColor: '#FEF3C7' }]}>
                    <Text style={[styles.macroValue, { color: '#B45309' }]}>
                      {detailItem.calories}
                    </Text>
                    <Text style={styles.macroLabel}>Calories</Text>
                  </View>
                  <View style={[styles.macroBox, { backgroundColor: '#EFF6FF' }]}>
                    <Text style={[styles.macroValue, { color: '#1D4ED8' }]}>
                      {detailItem.carbsGrams}g
                    </Text>
                    <Text style={styles.macroLabel}>Carbs</Text>
                  </View>
                  <View style={[styles.macroBox, { backgroundColor: '#FDF2F8' }]}>
                    <Text style={[styles.macroValue, { color: '#BE185D' }]}>
                      {detailItem.fatsGrams}g
                    </Text>
                    <Text style={styles.macroLabel}>Fats</Text>
                  </View>
                </View>

                {detailItem.totalSugar !== null && detailItem.totalSugar !== undefined && (
                  <Text style={styles.sugarLine}>
                    Sugar: {detailItem.totalSugar}g total
                    {detailItem.addedSugar !== null && detailItem.addedSugar !== undefined
                      ? ` (${detailItem.addedSugar}g added)`
                      : ''}
                  </Text>
                )}

                {detailItem.ingredients && detailItem.ingredients.length > 0 && (
                  <View style={styles.detailTagSection}>
                    <Text style={styles.detailTagHeading}>Key Ingredients</Text>
                    <View style={styles.detailTagsRow}>
                      {detailItem.ingredients.map((ing) => (
                        <View key={ing} style={styles.detailTagChip}>
                          <Text style={styles.detailTagText}>{ing}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </ScrollView>

              {/* Modal Footer CTA */}
              <View style={styles.modalFooter}>
                <View>
                  <Text style={styles.modalPriceLabel}>Price</Text>
                  <Text style={styles.modalPriceValue}>₹{detailItem.price}</Text>
                </View>

                {(cartQuantities[detailItem.id] || 0) === 0 ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    activeOpacity={0.85}
                    onPress={() => handleIncrement(detailItem.id)}
                    style={styles.modalAddBtn}
                  >
                    <Text style={styles.modalAddBtnText}>
                      Add to Cart • ₹{detailItem.price}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View style={styles.modalInCartActions}>
                    <View style={styles.modalStepper}>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Decrease quantity of ${detailItem.name}`}
                        onPress={() => handleDecrement(detailItem.id)}
                        style={styles.modalStepperBtn}
                      >
                        <Text style={styles.modalStepperSymbol}>−</Text>
                      </TouchableOpacity>
                      <Text style={styles.modalStepperVal}>
                        {cartQuantities[detailItem.id]}
                      </Text>
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel={`Increase quantity of ${detailItem.name}`}
                        onPress={() => handleIncrement(detailItem.id)}
                        style={styles.modalStepperBtn}
                      >
                        <Text style={styles.modalStepperSymbol}>+</Text>
                      </TouchableOpacity>
                    </View>
                    <TouchableOpacity
                      accessibilityRole="button"
                      activeOpacity={0.85}
                      onPress={() => {
                        setDetailItem(null);
                        router.push('/cart');
                      }}
                      style={styles.modalViewCartBtn}
                    >
                      <Text style={styles.modalViewCartText}>View Cart →</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FCFDFC',
  },
  stickyHeader: {
    backgroundColor: '#FCFDFC',
    borderBottomWidth: 1,
    borderBottomColor: '#EDE8DF',
    paddingTop: 10,
    paddingBottom: 8,
    zIndex: 10,
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 10,
  },
  searchInputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingHorizontal: 12,
    height: 42,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 3,
      },
      android: {
        elevation: 1,
      },
      default: {},
    }),
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#111111',
    paddingVertical: 0,
  },
  pureVegContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    paddingLeft: 8,
    paddingRight: 4,
    height: 42,
    gap: 4,
  },
  fssaiDotWrapper: {
    width: 12,
    height: 12,
    borderWidth: 1.2,
    borderColor: '#16A34A',
    borderRadius: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fssaiDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#16A34A',
  },
  pureVegLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6B7280',
  },
  pureVegLabelActive: {
    color: '#16A34A',
  },
  switchControl: {
    transform: Platform.select({
      ios: [{ scaleX: 0.75 }, { scaleY: 0.75 }],
      default: [{ scaleX: 0.85 }, { scaleY: 0.85 }],
    }),
  },
  filterChipsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  filterChipActive: {
    backgroundColor: '#2F7D16',
    borderColor: '#2F7D16',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scrollContent: {
    paddingBottom: 110,
  },
  recSection: {
    marginTop: 10,
    marginBottom: 4,
  },
  recHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  recTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  recSectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#111111',
  },
  recSectionSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2F7D16',
  },
  recScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  recCard: {
    width: 248,
    justifyContent: 'space-between',
  },
  recTopRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  recImage: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
  },
  recInfo: {
    flex: 1,
  },
  recName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#111111',
    lineHeight: 18,
  },
  recReason: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 2,
    lineHeight: 15,
  },
  recBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recMacros: {
    fontSize: 11,
    fontWeight: '700',
    color: '#24630F',
  },
  recPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
    marginTop: 1,
  },
  recAddBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#2F7D16',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  recAddBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#2F7D16',
  },
  recStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2F7D16',
    borderRadius: 8,
    paddingHorizontal: 6,
    height: 30,
    gap: 10,
  },
  recStepperBtn: {
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recStepperText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#111111',
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
    fontWeight: '500',
  },
  menuList: {
    paddingHorizontal: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    flex: 1,
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '82%',
    paddingTop: 10,
    position: 'relative',
  },
  modalHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    alignSelf: 'center',
    marginBottom: 8,
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 16,
    zIndex: 10,
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  modalImage: {
    width: '100%',
    height: 190,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    marginTop: 6,
    marginBottom: 12,
  },
  modalMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  modalFssaiBox: {
    width: 16,
    height: 16,
    borderWidth: 1.5,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalFssaiVeg: {
    borderColor: '#16A34A',
  },
  modalFssaiNonVeg: {
    borderColor: '#8B4513',
  },
  modalFssaiDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#16A34A',
  },
  modalRatingBadge: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
  },
  modalRatingText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#24630F',
  },
  modalPrepBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  modalPrepText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#374151',
  },
  modalCategoryText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6B7280',
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#111111',
    marginBottom: 6,
  },
  modalDescription: {
    fontSize: 13.5,
    color: '#4B5563',
    lineHeight: 19,
    marginBottom: 14,
  },
  macroGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  macroBox: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  macroValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  macroLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4B5563',
    marginTop: 2,
  },
  sugarLine: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '600',
    marginBottom: 12,
  },
  detailTagSection: {
    marginBottom: 10,
  },
  detailTagHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
    marginBottom: 6,
  },
  detailTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  detailTagChip: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  detailTagText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#374151',
  },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 26 : 16,
    borderTopWidth: 1,
    borderTopColor: '#E5E7E2',
    backgroundColor: '#FFFFFF',
    gap: 12,
  },
  modalPriceLabel: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '600',
  },
  modalPriceValue: {
    fontSize: 18,
    fontWeight: '900',
    color: '#111111',
  },
  modalAddBtn: {
    flex: 1,
    backgroundColor: '#2F7D16',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalAddBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  modalInCartActions: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2F7D16',
    borderRadius: 10,
    height: 42,
    paddingHorizontal: 8,
    gap: 12,
  },
  modalStepperBtn: {
    paddingHorizontal: 6,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalStepperSymbol: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  modalStepperVal: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  modalViewCartBtn: {
    backgroundColor: '#EAF4E3',
    borderWidth: 1,
    borderColor: '#2F7D16',
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalViewCartText: {
    color: '#2F7D16',
    fontSize: 13,
    fontWeight: '800',
  },
});
