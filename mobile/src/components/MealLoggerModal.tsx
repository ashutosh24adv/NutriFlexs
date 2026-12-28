import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { radii } from '../theme/radii';
import { getLocalDateString } from '../utils/date';
import { getAuthToken } from '../services/apiClient';
import { getCandidateApiUrls } from '../config/api';
import { useDiaryStore } from '../store/diaryStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  FoodCatalogItem,
  PortionUnit,
  INDIAN_FOOD_CATALOG,
  normalizeFoodName,
} from '../data/indianFoodCatalog';
import {
  queryFoods,
  logFoodItem,
  initLocalFoodDatabase,
} from '../services/localFoodDb';

// ─────────────────────────────────────────────
// Types & Constants
// ─────────────────────────────────────────────

export type MealSlot =
  | 'Breakfast'
  | 'Morning Snack'
  | 'Lunch'
  | 'Evening Snack'
  | 'Dinner'
  | 'Snacks';

const ALL_MEAL_SLOTS: MealSlot[] = [
  'Breakfast',
  'Morning Snack',
  'Lunch',
  'Evening Snack',
  'Dinner',
];

type CatalogCategoryFilter =
  | 'ALL'
  | 'FITNESS_PROTEIN'
  | 'OATS_CEREALS'
  | 'PEANUT_BUTTER'
  | 'DALS_LEGUMES'
  | 'BREADS'
  | 'FRUITS_SEEDS'
  | 'RICE';

interface CategoryFilterOption {
  key: CatalogCategoryFilter;
  label: string;
  icon: string;
}

const ESSENTIAL_FILTERS: CategoryFilterOption[] = [
  { key: 'ALL', label: 'All', icon: 'apps-outline' },
  { key: 'FITNESS_PROTEIN', label: 'Gym & Protein', icon: 'barbell-outline' },
  { key: 'OATS_CEREALS', label: 'Oats & Cereals', icon: 'nutrition-outline' },
  { key: 'PEANUT_BUTTER', label: 'Peanut Butter', icon: 'heart-outline' },
  { key: 'DALS_LEGUMES', label: 'Dals & Curries', icon: 'restaurant-outline' },
  { key: 'BREADS', label: 'Rotis & Breads', icon: 'pizza-outline' },
  { key: 'FRUITS_SEEDS', label: 'Fruits & Nuts', icon: 'leaf-outline' },
  { key: 'RICE', label: 'Rice & Pulao', icon: 'disc-outline' },
];

type DietFilterOption = 'ALL' | 'VEG' | 'EGGETARIAN' | 'NON_VEG';

type TadkaLevel = 'NONE' | 'HOMESTYLE' | 'STANDARD' | 'DHABA';
type GheeLevel = 'NONE' | 'LIGHT' | 'DESI';

// ─────────────────────────────────────────────
// Props
// ─────────────────────────────────────────────

export interface MealLoggerModalProps {
  visible: boolean;
  onClose: () => void;
  onMealLogged?: (meal: {
    clientLogId?: string;
    id?: string;
    name: string;
    slot: MealSlot;
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  }) => void;
  onWaterLogged?: (newTotalMl: number) => void;
  initialWaterMl?: number;
  waterGoalMl?: number;
  initialMode?: 'search' | 'quick-add' | 'water';
  initialSlot?: MealSlot | string;
}

