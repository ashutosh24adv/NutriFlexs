import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  FlatList,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../theme/colors';
import { radii } from '../theme/radii';
import { getLocalDateString } from '../utils/date';
import {
  FoodCatalogItem,
  PortionUnit,
  INDIAN_FOOD_CATALOG,
} from '../data/indianFoodCatalog';
import {
  queryFoods,
  logFoodItem,
  initLocalFoodDatabase,
} from '../services/localFoodDb';
import { useDiaryStore } from '../store/diaryStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  enqueueOfflineMeal,
  useMealSyncStatus,
} from '../services/mealSyncService';
import { getAuthToken } from '../services/apiClient';
import { API_BASE_URL, LOCAL_USB_URL, LOCAL_LAN_URL } from '../config/api';
import {
  ALL_MEAL_SLOTS,
  CatalogCategoryFilter,
  DietFilterOption,
  ESSENTIAL_FILTERS,
  GheeLevel,
  MealSlot,
  SelectedFoodDraft,
  TadkaLevel,
  computeFoodNutrition,
  getCategoryIconName,
  isBreadOrRotiFood,
  isDalOrSabziFood,
} from './meal-logger/types';
import { FoodResultRow } from './meal-logger/FoodResultRow';
import { FoodDetailSheet } from './meal-logger/FoodDetailSheet';
import { SelectedFoodsBar } from './meal-logger/SelectedFoodsBar';
import { CustomFoodForm, CustomFoodSubmitPayload } from './meal-logger/CustomFoodForm';

export type { MealSlot };

export interface MealLoggerModalProps {
  visible: boolean;
  onClose: () => void;
  onMealLogged?: (meal: {
    clientLogId?: string;
    syncStatus?: 'pending' | 'syncing' | 'synced' | 'failed';
    name: string;
    slot: MealSlot;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  }) => void;
  onWaterLogged?: (newTotalMl: number) => void;
  initialWaterMl?: number;
  initialMode?: 'search' | 'quick-add' | 'water';
  initialSlot?: MealSlot | string;
}

function triggerVibrate(ms: number = 35) {
  try {
    if (Platform.OS !== 'web') {
      const rn = require('react-native');
      if (rn && rn.Vibration && typeof rn.Vibration.vibrate === 'function') {
        rn.Vibration.vibrate(ms);
      }
    }
  } catch {}
}

const RNTextInput = TextInput as any;

export const MealLoggerModal: React.FC<MealLoggerModalProps> = ({
  visible,
  onClose,
  onMealLogged,
  onWaterLogged,
  initialWaterMl = 2100,
  initialMode = 'search',
  initialSlot = 'Lunch',
}) => {
  const insets = useSafeAreaInsets();
  const { meals: diaryMeals } = useDiaryStore();
  const { user } = useAuthStore();
  const syncStatus = useMealSyncStatus();
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  useEffect(() => {
    const uid = user?.id || 'guest';
    AsyncStorage.getItem(`nutriflex_favorite_foods_${uid}`)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setFavoriteIds(parsed);
        } else {
          setFavoriteIds([]);
        }
      })
      .catch(() => {});
  }, [user?.id]);

  const handleToggleFavorite = useCallback(
    (foodId: string) => {
      const uid = user?.id || 'guest';
      setFavoriteIds((prev) => {
        const exists = prev.includes(foodId);
        const next = exists ? prev.filter((id) => id !== foodId) : [foodId, ...prev];
        AsyncStorage.setItem(
          `nutriflex_favorite_foods_${uid}`,
          JSON.stringify(next)
        ).catch(() => {});
        return next;
      });
    },
    [user?.id]
  );

  const [currentView, setCurrentView] = useState<'search' | 'detail' | 'custom' | 'water'>(
    'search'
  );
  const [selectedMealSlot, setSelectedMealSlot] = useState<MealSlot>('Lunch');
  const [showSlotPicker, setShowSlotPicker] = useState(false);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] =
    useState<CatalogCategoryFilter>('ALL');
  const [activeDietFilter] = useState<DietFilterOption>('ALL');
  const [searchResults, setSearchResults] = useState<FoodCatalogItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Food Detail State
  const [selectedFood, setSelectedFood] = useState<FoodCatalogItem | null>(null);
  const [selectedPortion, setSelectedPortion] = useState<PortionUnit | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [tadkaLevel, setTadkaLevel] = useState<TadkaLevel>('HOMESTYLE');
  const [gheeLevel, setGheeLevel] = useState<GheeLevel>('LIGHT');

  // Multi-select tray
  const [selectedDrafts, setSelectedDrafts] = useState<SelectedFoodDraft[]>([]);

  // Water
  const [waterMl, setWaterMl] = useState(initialWaterMl);
  const waterGoal = 3000;

  // Feedback & Logging
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [isLogging, setIsLogging] = useState(false);

  // Keyboard height for Android modal responsiveness
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // Refs & Animation
  const searchInputRef = useRef<any>(null);
  const foodListRef = useRef<any>(null);
  const slideAnim = useRef(new Animated.Value(420)).current;

  useEffect(() => {
    initLocalFoodDatabase().catch((err) => {
      console.warn('[MealLoggerModal] Food DB init:', err);
    });
  }, []);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvent, (e: any) => {
      setKeyboardHeight(e?.endCoordinates?.height || 0);
    });
    const subHide = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const normalizeSlot = (s?: MealSlot | string): MealSlot => {
    if (!s) return 'Lunch';
    const lower = s.toLowerCase();
    if (lower.includes('breakfast')) return 'Breakfast';
    if (lower.includes('morning')) return 'Morning Snack';
    if (lower.includes('lunch')) return 'Lunch';
    if (lower.includes('evening')) return 'Evening Snack';
    if (lower.includes('snack')) return 'Snacks';
    if (lower.includes('dinner')) return 'Dinner';
    return 'Lunch';
  };

  useEffect(() => {
    if (visible) {
      setSelectedMealSlot(normalizeSlot(initialSlot));
      setShowSlotPicker(false);
      setSelectedDrafts([]);
      setFeedbackMsg(null);

      if (initialMode === 'water') {
        setCurrentView('water');
      } else if (initialMode === 'quick-add') {
        setCurrentView('custom');
      } else {
        setCurrentView('search');
      }

      (Animated as any).spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 68,
        friction: 11,
      }).start();

      executeSearch('', activeCategoryFilter, activeDietFilter);
    } else {
      slideAnim.setValue(420);
      setSelectedFood(null);
      setSearchQuery('');
      setShowSlotPicker(false);
      setSelectedDrafts([]);
    }
  }, [visible, initialMode, initialSlot, slideAnim]);

  // Unique recent foods reconstructed from real user diary entries
  const recentFoodItems = useMemo<FoodCatalogItem[]>(() => {
    const seen = new Set<string>();
    const items: FoodCatalogItem[] = [];
    for (const m of diaryMeals) {
      const base = (m.title || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
      const key = base.toLowerCase();
      if (!base || seen.has(key)) continue;
      seen.add(key);

      const matched = INDIAN_FOOD_CATALOG.find(
        (f) => f.name.toLowerCase() === key
      );
      if (matched) {
        items.push(matched);
      } else {
        items.push({
          id: `recent_${m.clientLogId || m.id}`,
          name: base,
          category: 'SNACKS',
          dietType: 'VEG',
          isHighProtein: (m.macros?.protein || 0) >= 15,
          isVerified: false,
          caloriesPer100g: Math.max(0, m.calories || 0),
          protein: Math.max(0, m.macros?.protein || 0),
          carbohydrates: Math.max(0, m.macros?.carbs || 0),
          fat: Math.max(0, m.macros?.fat || 0),
          defaultServingSize: 100,
          defaultServingUnit: 'g',
          portionUnits: [
            { unit: 'serving', name: m.portion || '1 serving', grams: 100 },
          ],
        });
      }
      if (items.length >= 20) break;
    }
    return items;
  }, [diaryMeals]);

  const executeSearch = useCallback(
    async (text: string, category: CatalogCategoryFilter, diet: DietFilterOption) => {
      const q = text.trim().toLowerCase();

      if (category === 'RECENT') {
        const filtered = q
          ? recentFoodItems.filter((f) => f.name.toLowerCase().includes(q))
          : recentFoodItems;
        setSearchResults(filtered);
        setIsSearching(false);
        return;
      }

      if (category === 'FAVORITES') {
        const favSet = new Set(favoriteIds);
        const favItems = INDIAN_FOOD_CATALOG.filter((f) => favSet.has(f.id));
        const filtered = q
          ? favItems.filter((f) => f.name.toLowerCase().includes(q))
          : favItems;
        setSearchResults(filtered);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);
      try {
        const results = await queryFoods(text, {
          category: category !== 'ALL' ? category : undefined,
          dietType: diet !== 'ALL' ? diet : undefined,
          limit: 40,
        });
        setSearchResults(results);
      } catch (err) {
        console.warn('[executeSearch error]:', err);
        setSearchResults(INDIAN_FOOD_CATALOG.slice(0, 25));
      } finally {
        setIsSearching(false);
      }
    },
    [recentFoodItems, favoriteIds]
  );

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      executeSearch(searchQuery, activeCategoryFilter, activeDietFilter);
      try {
        foodListRef.current?.scrollToOffset?.({ offset: 0, animated: false });
      } catch {}
    }, 90);
    return () => clearTimeout(timer);
  }, [visible, searchQuery, activeCategoryFilter, activeDietFilter, executeSearch]);

  const selectedFoodIds = useMemo(() => {
    const ids = new Set<string>();
    for (const d of selectedDrafts) {
      ids.add(d.food.id);
    }
    return ids;
  }, [selectedDrafts]);

  const handleSelectFood = useCallback((food: FoodCatalogItem) => {
    Keyboard.dismiss();
    setSelectedFood(food);
    const initialPortion =
      food.portionUnits && food.portionUnits.length > 0 ? food.portionUnits[0] : null;
    setSelectedPortion(initialPortion);
    setQuantity('1');
    setTadkaLevel(isDalOrSabziFood(food) ? 'HOMESTYLE' : 'NONE');
    setGheeLevel(isBreadOrRotiFood(food) ? 'LIGHT' : 'NONE');
    setCurrentView('detail');
  }, []);

  const handleQuickAddFood = useCallback((food: FoodCatalogItem) => {
    triggerVibrate(25);
    const defaultPortion =
      food.portionUnits && food.portionUnits.length > 0 ? food.portionUnits[0] : null;
    const tadka: TadkaLevel = isDalOrSabziFood(food) ? 'HOMESTYLE' : 'NONE';
    const ghee: GheeLevel = isBreadOrRotiFood(food) ? 'LIGHT' : 'NONE';

    setSelectedDrafts((prev) => {
      const existingIdx = prev.findIndex((d) => d.food.id === food.id);
      if (existingIdx >= 0) {
        // Toggle off to prevent accidental duplicate additions
        setFeedbackMsg(`Removed ${food.name}`);
        setTimeout(() => setFeedbackMsg(null), 1300);
        return prev.filter((d) => d.food.id !== food.id);
      }

      const nutrition = computeFoodNutrition({
        food,
        portion: defaultPortion,
        quantity: 1,
        tadkaLevel: tadka,
        gheeLevel: ghee,
      });

      setFeedbackMsg(`Added ${food.name} • ${nutrition.calories} kcal`);
      setTimeout(() => setFeedbackMsg(null), 1300);

      return [
        ...prev,
        {
          draftId: `${food.id}_${Date.now()}`,
          food,
          portion: defaultPortion,
          quantity: 1,
          tadkaLevel: tadka,
          gheeLevel: ghee,
          nutrition,
        },
      ];
    });
  }, []);

  const calculatedNutrition = useMemo(() => {
    const qtyVal = Math.max(0.1, parseFloat(quantity) || 1);
    return computeFoodNutrition({
      food: selectedFood,
      portion: selectedPortion,
      quantity: qtyVal,
      tadkaLevel,
      gheeLevel,
    });
  }, [selectedFood, selectedPortion, quantity, tadkaLevel, gheeLevel]);

  const persistSingleDraft = useCallback(
    async (draft: SelectedFoodDraft) => {
      const portionName = draft.portion ? draft.portion.name : 'serving';
      const displayName = `${draft.food.name} (${draft.quantity}× ${portionName})`;

      const res = await logFoodItem({
        foodItem: draft.food,
        mealType: selectedMealSlot.toUpperCase(),
        quantity: draft.quantity,
        unit: draft.portion ? draft.portion.unit : 'serving',
        grams: draft.nutrition.grams,
        calories: draft.nutrition.calories,
        protein: draft.nutrition.protein,
        carbs: draft.nutrition.carbs,
        fat: draft.nutrition.fat,
        tadkaLevel: draft.tadkaLevel,
        gheeApplied: draft.gheeLevel !== 'NONE',
      }).catch((err) => {
        console.log('[logFoodItem error]', err);
        return null;
      });

      if (onMealLogged) {
        onMealLogged({
          clientLogId: res?.log?.clientLogId,
          syncStatus: res?.log?.syncStatus || 'pending',
          name: displayName,
          slot: selectedMealSlot,
          calories: draft.nutrition.calories,
          protein: draft.nutrition.protein,
          carbs: draft.nutrition.carbs,
          fat: draft.nutrition.fat,
        });
      }
    },
    [onMealLogged, selectedMealSlot]
  );

  const handleAddDetailToTray = useCallback(() => {
    if (!selectedFood) return;
    triggerVibrate(25);
    const qtyVal = Math.max(0.1, parseFloat(quantity) || 1);
    const draft: SelectedFoodDraft = {
      draftId: `${selectedFood.id}_${Date.now()}`,
      food: selectedFood,
      portion: selectedPortion,
      quantity: qtyVal,
      tadkaLevel,
      gheeLevel,
      nutrition: calculatedNutrition,
    };
    setSelectedDrafts((prev) => [...prev, draft]);
    setSelectedFood(null);
    setCurrentView('search');
    setFeedbackMsg(`Added ${selectedFood.name} to list`);
    setTimeout(() => setFeedbackMsg(null), 1600);
  }, [selectedFood, selectedPortion, quantity, tadkaLevel, gheeLevel, calculatedNutrition]);

  const handleLogConfiguredFood = useCallback(async () => {
    if (!selectedFood || isLogging) return;
    setIsLogging(true);
    triggerVibrate(40);

    const qtyVal = Math.max(0.1, parseFloat(quantity) || 1);
    const draft: SelectedFoodDraft = {
      draftId: `${selectedFood.id}_${Date.now()}`,
      food: selectedFood,
      portion: selectedPortion,
      quantity: qtyVal,
      tadkaLevel,
      gheeLevel,
      nutrition: calculatedNutrition,
    };

    await persistSingleDraft(draft);

    setFeedbackMsg(
      syncStatus.isOffline
        ? `Meal saved offline • ${calculatedNutrition.calories} kcal`
        : `Added ${calculatedNutrition.calories} kcal to ${selectedMealSlot}`
    );
    setIsLogging(false);

    setTimeout(() => {
      setFeedbackMsg(null);
      setSelectedFood(null);
      setCurrentView('search');
      onClose();
    }, 400);
  }, [
    selectedFood,
    isLogging,
    quantity,
    selectedPortion,
    tadkaLevel,
    gheeLevel,
    calculatedNutrition,
    persistSingleDraft,
    selectedMealSlot,
    onClose,
  ]);

  const handleLogAllDrafts = useCallback(async () => {
    if (selectedDrafts.length === 0 || isLogging) return;
    setIsLogging(true);
    triggerVibrate(40);

    const totalCals = selectedDrafts.reduce((s, d) => s + d.nutrition.calories, 0);
    await Promise.all(selectedDrafts.map((d) => persistSingleDraft(d)));

    setFeedbackMsg(
      syncStatus.isOffline
        ? `Meal saved offline • ${selectedDrafts.length} ${
            selectedDrafts.length === 1 ? 'item' : 'items'
          } (${totalCals} kcal)`
        : `Logged ${selectedDrafts.length} ${
            selectedDrafts.length === 1 ? 'item' : 'items'
          } (${totalCals} kcal) to ${selectedMealSlot}`
    );
    setIsLogging(false);

    setTimeout(() => {
      setFeedbackMsg(null);
      setSelectedDrafts([]);
      setCurrentView('search');
      onClose();
    }, 450);
  }, [selectedDrafts, isLogging, persistSingleDraft, selectedMealSlot, onClose]);

  const handleUpdateDraftQty = useCallback((draftId: string, delta: number) => {
    setSelectedDrafts((prev) =>
      prev
        .map((item) => {
          if (item.draftId !== draftId) return item;
          const nextQty = Math.round((item.quantity + delta) * 10) / 10;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: nextQty,
            nutrition: computeFoodNutrition({
              food: item.food,
              portion: item.portion,
              quantity: nextQty,
              tadkaLevel: item.tadkaLevel,
              gheeLevel: item.gheeLevel,
            }),
          };
        })
        .filter(Boolean) as SelectedFoodDraft[]
    );
  }, []);

  const handleRemoveDraft = useCallback((draftId: string) => {
    setSelectedDrafts((prev) => prev.filter((d) => d.draftId !== draftId));
  }, []);

  const handleLogCustomFood = useCallback(
    async (payload: CustomFoodSubmitPayload) => {
      if (isLogging) return;
      setIsLogging(true);
      triggerVibrate(40);

      const record = await enqueueOfflineMeal({
        foodItemId: null,
        foodName: payload.name,
        mealType: selectedMealSlot.toUpperCase(),
        quantity: 1,
        unit: payload.serving,
        grams: null,
        calories: payload.calories,
        protein: payload.protein,
        carbs: payload.carbs,
        fat: payload.fat,
        fiber: payload.fiber,
        sugar: payload.sugar,
      }).catch((e) => {
        console.warn('[CustomLog offline enqueue error]:', e);
        return null;
      });

      if (onMealLogged) {
        onMealLogged({
          clientLogId: record?.clientLogId,
          syncStatus: record?.syncStatus || 'pending',
          name: payload.name,
          slot: selectedMealSlot,
          calories: payload.calories,
          protein: payload.protein,
          carbs: payload.carbs,
          fat: payload.fat,
        });
      }

      setFeedbackMsg(
        syncStatus.isOffline
          ? `Meal saved offline • ${payload.calories} kcal`
          : `Added ${payload.calories} kcal to ${selectedMealSlot}`
      );
      setIsLogging(false);

      setTimeout(() => {
        setFeedbackMsg(null);
        setCurrentView('search');
        onClose();
      }, 450);
    },
    [isLogging, onMealLogged, selectedMealSlot, onClose, syncStatus.isOffline]
  );

  const handleAddWater = useCallback(
    (deltaMl: number) => {
      const updated = Math.max(0, Math.min(6000, waterMl + deltaMl));
      setWaterMl(updated);
      if (onWaterLogged) {
        onWaterLogged(updated);
      }
      triggerVibrate(30);

      const sign = deltaMl > 0 ? `+${deltaMl}ml` : `${deltaMl}ml`;
      setFeedbackMsg(`${sign} logged! Total: ${(updated / 1000).toFixed(2)}L`);
      setTimeout(() => setFeedbackMsg(null), 1800);

      const todayStr = getLocalDateString();
      getAuthToken()
        .then(async (token) => {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (token) headers['Authorization'] = `Bearer ${token}`;
          const urls = [
            `${API_BASE_URL}/api/mobile/nutrition/water`,
            `${LOCAL_USB_URL}/api/mobile/nutrition/water`,
            `${LOCAL_LAN_URL}/api/mobile/nutrition/water`,
            'http://localhost:3000/api/mobile/nutrition/water',
          ];
          for (const u of urls) {
            try {
              const res = await fetch(u, {
                method: 'POST',
                headers,
                body: JSON.stringify({ date: todayStr, amountMl: deltaMl, waterMl: updated }),
              });
              if (res.ok) break;
            } catch {}
          }
        })
        .catch((e) => console.warn('[Water sync error]:', e));
    },
    [waterMl, onWaterLogged]
  );

  const renderFoodItem = useCallback(
    ({ item }: { item: FoodCatalogItem }) => (
      <FoodResultRow
        food={item}
        searchQuery={searchQuery}
        isSelected={selectedFoodIds.has(item.id)}
        onPress={handleSelectFood}
        onQuickAdd={handleQuickAddFood}
      />
    ),
    [searchQuery, selectedFoodIds, handleSelectFood, handleQuickAddFood]
  );

  const keyExtractor = useCallback((item: FoodCatalogItem) => item.id, []);

  const androidBottomInset =
    Platform.OS === 'android' && keyboardHeight > 0
      ? keyboardHeight
      : Math.max(insets.bottom, 12);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

        <Animated.View
          style={[
            styles.sheetContainer,
            {
              paddingBottom: androidBottomInset,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <View style={styles.dragHandle} />

          {feedbackMsg && (
            <View style={styles.feedbackBanner}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
              <Text style={styles.feedbackText}>{feedbackMsg}</Text>
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 1. SEARCH & BROWSE VIEW                                    */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'search' && (
            <View style={styles.flexContainer}>
              {/* Compact Header: Close (Left) | Log Food (Center) | Meal Selector (Right) */}
              <View style={[styles.headerRow, styles.paddedSection]}>
                <TouchableOpacity
                  onPress={onClose}
                  style={styles.closeBtn}
                  activeOpacity={0.7}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityLabel="Close Log Food"
                >
                  <Ionicons name="close" size={20} color={colors.text.primary} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Log Food</Text>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => setShowSlotPicker((v) => !v)}
                  style={styles.slotPill}
                >
                  <Text style={styles.slotPillText}>{selectedMealSlot}</Text>
                  <Ionicons
                    name={showSlotPicker ? 'chevron-up' : 'chevron-down'}
                    size={13}
                    color={colors.primary}
                    style={{ marginLeft: 3 }}
                  />
                </TouchableOpacity>
              </View>

              {/* Meal Slot Dropdown */}
              {showSlotPicker && (
                <View style={[styles.slotDropdown, styles.paddedSection]}>
                  {ALL_MEAL_SLOTS.map((slot) => {
                    const active = selectedMealSlot === slot;
                    return (
                      <TouchableOpacity
                        key={slot}
                        activeOpacity={0.75}
                        onPress={() => {
                          setSelectedMealSlot(slot);
                          setShowSlotPicker(false);
                        }}
                        style={[
                          styles.slotDropdownItem,
                          active && styles.slotDropdownItemActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.slotDropdownText,
                            active && styles.slotDropdownTextActive,
                          ]}
                        >
                          {slot}
                        </Text>
                        {active && (
                          <Ionicons name="checkmark" size={16} color={colors.primary} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* Large Rounded Search Bar */}
              <View style={[styles.searchBar, styles.paddedSection]}>
                <Ionicons
                  name="search"
                  size={19}
                  color={colors.text.muted}
                  style={{ marginRight: 10 }}
                />
                <RNTextInput
                  ref={searchInputRef}
                  placeholder="Search food or meal..."
                  placeholderTextColor="#9CA3AF"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={styles.searchInput}
                  returnKeyType="search"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery('')}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityLabel="Clear search"
                    style={{ marginRight: 8 }}
                  >
                    <Ionicons name="close-circle" size={18} color="#9CA3AF" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => {
                    setFeedbackMsg('Barcode scanner coming soon — search or use Custom');
                    setTimeout(() => setFeedbackMsg(null), 2200);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Barcode scanner coming soon"
                >
                  <Ionicons name="barcode-outline" size={20} color={colors.text.secondary} />
                </TouchableOpacity>
              </View>

              {/* Filter Tabs: Recent, Favorites, Indian, All (+ existing categories & Custom) */}
              <View style={styles.categoryBarWrap}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.categoryBarContent}
                  keyboardShouldPersistTaps="handled"
                >
                  {ESSENTIAL_FILTERS.map((cat) => {
                    const active = activeCategoryFilter === cat.key;
                    const iconName =
                      cat.key === 'RECENT'
                        ? 'time-outline'
                        : cat.key === 'FAVORITES'
                        ? active
                          ? 'heart'
                          : 'heart-outline'
                        : cat.key === 'ALL'
                        ? 'grid-outline'
                        : null;
                    return (
                      <TouchableOpacity
                        key={cat.key}
                        activeOpacity={0.75}
                        onPress={() => setActiveCategoryFilter(cat.key)}
                        style={[styles.categoryChip, active && styles.categoryChipActive]}
                      >
                        {iconName && (
                          <Ionicons
                            name={iconName as any}
                            size={13}
                            color={active ? '#FFFFFF' : colors.text.secondary}
                            style={{ marginRight: 5 }}
                          />
                        )}
                        <Text
                          style={[
                            styles.categoryChipText,
                            active && styles.categoryChipTextActive,
                          ]}
                        >
                          {cat.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}

                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => {
                      Keyboard.dismiss();
                      setCurrentView('custom');
                    }}
                    style={styles.categoryChip}
                  >
                    <Ionicons
                      name="add"
                      size={14}
                      color={colors.primary}
                      style={{ marginRight: 3 }}
                    />
                    <Text style={[styles.categoryChipText, { color: colors.primary }]}>
                      Custom
                    </Text>
                  </TouchableOpacity>
                </ScrollView>
              </View>

              {/* Recently Logged Horizontal Section */}
              {searchQuery.trim().length === 0 &&
                activeCategoryFilter === 'ALL' &&
                recentFoodItems.length > 0 && (
                  <View style={styles.recentSection}>
                    <View style={[styles.sectionHeaderRow, styles.paddedSection]}>
                      <Text style={styles.sectionHeading}>Recently Logged</Text>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => setActiveCategoryFilter('RECENT')}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={styles.seeAllText}>See All</Text>
                      </TouchableOpacity>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.categoryBarContent}
                      keyboardShouldPersistTaps="handled"
                    >
                      {recentFoodItems.slice(0, 6).map((item) => {
                        const isPicked = selectedFoodIds.has(item.id);
                        return (
                          <TouchableOpacity
                            key={item.id}
                            activeOpacity={0.75}
                            onPress={() => handleSelectFood(item)}
                            style={styles.recentCard}
                          >
                            <View style={styles.recentThumb}>
                              <Ionicons
                                name={getCategoryIconName(item.category) as any}
                                size={16}
                                color={colors.primary}
                              />
                            </View>
                            <Text style={styles.recentCardName} numberOfLines={2}>
                              {item.name}
                            </Text>
                            <TouchableOpacity
                              activeOpacity={0.75}
                              onPress={() => handleQuickAddFood(item)}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              style={[
                                styles.recentAddBtn,
                                isPicked && styles.recentAddBtnActive,
                              ]}
                            >
                              <Ionicons
                                name={isPicked ? 'checkmark' : 'add'}
                                size={15}
                                color={isPicked ? '#FFFFFF' : colors.primary}
                              />
                            </TouchableOpacity>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

              {/* All Foods Section Heading */}
              <View style={[styles.sectionHeaderRow, styles.paddedSection, { marginTop: 2 }]}>
                <Text style={styles.sectionHeading}>
                  {searchQuery.trim().length > 0
                    ? `Results (${searchResults.length})`
                    : activeCategoryFilter === 'ALL'
                    ? 'All Foods'
                    : ESSENTIAL_FILTERS.find((f) => f.key === activeCategoryFilter)?.label ||
                      'All Foods'}
                </Text>
              </View>

              {/* Virtualized Food List */}
              {isSearching && searchResults.length === 0 ? (
                <View style={styles.loadingBox}>
                  <ActivityIndicator size="small" color={colors.primary} />
                </View>
              ) : (
                <FlatList
                  ref={foodListRef}
                  data={searchResults}
                  keyExtractor={keyExtractor}
                  renderItem={renderFoodItem}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  initialNumToRender={12}
                  maxToRenderPerBatch={10}
                  windowSize={7}
                  removeClippedSubviews={Platform.OS === 'android'}
                  contentContainerStyle={[
                    styles.listContent,
                    selectedDrafts.length > 0 && { paddingBottom: 80 },
                  ]}
                  ListEmptyComponent={
                    <View style={styles.emptyBox}>
                      <Ionicons
                        name={
                          activeCategoryFilter === 'FAVORITES'
                            ? 'heart-outline'
                            : activeCategoryFilter === 'RECENT'
                            ? 'time-outline'
                            : 'search-outline'
                        }
                        size={34}
                        color="#D1D5DB"
                      />
                      <Text style={styles.emptyTitle}>
                        {activeCategoryFilter === 'FAVORITES'
                          ? 'No favorite foods yet'
                          : activeCategoryFilter === 'RECENT'
                          ? 'No recently logged foods'
                          : 'No foods matched'}
                      </Text>
                      <Text style={styles.emptySub}>
                        {activeCategoryFilter === 'FAVORITES'
                          ? 'Tap any food and press the heart icon to save favorites.'
                          : activeCategoryFilter === 'RECENT'
                          ? 'Foods you log will appear here for quick repeat logging.'
                          : 'Try another keyword or log a custom food.'}
                      </Text>
                      {activeCategoryFilter !== 'FAVORITES' &&
                        activeCategoryFilter !== 'RECENT' && (
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => setCurrentView('custom')}
                            style={styles.emptyBtn}
                          >
                            <Text style={styles.emptyBtnText}>+ Add Custom Food</Text>
                          </TouchableOpacity>
                        )}
                    </View>
                  }
                />
              )}

              {/* Sticky Selected Foods Bar */}
              <SelectedFoodsBar
                items={selectedDrafts}
                selectedMealSlot={selectedMealSlot}
                isLogging={isLogging}
                onUpdateQuantity={handleUpdateDraftQty}
                onRemoveItem={handleRemoveDraft}
                onLogAll={handleLogAllDrafts}
              />
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 2. FOOD DETAIL & QUANTITY SHEET                            */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'detail' && selectedFood && (
            <View style={[styles.flexContainer, styles.paddedSection]}>
              <FoodDetailSheet
                food={selectedFood}
                selectedMealSlot={selectedMealSlot}
                selectedPortion={selectedPortion}
                onSelectPortion={setSelectedPortion}
                quantity={quantity}
                onChangeQuantity={setQuantity}
                tadkaLevel={tadkaLevel}
                onChangeTadkaLevel={setTadkaLevel}
                gheeLevel={gheeLevel}
                onChangeGheeLevel={setGheeLevel}
                calculatedNutrition={calculatedNutrition}
                isLogging={isLogging}
                isFavorite={favoriteIds.includes(selectedFood.id)}
                onToggleFavorite={handleToggleFavorite}
                onBack={() => setCurrentView('search')}
                onAddToTray={handleAddDetailToTray}
                onLogNow={handleLogConfiguredFood}
              />
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 3. CUSTOM FOOD FORM                                        */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'custom' && (
            <View style={[styles.flexContainer, styles.paddedSection]}>
              <CustomFoodForm
                selectedMealSlot={selectedMealSlot}
                onSelectMealSlot={setSelectedMealSlot}
                isLogging={isLogging}
                onBack={() => setCurrentView('search')}
                onSubmit={handleLogCustomFood}
              />
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 4. WATER LOGGING VIEW (Preserved)                          */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'water' && (
            <View style={[styles.flexContainer, styles.paddedSection]}>
              <View style={styles.headerRow}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={onClose}
                  style={styles.closeBtn}
                >
                  <Ionicons name="close" size={21} color={colors.text.primary} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Daily Hydration</Text>
                <View style={{ width: 34 }} />
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.waterScrollContent}
              >
                <View style={styles.waterHeroBox}>
                  <View style={styles.waterIconCircle}>
                    <Ionicons name="water" size={30} color="#0284C7" />
                  </View>
                  <Text style={styles.waterMainReadout}>
                    {(waterMl / 1000).toFixed(2)}L{' '}
                    <Text style={styles.waterGoalUnit}>/ 3.0L</Text>
                  </Text>
                  <Text style={styles.waterGoalPercentText}>
                    {Math.round((waterMl / waterGoal) * 100)}% of daily water target
                  </Text>
                  <View style={styles.waterBarTrack}>
                    <View
                      style={[
                        styles.waterBarFill,
                        {
                          width: `${Math.min(100, Math.round((waterMl / waterGoal) * 100))}%`,
                        },
                      ]}
                    />
                  </View>
                </View>

                <Text style={styles.waterQuickLabel}>QUICK LOG</Text>
                <View style={styles.waterButtonsRow}>
                  {([250, 500, 750] as const).map((ml) => (
                    <TouchableOpacity
                      key={ml}
                      activeOpacity={0.8}
                      onPress={() => handleAddWater(ml)}
                      style={styles.waterPillBtn}
                    >
                      <Ionicons name="add" size={16} color="#0284C7" />
                      <Text style={styles.waterPillBtnText}>+{ml} ml</Text>
                      <Text style={styles.waterPillBtnSub}>
                        {ml === 250 ? 'Glass' : ml === 500 ? 'Bottle' : 'Shaker'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => handleAddWater(-250)}
                  style={styles.waterUndoRow}
                >
                  <Ionicons name="remove-circle-outline" size={15} color="#6B7280" />
                  <Text style={styles.waterUndoLabel}>Undo -250ml</Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          )}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  backdrop: {
    height: '6%',
  },
  sheetContainer: {
    flex: 1,
    backgroundColor: colors.canvas,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
  },
  paddedSection: {
    marginHorizontal: 16,
  },
  flexContainer: {
    flex: 1,
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.borderDark,
    alignSelf: 'center',
    marginBottom: 8,
  },
  feedbackBanner: {
    position: 'absolute',
    top: 14,
    left: 16,
    right: 16,
    zIndex: 30,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: '#CFE4C4',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primaryDeep,
    marginLeft: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text.primary,
  },
  slotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.brandGreenLight,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  slotPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryDeep,
  },
  customBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  customBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
    marginLeft: 2,
  },
  slotDropdown: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 10,
    overflow: 'hidden',
  },
  slotDropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  slotDropdownItemActive: {
    backgroundColor: colors.brandGreenSoft,
  },
  slotDropdownText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.primary,
  },
  slotDropdownTextActive: {
    fontWeight: '700',
    color: colors.primaryDeep,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 24,
    paddingHorizontal: 14,
    height: 48,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: colors.text.primary,
    paddingVertical: 0,
  },
  categoryBarWrap: {
    marginBottom: 10,
  },
  categoryBarContent: {
    paddingLeft: 16,
    paddingRight: 12,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginRight: 8,
  },
  categoryChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
  },
  categoryChipTextActive: {
    color: '#FFFFFF',
  },
  recentSection: {
    marginBottom: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text.primary,
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  recentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginRight: 10,
    width: 210,
  },
  recentThumb: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#F3F7EE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  recentCardName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text.primary,
    lineHeight: 17,
    marginRight: 6,
  },
  recentAddBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.brandGreenLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentAddBtnActive: {
    backgroundColor: colors.primary,
  },
  resultsMeta: {
    fontSize: 11,
    color: colors.text.muted,
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingBottom: 16,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text.primary,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 13,
    color: colors.text.secondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 14,
  },
  emptyBtn: {
    backgroundColor: colors.brandGreenLight,
    borderRadius: radii.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  emptyBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryDeep,
  },
  waterScrollContent: {
    paddingVertical: 16,
  },
  waterHeroBox: {
    backgroundColor: '#F0F9FF',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    padding: 20,
    alignItems: 'center',
    marginBottom: 18,
  },
  waterIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  waterMainReadout: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0369A1',
  },
  waterGoalUnit: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0284C7',
  },
  waterGoalPercentText: {
    fontSize: 13,
    color: colors.text.secondary,
    marginTop: 4,
    marginBottom: 12,
  },
  waterBarTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E0F2FE',
    overflow: 'hidden',
  },
  waterBarFill: {
    height: '100%',
    backgroundColor: '#0284C7',
    borderRadius: 4,
  },
  waterQuickLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text.secondary,
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  waterButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  waterPillBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  waterPillBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0369A1',
    marginTop: 4,
  },
  waterPillBtnSub: {
    fontSize: 11,
    color: colors.text.muted,
    marginTop: 2,
  },
  waterUndoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  waterUndoLabel: {
    fontSize: 13,
    color: colors.text.muted,
    marginLeft: 5,
  },
});