function triggerVibrate(ms: number = 40) {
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

// ─────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────

export const MealLoggerModal: React.FC<MealLoggerModalProps> = ({
  visible,
  onClose,
  onMealLogged,
  onWaterLogged,
  initialWaterMl = 0,
  waterGoalMl: propWaterGoalMl,
  initialMode = 'search',
  initialSlot = 'Lunch',
}) => {
  const insets = useSafeAreaInsets();
  const { waterGoalMl: storeWaterGoalMl } = useDiaryStore();
  const { user, nutritionGoal } = useAuthStore();
  const authWaterGoal =
    nutritionGoal?.waterGoalMl ||
    (user as any)?.nutritionGoal?.waterGoalMl ||
    (user as any)?.targets?.waterMl ||
    0;
  const waterGoal =
    (propWaterGoalMl && propWaterGoalMl > 0 ? propWaterGoalMl : 0) ||
    (authWaterGoal > 0 ? authWaterGoal : 0) ||
    (storeWaterGoalMl > 0 ? storeWaterGoalMl : 3000);

  // Navigation views: 'search' | 'detail' | 'custom' | 'water'
  const [currentView, setCurrentView] = useState<'search' | 'detail' | 'custom' | 'water'>('search');

  // Meal slot selection
  const [selectedMealSlot, setSelectedMealSlot] = useState<MealSlot>('Lunch');
  const [showSlotPicker, setShowSlotPicker] = useState(false);

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<CatalogCategoryFilter>('ALL');
  const [activeDietFilter, setActiveDietFilter] = useState<DietFilterOption>('ALL');
  const [searchResults, setSearchResults] = useState<FoodCatalogItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Food detail & portion state (MacroFactor & Cronometer Dual-Field Pattern)
  const [selectedFood, setSelectedFood] = useState<FoodCatalogItem | null>(null);
  const [selectedPortion, setSelectedPortion] = useState<PortionUnit | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [tadkaLevel, setTadkaLevel] = useState<TadkaLevel>('HOMESTYLE');
  const [gheeLevel, setGheeLevel] = useState<GheeLevel>('LIGHT');

  // Custom / Quick Add form state
  const [customName, setCustomName] = useState('');
  const [customServing, setCustomServing] = useState('1 serving');
  const [customCals, setCustomCals] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  // Water
  const [waterMl, setWaterMl] = useState(initialWaterMl);

  // Feedback & Logging
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [isLogging, setIsLogging] = useState(false);

  // Animation & Refs
  const searchInputRef = useRef<any>(null);
  const slideAnim = useRef(new Animated.Value(450)).current;

  // 1. Initialize local SQLite on mount
  useEffect(() => {
    initLocalFoodDatabase().catch((err) => {
      console.warn('[MealLoggerModal] Food DB init:', err);
    });
  }, []);

  // Normalize initial slot
  const normalizeSlot = (s?: MealSlot | string): MealSlot => {
    if (!s) return 'Lunch';
    const lower = s.toLowerCase();
    if (lower.includes('breakfast')) return 'Breakfast';
    if (lower.includes('morning')) return 'Morning Snack';
    if (lower.includes('lunch')) return 'Lunch';
    if (lower.includes('evening') || lower.includes('snack')) return 'Evening Snack';
    if (lower.includes('dinner')) return 'Dinner';
    return 'Lunch';
  };

  // Sync water state whenever modal opens or parent initialWaterMl updates
  useEffect(() => {
    if (visible) {
      setWaterMl(Math.max(0, initialWaterMl || 0));
    }
  }, [visible, initialWaterMl]);

  // 2. Open / Close animation and reset state
  useEffect(() => {
    if (visible) {
      const slot = normalizeSlot(initialSlot);
      setSelectedMealSlot(slot);
      setShowSlotPicker(false);
      setCustomError(null);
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
        tension: 65,
        friction: 11,
      }).start();

      executeSearch('', activeCategoryFilter, activeDietFilter);

      const timer = setTimeout(() => {
        if (initialMode === 'search') {
          searchInputRef.current?.focus();
        }
      }, 200);
      return () => clearTimeout(timer);
    } else {
      slideAnim.setValue(450);
      setSelectedFood(null);
      setSearchQuery('');
      setShowSlotPicker(false);
      setCustomError(null);
      setFeedbackMsg(null);
    }
  }, [visible, initialMode, initialSlot, slideAnim]);

  // 3. Fast offline search query
  const executeSearch = useCallback(
    async (text: string, category: CatalogCategoryFilter, diet: DietFilterOption) => {
      setIsSearching(true);
      try {
        const results = await queryFoods(text, {
          category: category !== 'ALL' ? category : undefined,
          dietType: diet !== 'ALL' ? diet : undefined,
          limit: 30,
        });
        setSearchResults(results);
      } catch (err) {
        console.warn('[executeSearch error]:', err);
        setSearchResults(INDIAN_FOOD_CATALOG.slice(0, 20));
      } finally {
        setIsSearching(false);
      }
    },
    []
  );

  // Debounced search on query or filter changes
  useEffect(() => {
    const timer = setTimeout(() => {
      executeSearch(searchQuery, activeCategoryFilter, activeDietFilter);
    }, 70);
    return () => clearTimeout(timer);
  }, [searchQuery, activeCategoryFilter, activeDietFilter, executeSearch]);

  // 4. Select food item -> transition to clean detail view
  const handleSelectFood = useCallback((food: FoodCatalogItem) => {
    setSelectedFood(food);
    const initialPortion =
      food.portionUnits && food.portionUnits.length > 0 ? food.portionUnits[0] : null;
    setSelectedPortion(initialPortion);
    setQuantity('1');

    if (food.category === 'DALS_LEGUMES' || food.category === 'SABZI') {
      setTadkaLevel('HOMESTYLE');
    } else {
      setTadkaLevel('NONE');
    }

    const nameLower = food.name.toLowerCase();
    if (
      food.category === 'BREADS' ||
      nameLower.includes('roti') ||
      nameLower.includes('paratha') ||
      nameLower.includes('phulka')
    ) {
      setGheeLevel('LIGHT');
    } else {
      setGheeLevel('NONE');
    }

    setCurrentView('detail');
  }, []);

  // 5. Reactive Macro & Portion Recalculation (MacroFactor Pattern)
  const calculatedNutrition = useMemo(() => {
    if (!selectedFood) {
      return { grams: 0, calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    }

    const qty = Math.max(0.1, parseFloat(quantity) || 1);
    const unitGrams = selectedPortion ? selectedPortion.grams : selectedFood.defaultServingSize || 100;
    const totalGrams = Math.round(unitGrams * qty);
    const factor = totalGrams / 100;

    let cals = selectedFood.caloriesPer100g * factor;
    let p = selectedFood.protein * factor;
    let c = selectedFood.carbohydrates * factor;
    let f = selectedFood.fat * factor;
    let fib = (selectedFood.fiber || 0) * factor;

    // Cooking fat / Tadka adjustment for Indian curries & dals
    if (selectedFood.category === 'DALS_LEGUMES' || selectedFood.category === 'SABZI') {
      if (tadkaLevel === 'HOMESTYLE') {
        cals += 22 * qty;
        f += 2.5 * qty;
      } else if (tadkaLevel === 'STANDARD') {
        cals += 65 * qty;
        f += 7.0 * qty;
      } else if (tadkaLevel === 'DHABA') {
        cals += 120 * qty;
        f += 13.5 * qty;
      }
    }

    // Ghee / Butter adjustment for Indian rotis
    const nameLower = selectedFood.name.toLowerCase();
    if (
      selectedFood.category === 'BREADS' ||
      nameLower.includes('roti') ||
      nameLower.includes('paratha') ||
      nameLower.includes('phulka')
    ) {
      if (gheeLevel === 'LIGHT') {
        cals += 22 * qty;
        f += 2.5 * qty;
      } else if (gheeLevel === 'DESI') {
        cals += 45 * qty;
        f += 5.0 * qty;
      }
    }

    return {
      grams: totalGrams,
      calories: Math.round(cals),
      protein: Math.round(p * 10) / 10,
      carbs: Math.round(c * 10) / 10,
      fat: Math.round(f * 10) / 10,
      fiber: Math.round(fib * 10) / 10,
    };
  }, [selectedFood, selectedPortion, quantity, tadkaLevel, gheeLevel]);

  // 6. Food logging submit handler
  const handleLogConfiguredFood = useCallback(async () => {
    if (!selectedFood || isLogging) return;
    setIsLogging(true);
    triggerVibrate(40);

    const portionName = selectedPortion ? selectedPortion.name : 'serving';
    const qtyVal = Math.max(0.1, parseFloat(quantity) || 1);
    const cleanName = normalizeFoodName(selectedFood.name);
    const displayName = `${cleanName} (${qtyVal}x ${portionName})`;

    let resolvedId: string | undefined;
    try {
      const logRes = await logFoodItem({
        foodItem: { ...selectedFood, name: cleanName },
        mealType: selectedMealSlot.toUpperCase(),
        quantity: qtyVal,
        unit: selectedPortion ? selectedPortion.unit : 'serving',
        grams: calculatedNutrition.grams,
        calories: calculatedNutrition.calories,
        protein: calculatedNutrition.protein,
        carbs: calculatedNutrition.carbs,
        fat: calculatedNutrition.fat,
        tadkaLevel,
        gheeApplied: gheeLevel !== 'NONE',
      });
      if (logRes?.log?.id && !String(logRes.log.id).startsWith('local_')) {
        resolvedId = String(logRes.log.id);
      }
    } catch (err) {
      console.log('[logFoodItem background error]', err);
    }

    if (onMealLogged) {
      onMealLogged({
        id: resolvedId,
        clientLogId: resolvedId,
        name: displayName,
        slot: selectedMealSlot,
        calories: calculatedNutrition.calories,
        protein: calculatedNutrition.protein,
        carbs: calculatedNutrition.carbs,
        fat: calculatedNutrition.fat,
      });
    }

    setFeedbackMsg(`✓ Added ${calculatedNutrition.calories} kcal to ${selectedMealSlot}`);
    setIsLogging(false);

    setTimeout(() => {
      setFeedbackMsg(null);
      setSelectedFood(null);
      setCurrentView('search');
      onClose();
    }, 450);
  }, [
    selectedFood,
    selectedPortion,
    quantity,
    selectedMealSlot,
    calculatedNutrition,
    tadkaLevel,
    gheeLevel,
    onMealLogged,
    onClose,
    isLogging,
  ]);

  // 7. Custom / Quick Add submit handler
  const handleLogCustomFood = useCallback(async () => {
    if (isLogging) return;
    const name = customName.trim();
    if (!name) {
      setCustomError('Please enter a meal name.');
      return;
    }

    const rawCals = customCals.trim();
    const cals = Number(rawCals);
    if (!rawCals || !Number.isFinite(cals) || cals < 0 || cals > 20000) {
      setCustomError('Please enter valid calories (0 – 20,000 kcal).');
      return;
    }

    const parseOptionalMacro = (raw: string, label: string): number | null => {
      const trimmed = raw.trim();
      if (!trimmed) return 0;
      const num = Number(trimmed);
      if (!Number.isFinite(num) || num < 0 || num > 2000) {
        setCustomError(`Please enter a valid ${label} amount (0 – 2,000g).`);
        return null;
      }
      return Math.round(num * 10) / 10;
    };

    const p = parseOptionalMacro(customProtein, 'protein');
    if (p === null) return;
    const c = parseOptionalMacro(customCarbs, 'carbs');
    if (c === null) return;
    const f = parseOptionalMacro(customFat, 'fat');
    if (f === null) return;

    setCustomError(null);
    setIsLogging(true);
    triggerVibrate(40);

    const roundedCals = Math.round(cals);
    let resolvedId: string | undefined;

    try {
      const token = await getAuthToken();
      if (token) {
        const todayStr = getLocalDateString();
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        };
        const urls = getCandidateApiUrls('/api/mobile/nutrition/food-log');
        for (const u of urls) {
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 3000);
            const res = await fetch(u, {
              method: 'POST',
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                foodName: name,
                foodNameSnapshot: name,
                title: name,
                mealType: selectedMealSlot.toUpperCase(),
                slot: selectedMealSlot,
                calories: roundedCals,
                protein: p,
                carbohydrates: c,
                fat: f,
                quantity: 1,
                unit: customServing.trim() || 'serving',
                date: todayStr,
                dateKey: todayStr,
              }),
            });
            clearTimeout(timer);
            if (res.ok) {
              const json = await res.json().catch(() => null);
              if (json?.log?.id) {
                resolvedId = String(json.log.id);
              }
              break;
            }
          } catch {}
        }
      }
    } catch (e) {
      console.warn('[CustomLog error]:', e);
    } finally {
      setIsLogging(false);
    }

    if (onMealLogged) {
      onMealLogged({
        id: resolvedId,
        name,
        slot: selectedMealSlot,
        calories: roundedCals,
        protein: p,
        carbs: c,
        fat: f,
      });
    }

    setFeedbackMsg(`✓ Added ${roundedCals} kcal to ${selectedMealSlot}`);
    setTimeout(() => {
      setFeedbackMsg(null);
      setCustomName('');
      setCustomCals('');
      setCustomProtein('');
      setCustomCarbs('');
      setCustomFat('');
      setCustomError(null);
      setCurrentView('search');
      onClose();
    }, 450);
  }, [
    isLogging,
    customName,
    customServing,
    customCals,
    customProtein,
    customCarbs,
    customFat,
    selectedMealSlot,
    onMealLogged,
    onClose,
  ]);

  // 8. Water logging (single clean 'set' POST — eliminates negative amountMl 400 and double POST race)
  const handleAddWater = useCallback(
    async (deltaMl: number) => {
      const updated = Math.max(0, Math.min(6000, waterMl + deltaMl));
      setWaterMl(updated);
      triggerVibrate(30);

      const sign = deltaMl > 0 ? `+${deltaMl}ml` : `${deltaMl}ml`;
      setFeedbackMsg(`${sign} logged! Total: ${(updated / 1000).toFixed(2)}L`);
      setTimeout(() => setFeedbackMsg(null), 2000);

      try {
        const token = await getAuthToken();
        if (token) {
          const todayStr = getLocalDateString();
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          };
          const urls = getCandidateApiUrls('/api/mobile/nutrition/water');
          for (const u of urls) {
            try {
              const res = await fetch(u, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  date: todayStr,
                  totalMl: updated,
                  waterMl: updated,
                  mode: 'set',
                }),
              });
              if (res.ok) break;
            } catch {}
          }
        }
      } catch (e) {
        console.warn('[Water sync error]:', e);
      }

      if (onWaterLogged) {
        onWaterLogged(updated);
      }
    },
    [waterMl, onWaterLogged]
  );

  const isDalOrSabzi =
    selectedFood?.category === 'DALS_LEGUMES' || selectedFood?.category === 'SABZI';
  const isBreadOrRoti =
    selectedFood?.category === 'BREADS' ||
    selectedFood?.name.toLowerCase().includes('roti') ||
    selectedFood?.name.toLowerCase().includes('paratha') ||
    selectedFood?.name.toLowerCase().includes('phulka');

  // Diet badge dot color helper
  const getDietDotColor = (diet?: string) => {
    switch (diet) {
      case 'NON_VEG':
        return '#EF4444';
      case 'EGGETARIAN':
        return '#EAB308';
      case 'VEGAN':
      case 'VEG':
      default:
        return '#22C55E';
    }
  };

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
            { paddingBottom: Math.max(20, insets.bottom + 12), transform: [{ translateY: slideAnim }] },
          ]}
        >
          {/* Top Drag Handle */}
          <View style={styles.dragHandle} />

          {/* Feedback Banner */}
          {feedbackMsg && (
            <View style={styles.feedbackBanner}>
              <Ionicons name="checkmark-circle" size={16} color="#2F7D16" style={{ marginRight: 6 }} />
              <Text style={styles.feedbackText}>{feedbackMsg}</Text>
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 1. SEARCH & BROWSE VIEW                                    */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'search' && (
            <View style={{ flex: 1 }}>
              {/* Clean Top Navigation Bar */}
              <View style={styles.navBar}>
                <TouchableOpacity
                  onPress={onClose}
                  style={styles.navIconBtn}
                  activeOpacity={0.7}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={22} color="#1F2937" />
                </TouchableOpacity>

                {/* Meal Slot Selector Pill */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setShowSlotPicker(!showSlotPicker)}
                  style={styles.slotPickerPill}
                >
                  <Ionicons name="time-outline" size={14} color="#2F7D16" style={{ marginRight: 5 }} />
                  <Text style={styles.slotPickerPillText}>{selectedMealSlot}</Text>
                  <Ionicons
                    name={showSlotPicker ? 'chevron-up' : 'chevron-down'}
                    size={14}
                    color="#2F7D16"
                    style={{ marginLeft: 4 }}
                  />
                </TouchableOpacity>

                {/* Quick Add Custom Food Action */}
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setCurrentView('custom')}
                  style={styles.quickAddPillBtn}
                >
                  <Ionicons name="add" size={14} color="#2F7D16" style={{ marginRight: 2 }} />
                  <Text style={styles.quickAddPillText}>Custom</Text>
                </TouchableOpacity>
              </View>

              {/* Slot Dropdown Menu (If opened) */}
              {showSlotPicker && (
                <View style={styles.slotDropdownMenu}>
                  {ALL_MEAL_SLOTS.map((slot) => {
                    const isSelected = selectedMealSlot === slot;
                    return (
                      <TouchableOpacity
                        key={slot}
                        activeOpacity={0.7}
                        onPress={() => {
                          setSelectedMealSlot(slot);
                          setShowSlotPicker(false);
                        }}
                        style={[styles.slotDropdownItem, isSelected && styles.slotDropdownItemActive]}
                      >
                        <Text
                          style={[
                            styles.slotDropdownText,
                            isSelected && styles.slotDropdownTextActive,
                          ]}
                        >
                          {slot}
                        </Text>
                        {isSelected && <Ionicons name="checkmark" size={16} color="#2F7D16" />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* Minimalist Search Bar (Yazio / MacroFactor Pattern) */}
              <View style={styles.searchBar}>
                <Ionicons name="search" size={18} color="#6B7280" style={{ marginRight: 10 }} />
                <RNTextInput
                  ref={searchInputRef}
                  placeholder="Search 3,000+ foods (e.g. Oats, Whey, Dal)..."
                  placeholderTextColor="#9CA3AF"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={styles.searchInput}
                  returnKeyType="search"
                  autoCapitalize="none"
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery('')}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="close-circle" size={18} color="#9CA3AF" />
                  </TouchableOpacity>
                )}
              </View>

              {/* Essential Category Filter Pills */}
              <View style={styles.filterBarContainer}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.filterChipRow}
                >
                  {ESSENTIAL_FILTERS.map((cat) => {
                    const isSelected = activeCategoryFilter === cat.key;
                    return (
                      <TouchableOpacity
                        key={cat.key}
                        onPress={() => setActiveCategoryFilter(cat.key)}
                        style={[styles.filterChip, isSelected && styles.filterChipActive]}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            isSelected && styles.filterChipTextActive,
                          ]}
                        >
                          {cat.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Section Header: Popular Staples or Search Results */}
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeaderTitle}>
                  {searchQuery.trim().length > 0
                    ? `Results (${searchResults.length})`
                    : 'Popular & Fitness Staples'}
                </Text>
                {searchQuery.trim().length === 0 && (
                  <Text style={styles.sectionHeaderMeta}>3,000+ Verified Items</Text>
                )}
              </View>

              {/* Food List View */}
              {isSearching ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="small" color="#2F7D16" />
                </View>
              ) : (
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={styles.foodListContent}
                  keyboardShouldPersistTaps="handled"
                >
                  {searchResults.map((food, idx) => {
                    const dotColor = getDietDotColor(food.dietType);
                    const hasPortions = food.portionUnits && food.portionUnits.length > 0;
                    const servingGrams = hasPortions
                      ? food.portionUnits[0].grams
                      : food.defaultServingSize || 100;
                    const servingText = hasPortions
                      ? food.portionUnits[0].name
                      : `${servingGrams}g`;
                    const scale = servingGrams / 100;
                    const scaledCals = Math.round(food.caloriesPer100g * scale);
                    const scaledProtein = Math.round(food.protein * scale * 10) / 10;
                    const scaledCarbs = Math.round(food.carbohydrates * scale * 10) / 10;
                    const cleanName = normalizeFoodName(food.name);

                    return (
                      <TouchableOpacity
                        key={food.id || `f_${idx}`}
                        activeOpacity={0.65}
                        onPress={() => handleSelectFood({ ...food, name: cleanName })}
                        style={styles.foodRowItem}
                      >
                        {/* Diet Dot */}
                        <View style={styles.dietDotContainer}>
                          <View style={[styles.dietDotIndicator, { backgroundColor: dotColor }]} />
                        </View>

                        {/* Title & Serving / Macro Subtitle (scaled to displayed serving size) */}
                        <View style={styles.foodRowTextCol}>
                          <Text style={styles.foodRowName} numberOfLines={1}>
                            {cleanName}
                          </Text>
                          <Text style={styles.foodRowSubtitle} numberOfLines={1}>
                            {servingText} •{' '}
                            <Text style={styles.foodRowCalories}>
                              {scaledCals} kcal
                            </Text>
                            {'  '}P: {scaledProtein}g • C: {scaledCarbs}g
                          </Text>
                        </View>

                        {/* Right Chevron */}
                        <View style={styles.foodRowRight}>
                          <Ionicons name="chevron-forward" size={17} color="#D1D5DB" />
                        </View>
                      </TouchableOpacity>
                    );
                  })}

                  {searchResults.length === 0 && (
                    <View style={styles.emptyContainer}>
                      <Ionicons name="search-outline" size={40} color="#D1D5DB" />
                      <Text style={styles.emptyTitle}>No matching food found</Text>
                      <Text style={styles.emptySub}>
                        Try searching generic staples like &apos;oats&apos;, &apos;chicken&apos;, or add a custom meal.
                      </Text>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => setCurrentView('custom')}
                        style={styles.emptyCustomBtn}
                      >
                        <Text style={styles.emptyCustomBtnText}>+ Add Custom Food</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </ScrollView>
              )}
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 2. FOOD DETAIL & PORTION VIEW (MacroFactor Pattern)         */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'detail' && selectedFood && (
            <View style={{ flex: 1 }}>
              {/* Clean Back Nav */}
              <View style={styles.detailNavBar}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => setCurrentView('search')}
                  style={styles.backBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="arrow-back" size={20} color="#1F2937" />
                  <Text style={styles.backBtnText}>Search</Text>
                </TouchableOpacity>

                <View style={styles.verifiedBadge}>
                  <Ionicons name="shield-checkmark" size={13} color="#2F7D16" style={{ marginRight: 4 }} />
                  <Text style={styles.verifiedBadgeText}>Verified FSSAI</Text>
                </View>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.detailScrollContent}
                keyboardShouldPersistTaps="handled"
              >
                {/* Hero Card */}
                <View style={styles.heroCard}>
                  <Text style={styles.heroTitle}>{normalizeFoodName(selectedFood.name)}</Text>
                  {selectedFood.hindiName ? (
                    <Text style={styles.heroSubtitle}>{selectedFood.hindiName}</Text>
                  ) : (
                    <Text style={styles.heroSubtitle}>
                      {selectedFood.category.replace(/_/g, ' ')}
                    </Text>
                  )}
                </View>

                {/* Dual-Field Controls: Measure Unit & Quantity */}
                <View style={styles.portionSection}>
                  {/* Measure / Serving Unit Picker */}
                  <Text style={styles.fieldSectionLabel}>SELECT MEASURE / SERVING</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.portionUnitsRow}
                  >
                    {selectedFood.portionUnits && selectedFood.portionUnits.length > 0 ? (
                      selectedFood.portionUnits.map((portion) => {
                        const isPicked = selectedPortion?.unit === portion.unit;
                        return (
                          <TouchableOpacity
                            key={portion.unit}
                            activeOpacity={0.75}
                            onPress={() => setSelectedPortion(portion)}
                            style={[styles.measurePill, isPicked && styles.measurePillActive]}
                          >
                            <Text
                              style={[
                                styles.measurePillText,
                                isPicked && styles.measurePillTextActive,
                              ]}
                            >
                              {portion.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })
                    ) : (
                      <View style={[styles.measurePill, styles.measurePillActive]}>
                        <Text style={[styles.measurePillText, styles.measurePillTextActive]}>
                          Standard (100g)
                        </Text>
                      </View>
                    )}
                  </ScrollView>

                  {/* Quantity Stepper Row */}
                  <Text style={[styles.fieldSectionLabel, { marginTop: spacing.md }]}>
                    QUANTITY
                  </Text>
                  <View style={styles.stepperContainer}>
                    <View style={styles.stepperRow}>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => {
                          const cur = parseFloat(quantity) || 1;
                          if (cur > 0.5) {
                            setQuantity((cur - 0.5).toFixed(1).replace(/\.0$/, ''));
                          }
                        }}
                        style={styles.stepperActionBtn}
                      >
                        <Ionicons name="remove" size={20} color="#2F7D16" />
                      </TouchableOpacity>

                      <View style={styles.stepperValueCol}>
                        <RNTextInput
                          keyboardType="decimal-pad"
                          value={quantity}
                          onChangeText={setQuantity}
                          style={styles.stepperNumberInput}
                        />
                        <Text style={styles.stepperUnitLabel}>
                          × {selectedPortion ? selectedPortion.name : 'serving'}
                        </Text>
                      </View>

                      <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => {
                          const cur = parseFloat(quantity) || 1;
                          setQuantity((cur + 0.5).toFixed(1).replace(/\.0$/, ''));
                        }}
                        style={styles.stepperActionBtn}
                      >
                        <Ionicons name="add" size={20} color="#2F7D16" />
                      </TouchableOpacity>
                    </View>

                    {/* Quick Multiplier Chips */}
                    <View style={styles.multiplierChipsRow}>
                      {['0.5', '1', '1.5', '2'].map((q) => (
                        <TouchableOpacity
                          key={q}
                          onPress={() => setQuantity(q)}
                          style={[
                            styles.multiplierChip,
                            quantity === q && styles.multiplierChipActive,
                          ]}
                          activeOpacity={0.7}
                        >
                          <Text
                            style={[
                              styles.multiplierChipText,
                              quantity === q && styles.multiplierChipTextActive,
                            ]}
                          >
                            {q}x
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                </View>

                {/* Indian Cooking Fat Tuning (For Dal & Sabzi) */}
                {isDalOrSabzi && (
                  <View style={styles.tuningSection}>
                    <Text style={styles.tuningTitle}>INDIAN TADKA / COOKING OIL</Text>
                    <View style={styles.tuningGrid}>
                      {(
                        [
                          { key: 'NONE', label: 'Boiled / No Tadka', extra: '+0 kcal' },
                          { key: 'HOMESTYLE', label: 'Homestyle (0.5 tsp)', extra: '+22 kcal' },
                          { key: 'STANDARD', label: 'Standard (1 tsp)', extra: '+65 kcal' },
                          { key: 'DHABA', label: 'Dhaba Rich (1 tbsp)', extra: '+120 kcal' },
                        ] as const
                      ).map((opt) => {
                        const isSelected = tadkaLevel === opt.key;
                        return (
                          <TouchableOpacity
                            key={opt.key}
                            onPress={() => setTadkaLevel(opt.key)}
                            style={[styles.tuningPill, isSelected && styles.tuningPillActive]}
                            activeOpacity={0.75}
                          >
                            <Text
                              style={[
                                styles.tuningPillLabel,
                                isSelected && styles.tuningPillLabelActive,
                              ]}
                            >
                              {opt.label}
                            </Text>
                            <Text
                              style={[
                                styles.tuningPillExtra,
                                isSelected && styles.tuningPillExtraActive,
                              ]}
                            >
                              {opt.extra}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* Ghee Application Tuning (For Roti & Phulka) */}
                {isBreadOrRoti && (
                  <View style={styles.tuningSection}>
                    <Text style={styles.tuningTitle}>GHEE TOPPING</Text>
                    <View style={styles.tuningGrid}>
                      {(
                        [
                          { key: 'NONE', label: 'Dry (No Ghee)', extra: '+0 kcal' },
                          { key: 'LIGHT', label: 'Light Ghee (0.5 tsp)', extra: '+22 kcal' },
                          { key: 'DESI', label: 'Desi Ghee (1 tsp)', extra: '+45 kcal' },
                        ] as const
                      ).map((opt) => {
                        const isSelected = gheeLevel === opt.key;
                        return (
                          <TouchableOpacity
                            key={opt.key}
                            onPress={() => setGheeLevel(opt.key)}
                            style={[styles.tuningPill, isSelected && styles.tuningPillActive]}
                            activeOpacity={0.75}
                          >
                            <Text
                              style={[
                                styles.tuningPillLabel,
                                isSelected && styles.tuningPillLabelActive,
                              ]}
                            >
                              {opt.label}
                            </Text>
                            <Text
                              style={[
                                styles.tuningPillExtra,
                                isSelected && styles.tuningPillExtraActive,
                              ]}
                            >
                              {opt.extra}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {/* Macronutrient Breakdown Card (Cronometer & MacroFactor Pattern) */}
                <View style={styles.macroCard}>
                  <View style={styles.macroHeaderRow}>
                    <View>
                      <Text style={styles.macroCaloriesLabel}>CALORIES</Text>
                      <Text style={styles.macroCaloriesValue}>
                        {calculatedNutrition.calories}{' '}
                        <Text style={styles.macroCaloriesSub}>Cal</Text>
                      </Text>
                    </View>
                    <View style={styles.netWeightPill}>
                      <Text style={styles.netWeightText}>
                        Net wt: {calculatedNutrition.grams} g
                      </Text>
                    </View>
                  </View>

                  <View style={styles.macroDivider} />

                  <View style={styles.macroRowsContainer}>
                    <View style={styles.macroStatRow}>
                      <View style={styles.macroStatLeft}>
                        <View style={[styles.macroIconDot, { backgroundColor: '#2F7D16' }]} />
                        <Text style={styles.macroStatName}>Protein</Text>
                      </View>
                      <Text style={styles.macroStatValue}>
                        {calculatedNutrition.protein} g
                      </Text>
                    </View>

                    <View style={styles.macroStatRow}>
                      <View style={styles.macroStatLeft}>
                        <View style={[styles.macroIconDot, { backgroundColor: '#F59E0B' }]} />
                        <Text style={styles.macroStatName}>Carbohydrates</Text>
                      </View>
                      <Text style={styles.macroStatValue}>
                        {calculatedNutrition.carbs} g
                      </Text>
                    </View>

                    <View style={styles.macroStatRow}>
                      <View style={styles.macroStatLeft}>
                        <View style={[styles.macroIconDot, { backgroundColor: '#EA580C' }]} />
                        <Text style={styles.macroStatName}>Fats</Text>
                      </View>
                      <Text style={styles.macroStatValue}>{calculatedNutrition.fat} g</Text>
                    </View>

                    <View style={styles.macroStatRow}>
                      <View style={styles.macroStatLeft}>
                        <View style={[styles.macroIconDot, { backgroundColor: '#0284C7' }]} />
                        <Text style={styles.macroStatName}>Dietary Fiber</Text>
                      </View>
                      <Text style={styles.macroStatValue}>
                        {calculatedNutrition.fiber} g
                      </Text>
                    </View>
                  </View>
                </View>
              </ScrollView>

              {/* Sticky Bottom Action Button */}
              <View style={styles.bottomBarContainer}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleLogConfiguredFood}
                  disabled={isLogging}
                  style={styles.primaryActionButton}
                >
                  {isLogging ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryActionButtonText}>
                      ADD TO {selectedMealSlot.toUpperCase()} • {calculatedNutrition.calories} CAL
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 3. CUSTOM / QUICK ADD VIEW                                 */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'custom' && (
            <View style={{ flex: 1 }}>
              <View style={styles.detailNavBar}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => setCurrentView('search')}
                  style={styles.backBtn}
                >
                  <Ionicons name="arrow-back" size={20} color="#1F2937" />
                  <Text style={styles.backBtnText}>Back</Text>
                </TouchableOpacity>
                <Text style={styles.navBarCenterTitle}>Quick Add Custom Meal</Text>
                <View style={{ width: 40 }} />
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.customScrollContent}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.fieldSectionLabel}>MEAL SLOT</Text>
                <View style={styles.slotPillRow}>
                  {ALL_MEAL_SLOTS.map((slot) => {
                    const isSelected = selectedMealSlot === slot;
                    return (
                      <TouchableOpacity
                        key={slot}
                        activeOpacity={0.75}
                        onPress={() => setSelectedMealSlot(slot)}
                        style={[styles.customSlotChip, isSelected && styles.customSlotChipActive]}
                      >
                        <Text
                          style={[
                            styles.customSlotChipText,
                            isSelected && styles.customSlotChipTextActive,
                          ]}
                        >
                          {slot}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.fieldSectionLabel, { marginTop: spacing.md }]}>
                  FOOD DETAILS
                </Text>
                <RNTextInput
                  placeholder="Food Name (e.g. Homemade Chicken Curry)"
                  placeholderTextColor="#9CA3AF"
                  value={customName}
                  onChangeText={setCustomName}
                  style={styles.customInputBox}
                />
                <RNTextInput
                  placeholder="Serving description (e.g. 1 bowl, 200g)"
                  placeholderTextColor="#9CA3AF"
                  value={customServing}
                  onChangeText={setCustomServing}
                  style={styles.customInputBox}
                />

                <Text style={[styles.fieldSectionLabel, { marginTop: spacing.md }]}>
                  NUTRITION METRICS
                </Text>
                {customError && (
                  <View style={styles.customErrorBox}>
                    <Ionicons name="alert-circle" size={15} color="#B91C1C" style={{ marginRight: 6 }} />
                    <Text style={styles.customErrorText}>{customError}</Text>
                  </View>
                )}
                <View style={styles.customMetricsGrid}>
                  <View style={styles.customMetricCol}>
                    <Text style={styles.metricInputLabel}>Calories (kcal)</Text>
                    <RNTextInput
                      placeholder="250"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={customCals}
                      onChangeText={setCustomCals}
                      style={styles.customMetricInput}
                    />
                  </View>
                  <View style={styles.customMetricCol}>
                    <Text style={[styles.metricInputLabel, { color: '#2F7D16' }]}>Protein (g)</Text>
                    <RNTextInput
                      placeholder="20"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={customProtein}
                      onChangeText={setCustomProtein}
                      style={[styles.customMetricInput, { borderColor: '#2F7D16' }]}
                    />
                  </View>
                </View>

                <View style={styles.customMetricsGrid}>
                  <View style={styles.customMetricCol}>
                    <Text style={[styles.metricInputLabel, { color: '#B45309' }]}>Carbs (g)</Text>
                    <RNTextInput
                      placeholder="30"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={customCarbs}
                      onChangeText={setCustomCarbs}
                      style={[styles.customMetricInput, { borderColor: '#F59E0B' }]}
                    />
                  </View>
                  <View style={styles.customMetricCol}>
                    <Text style={[styles.metricInputLabel, { color: '#EA580C' }]}>Fat (g)</Text>
                    <RNTextInput
                      placeholder="8"
                      placeholderTextColor="#9CA3AF"
                      keyboardType="numeric"
                      value={customFat}
                      onChangeText={setCustomFat}
                      style={[styles.customMetricInput, { borderColor: '#EA580C' }]}
                    />
                  </View>
                </View>
              </ScrollView>

              <View style={styles.bottomBarContainer}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleLogCustomFood}
                  disabled={!customName.trim() || !customCals.trim() || isLogging}
                  style={[
                    styles.primaryActionButton,
                    (!customName.trim() || !customCals.trim() || isLogging) && { backgroundColor: '#D1D5DB' },
                  ]}
                >
                  {isLogging ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.primaryActionButtonText}>
                      LOG TO {selectedMealSlot.toUpperCase()}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* ═════════════════════════════════════════════════════════ */}
          {/* 4. WATER LOGGING VIEW (Hydration)                          */}
          {/* ═════════════════════════════════════════════════════════ */}
          {currentView === 'water' && (
            <View style={{ flex: 1 }}>
              <View style={styles.detailNavBar}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={onClose}
                  style={styles.backBtn}
                >
                  <Ionicons name="close" size={20} color="#1F2937" />
                  <Text style={styles.backBtnText}>Close</Text>
                </TouchableOpacity>
                <Text style={styles.navBarCenterTitle}>Daily Hydration</Text>
                <View style={{ width: 40 }} />
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.waterScrollContent}
              >
                <View style={styles.waterHeroBox}>
                  <View style={styles.waterIconCircle}>
                    <Ionicons name="water" size={32} color="#0284C7" />
                  </View>
                  <Text style={styles.waterMainReadout}>
                    {(waterMl / 1000).toFixed(2)}L{' '}
                    <Text style={styles.waterGoalUnit}>/ {(waterGoal / 1000).toFixed(1)}L</Text>
                  </Text>
                  <Text style={styles.waterGoalPercentText}>
                    {waterGoal > 0 ? Math.round((waterMl / waterGoal) * 100) : 0}% of daily water target
                  </Text>
                  <View style={styles.waterBarTrack}>
                    <View
                      style={[
                        styles.waterBarFill,
                        { width: `${waterGoal > 0 ? Math.min(100, Math.round((waterMl / waterGoal) * 100)) : 0}%` },
                      ]}
                    />
                  </View>
                </View>

                <Text style={styles.fieldSectionLabel}>1-TAP QUICK LOG</Text>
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
                  disabled={waterMl <= 0}
                  onPress={() => handleAddWater(-250)}
                  style={[styles.waterUndoRow, waterMl <= 0 && { opacity: 0.4 }]}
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

// ─────────────────────────────────────────────
// Styles
// ─────────────────────────────────────────────

const FOREST = '#2F7D16';

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 20,
    maxHeight: '94%',
    height: '92%',
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: '#E5E7E2',
    alignSelf: 'center',
    marginBottom: 8,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.md,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: FOREST,
  },

  // Navigation Bar (Search View)
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    marginBottom: 10,
  },
  navIconBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.round,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotPickerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  slotPickerPillText: {
    fontSize: 13,
    fontWeight: typography.weights.bold,
    color: FOREST,
  },
  quickAddPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  quickAddPillText: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: FOREST,
  },

  // Slot Dropdown Menu
  slotDropdownMenu: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 10,
    padding: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  slotDropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.md,
  },
  slotDropdownItemActive: {
    backgroundColor: '#EAF4E3',
  },
  slotDropdownText: {
    fontSize: 13,
    color: '#374151',
    fontWeight: typography.weights.medium,
  },
  slotDropdownTextActive: {
    color: FOREST,
    fontWeight: typography.weights.bold,
  },

  // Search Bar
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F3F4F6',
    borderRadius: radii.lg,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#111111',
  },

  // Filter Bar
  filterBarContainer: {
    marginBottom: 8,
  },
  filterChipRow: {
    gap: 6,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  filterChipActive: {
    backgroundColor: FOREST,
    borderColor: FOREST,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: '#4B5563',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: typography.weights.bold,
  },

  // Section Header
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    marginBottom: 4,
  },
  sectionHeaderTitle: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: '#6B7280',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionHeaderMeta: {
    fontSize: 11,
    color: '#9CA3AF',
  },

  // Food List
  foodListContent: {
    paddingBottom: 24,
  },
  foodRowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  dietDotContainer: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dietDotIndicator: {
    width: 8,
    height: 8,
    borderRadius: radii.round,
  },
  foodRowTextCol: {
    flex: 1,
    marginHorizontal: 10,
  },
  foodRowName: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#111111',
    marginBottom: 2,
  },
  foodRowSubtitle: {
    fontSize: 12,
    color: '#6B7280',
  },
  foodRowCalories: {
    fontWeight: typography.weights.bold,
    color: '#111111',
  },
  foodRowRight: {
    paddingLeft: 4,
  },

  // Detail View Nav Bar
  detailNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    marginBottom: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#1F2937',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: FOREST,
  },
  navBarCenterTitle: {
    fontSize: 15,
    fontWeight: typography.weights.bold,
    color: '#111111',
  },

  // Detail View Content
  detailScrollContent: {
    paddingBottom: 80,
  },
  heroCard: {
    backgroundColor: '#EAF4E3',
    borderRadius: radii.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: typography.weights.bold,
    color: '#111111',
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 13,
    color: FOREST,
    fontWeight: typography.weights.medium,
  },

  // Portion Section
  portionSection: {
    backgroundColor: '#F9FAFB',
    borderRadius: radii.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 12,
  },
  fieldSectionLabel: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
    color: '#6B7280',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  portionUnitsRow: {
    gap: 6,
    paddingBottom: 2,
  },
  measurePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  measurePillActive: {
    backgroundColor: FOREST,
    borderColor: FOREST,
  },
  measurePillText: {
    fontSize: 12,
    fontWeight: typography.weights.semiBold,
    color: '#374151',
  },
  measurePillTextActive: {
    color: '#FFFFFF',
    fontWeight: typography.weights.bold,
  },

  // Stepper
  stepperContainer: {
    marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  stepperActionBtn: {
    width: 42,
    height: 42,
    borderRadius: radii.round,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#C6DED4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValueCol: {
    alignItems: 'center',
    minWidth: 120,
  },
  stepperNumberInput: {
    fontSize: 26,
    fontWeight: typography.weights.bold,
    color: '#111111',
    textAlign: 'center',
    height: 38,
  },
  stepperUnitLabel: {
    fontSize: 11,
    color: '#6B7280',
    marginTop: -2,
  },
  multiplierChipsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
  },
  multiplierChip: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  multiplierChipActive: {
    backgroundColor: FOREST,
    borderColor: FOREST,
  },
  multiplierChipText: {
    fontSize: 11,
    fontWeight: typography.weights.semiBold,
    color: '#4B5563',
  },
  multiplierChipTextActive: {
    color: '#FFFFFF',
    fontWeight: typography.weights.bold,
  },

  // Indian Tuning Section
  tuningSection: {
    backgroundColor: '#FFFBEB',
    borderRadius: radii.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 12,
  },
  tuningTitle: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
    color: '#92400E',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  tuningGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tuningPill: {
    flexGrow: 1,
    minWidth: '47%',
    backgroundColor: '#FFFFFF',
    borderRadius: radii.sm,
    padding: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
  },
  tuningPillActive: {
    backgroundColor: FOREST,
    borderColor: FOREST,
  },
  tuningPillLabel: {
    fontSize: 10,
    fontWeight: typography.weights.semiBold,
    color: '#374151',
    textAlign: 'center',
  },
  tuningPillLabelActive: {
    color: '#FFFFFF',
    fontWeight: typography.weights.bold,
  },
  tuningPillExtra: {
    fontSize: 9,
    color: '#92400E',
    marginTop: 2,
  },
  tuningPillExtraActive: {
    color: '#D1FAE5',
  },

  // Macronutrient Breakdown Card (Cronometer / Healthify / MacroFactor)
  macroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    marginBottom: 16,
  },
  macroHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  macroCaloriesLabel: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
    color: '#6B7280',
    letterSpacing: 0.6,
  },
  macroCaloriesValue: {
    fontSize: 30,
    fontWeight: typography.weights.bold,
    color: '#111111',
  },
  macroCaloriesSub: {
    fontSize: 14,
    fontWeight: typography.weights.semiBold,
    color: '#6B7280',
  },
  netWeightPill: {
    backgroundColor: '#EAF4E3',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#C6DED4',
  },
  netWeightText: {
    fontSize: 11,
    fontWeight: typography.weights.bold,
    color: FOREST,
  },
  macroDivider: {
    height: 1,
    backgroundColor: '#F3F4F6',
    marginVertical: 12,
  },
  macroRowsContainer: {
    gap: 8,
  },
  macroStatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  macroStatLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  macroIconDot: {
    width: 8,
    height: 8,
    borderRadius: radii.round,
  },
  macroStatName: {
    fontSize: 13,
    color: '#374151',
    fontWeight: typography.weights.medium,
  },
  macroStatValue: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#111111',
  },

  // Sticky Bottom Action Bar
  bottomBarContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  primaryActionButton: {
    backgroundColor: FOREST,
    height: 50,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: FOREST,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  primaryActionButtonText: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },

  // Custom Form
  customScrollContent: {
    paddingBottom: 80,
  },
  slotPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  customSlotChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7E2',
  },
  customSlotChipActive: {
    backgroundColor: FOREST,
    borderColor: FOREST,
  },
  customSlotChipText: {
    fontSize: 11,
    fontWeight: typography.weights.semiBold,
    color: '#4B5563',
  },
  customSlotChipTextActive: {
    color: '#FFFFFF',
    fontWeight: typography.weights.bold,
  },
  customInputBox: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    borderRadius: radii.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 13,
    color: '#111111',
    marginBottom: 8,
  },
  customMetricsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  customErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: radii.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  customErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: typography.weights.medium,
    color: '#B91C1C',
  },
  customMetricCol: {
    flex: 1,
  },
  metricInputLabel: {
    fontSize: 10,
    fontWeight: typography.weights.bold,
    color: '#6B7280',
    marginBottom: 3,
  },
  customMetricInput: {
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7E2',
    borderRadius: radii.md,
    textAlign: 'center',
    height: 42,
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#111111',
  },

  // Water View
  waterScrollContent: {
    paddingBottom: 24,
  },
  waterHeroBox: {
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: radii.xl,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  waterIconCircle: {
    width: 54,
    height: 54,
    borderRadius: radii.round,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  waterMainReadout: {
    fontSize: 26,
    fontWeight: typography.weights.bold,
    color: '#0369A1',
  },
  waterGoalUnit: {
    fontSize: 13,
    fontWeight: typography.weights.normal,
    color: '#0284C7',
  },
  waterGoalPercentText: {
    fontSize: 12,
    color: '#0284C7',
    fontWeight: typography.weights.medium,
    marginTop: 2,
    marginBottom: 12,
  },
  waterBarTrack: {
    width: '100%',
    height: 8,
    backgroundColor: '#E0F2FE',
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  waterBarFill: {
    height: '100%',
    backgroundColor: '#0284C7',
    borderRadius: radii.pill,
  },
  waterButtonsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  waterPillBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: radii.lg,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterPillBtnText: {
    fontSize: 14,
    fontWeight: typography.weights.bold,
    color: '#0369A1',
    marginTop: 2,
  },
  waterPillBtnSub: {
    fontSize: 10,
    color: '#6B7280',
  },
  waterUndoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
  },
  waterUndoLabel: {
    fontSize: 11,
    color: '#6B7280',
  },

  // Empty State
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: typography.weights.bold,
    color: '#111111',
  },
  emptySub: {
    fontSize: 12,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyCustomBtn: {
    marginTop: 8,
    backgroundColor: FOREST,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radii.pill,
  },
  emptyCustomBtnText: {
    fontSize: 12,
    fontWeight: typography.weights.bold,
    color: '#FFFFFF',
  },
  loadingContainer: {
    paddingVertical: 30,
    alignItems: 'center',
  },
});
