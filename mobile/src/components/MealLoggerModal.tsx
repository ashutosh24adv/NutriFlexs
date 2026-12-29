import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';
import { radii } from '../theme/radii';
import { getLocalDateString } from '../utils/date';
import { getAuthToken } from '../services/apiClient';
import { getCandidateApiUrls } from '../config/api';
import { initLocalFoodDatabase } from '../services/localFoodDb';
import { parseMealNoteOnline } from '../services/trackApi';
import { useDiaryStore, diaryActions, type LoggedMeal, type MealType } from '../store/diaryStore';
import { useAuthStore } from '../store/useAuthStore';
import {
  INDIAN_FOOD_CATALOG,
  normalizeFoodName,
  type FoodCatalogItem,
} from '../data/indianFoodCatalog';
import {
  DEFAULT_KITCHEN_PROFILE,
  applyPortionToItem,
  convertPortion,
  defaultUnitForFood,
  getFrequentFoods,
  getRecentFoods,
  getSavedCombos,
  loadKitchenProfile,
  mergeOnlineParse,
  parseMealNote,
  rebuildParsedMealNote,
  recalculateItemNutrition,
  recordLoggedItems,
  resetKitchenProfile,
  resolveDisambiguationChoice,
  saveKitchenProfile,
  saveMealCombo,
  suggestCombosFromHistory,
  type DisambiguationOption,
  type FillFraction,
  type FrequentFoodEntry,
  type KitchenProfile,
  type MealCombo,
  type MealSlot as V2MealSlot,
  type ParsedMealItem,
  type ParsedMealNote,
  type RecentFoodEntry,
  type UtensilType,
} from '../services/meal-v2';
import { MealCaptureStep, type CaptureMealSlot } from './meal-logger-v2/MealCaptureStep';
import { MealConfirmStep } from './meal-logger-v2/MealConfirmStep';
import { SmartPortionSheet } from './meal-logger-v2/SmartPortionSheet';
import { MyKitchenSheet } from './meal-logger-v2/MyKitchenSheet';
import {
  ManualSearchPanel,
  type CustomFoodDraft,
  type ManualPanelTab,
} from './meal-logger-v2/ManualSearchPanel';

// ─────────────────────────────────────────────
// Types & Props (100% backwards-compatible)
// ─────────────────────────────────────────────

export type MealSlot =
  | 'Breakfast'
  | 'Morning Snack'
  | 'Lunch'
  | 'Evening Snack'
  | 'Dinner'
  | 'Snacks';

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
  initialMode?: 'note' | 'capture' | 'search' | 'quick-add' | 'custom' | 'water';
  initialSlot?: MealSlot | string;
  initialNote?: string;
  initialDateStr?: string;
  editingMeals?: LoggedMeal[] | null;
  onRequestPhotoScan?: (slot: MealType) => void;
  openKitchenInitially?: boolean;
  onSuccess?: (info?: {
    mealType: MealType;
    dateStr: string;
    count: number;
    totalCalories: number;
  }) => void;
}

type ModalStep = 'capture' | 'confirm' | 'portion' | 'kitchen' | 'search' | 'water';

const catalogById = new Map<string, FoodCatalogItem>(
  INDIAN_FOOD_CATALOG.map((item) => [item.id, item])
);

function normalizeCaptureSlot(s?: MealSlot | string): CaptureMealSlot {
  const lower = (s || '').toLowerCase();
  if (lower.includes('breakfast')) return 'Breakfast';
  if (lower.includes('snack')) return 'Snacks';
  if (lower.includes('dinner')) return 'Dinner';
  return 'Lunch';
}

function toV2Slot(slot: CaptureMealSlot): V2MealSlot {
  if (slot === 'Breakfast') return 'BREAKFAST';
  if (slot === 'Snacks') return 'SNACKS';
  if (slot === 'Dinner') return 'DINNER';
  return 'LUNCH';
}

function formatDateLabel(dateStr: string): string {
  const today = getLocalDateString();
  if (dateStr === today) return 'Today';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T12:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatDateTimeSubtitle(dateStr: string): string {
  const label = formatDateLabel(dateStr);
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${label} · ${timeStr}`;
}

function triggerVibrate(ms: number = 35) {
  try {
    if (Platform.OS !== 'web') {
      const rn = require('react-native');
      if (rn?.Vibration?.vibrate) rn.Vibration.vibrate(ms);
    }
  } catch {}
}

function makeDraftItemId(): string {
  return `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function buildParsedNoteFromEditingMeals(
  meals: LoggedMeal[],
  kitchen: KitchenProfile
): ParsedMealNote {
  const items: ParsedMealItem[] = meals.map((m, idx) => {
    const food = (m.foodItemId && catalogById.get(m.foodItemId)) || null;
    const rawName = (m.foodName || m.title || 'Logged food').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const unit = ((m.portionMeta?.unit || m.unit || 'g') as UtensilType);
    const qty = Number(m.portionMeta?.quantity ?? m.quantity ?? 1) || 1;
    const fill: FillFraction =
      m.portionMeta?.fillFraction === 0.25 ||
      m.portionMeta?.fillFraction === 0.5 ||
      m.portionMeta?.fillFraction === 0.75 ||
      m.portionMeta?.fillFraction === 1
        ? m.portionMeta.fillFraction
        : 1;
    const grams = Number(m.gramsCalculated ?? m.portionMeta?.grams ?? 100) || 100;

    // Synthesize a temporary catalog item from actual logged macros if food is custom/removed
    const effectiveFood: FoodCatalogItem = food || {
      id: m.foodItemId || `custom_${m.id}`,
      name: rawName,
      category: 'CUSTOM',
      dietType: 'VEG',
      isHighProtein: false,
      isVerified: false,
      source: 'database-estimate',
      caloriesPer100g: grams > 0 ? Math.round((m.calories / grams) * 100) : 0,
      protein: grams > 0 ? Math.round(((m.macros.protein / grams) * 100) * 10) / 10 : 0,
      carbohydrates: grams > 0 ? Math.round(((m.macros.carbs / grams) * 100) * 10) / 10 : 0,
      fat: grams > 0 ? Math.round(((m.macros.fat / grams) * 100) * 10) / 10 : 0,
      defaultServingSize: grams,
      defaultServingUnit: 'g',
      portionUnits: [{ unit: 'g', name: 'grams', grams }],
    };

    const portion = convertPortion(effectiveFood, qty, unit, fill, kitchen);

    return {
      id: m.clientLogId || m.id || `edit_${idx}`,
      rawText: rawName,
      cleanedText: rawName,
      matchedQuery: rawName.toLowerCase(),
      catalogItem: effectiveFood,
      foodName: rawName,
      quantity: qty,
      unit,
      utensilSizeSpecified: true,
      fillFraction: fill,
      variantHint:
        m.variantHint === 'homemade' || m.variantHint === 'restaurant' || m.variantHint === 'packaged'
          ? m.variantHint
          : 'unknown',
      status: 'verified',
      needsSize: false,
      needsAmount: false,
      disambiguationOptions: [],
      portion: {
        ...portion,
        grams: grams > 0 ? grams : portion.grams,
        calories: food ? portion.calories : m.calories,
        protein: food ? portion.protein : m.macros.protein,
        carbs: food ? portion.carbs : m.macros.carbs,
        fat: food ? portion.fat : m.macros.fat,
      },
      confidence: 1,
      source: 'manual',
    };
  });

  const noteText = meals.find((m) => m.noteText)?.noteText || '';
  return rebuildParsedMealNote({
    rawNote: noteText,
    normalizedNote: noteText.toLowerCase(),
    variantHint: 'unknown',
    items,
    totals: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, hasSugarData: false },
    unresolvedCount: 0,
    allVerified: true,
    parseSource: 'offline',
    parsedAt: new Date().toISOString(),
  });
}

function buildEmptyNote(rawNote = ''): ParsedMealNote {
  return rebuildParsedMealNote({
    rawNote,
    normalizedNote: rawNote.toLowerCase(),
    variantHint: 'unknown',
    items: [],
    totals: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, hasSugarData: false },
    unresolvedCount: 0,
    allVerified: false,
    parseSource: 'offline',
    parsedAt: new Date().toISOString(),
  });
}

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
  initialMode = 'note',
  initialSlot = 'Lunch',
  initialNote = '',
  initialDateStr,
  editingMeals,
  onRequestPhotoScan,
  openKitchenInitially = false,
  onSuccess,
}) => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { meals: allDiaryMeals, waterGoalMl: storeWaterGoalMl, selectedDateStr } = useDiaryStore();
  const { user, nutritionGoal } = useAuthStore();
  const userId = user?.id && !user.isGuest ? user.id : 'anon';

  const authWaterGoal =
    nutritionGoal?.waterGoalMl ||
    (user as any)?.nutritionGoal?.waterGoalMl ||
    (user as any)?.targets?.waterMl ||
    0;
  const waterGoal =
    (propWaterGoalMl && propWaterGoalMl > 0 ? propWaterGoalMl : 0) ||
    (authWaterGoal > 0 ? authWaterGoal : 0) ||
    (storeWaterGoalMl > 0 ? storeWaterGoalMl : 3000);

  const isEditMode = Boolean(editingMeals && editingMeals.length > 0);

  // Navigation state
  const [step, setStep] = useState<ModalStep>('capture');
  const [prevStep, setPrevStep] = useState<ModalStep>('capture');
  const [searchInitialTab, setSearchInitialTab] = useState<ManualPanelTab>('search');
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [replacingItemId, setReplacingItemId] = useState<string | null>(null);

  // Core meal draft state
  const [slot, setSlot] = useState<CaptureMealSlot>('Lunch');
  const [targetDateStr, setTargetDateStr] = useState<string>(getLocalDateString());
  const [noteText, setNoteText] = useState('');
  const [parsedNote, setParsedNote] = useState<ParsedMealNote>(() => buildEmptyNote());
  const [activePortionItemId, setActivePortionItemId] = useState<string | null>(null);

  // Kitchen & Meal Memory
  const [kitchen, setKitchen] = useState<KitchenProfile>(DEFAULT_KITCHEN_PROFILE);
  const [recentFoods, setRecentFoods] = useState<RecentFoodEntry[]>([]);
  const [frequentFoods, setFrequentFoods] = useState<FrequentFoodEntry[]>([]);
  const [savedCombos, setSavedCombos] = useState<MealCombo[]>([]);

  // Save as combo state
  const [saveAsCombo, setSaveAsCombo] = useState(false);
  const [comboName, setComboName] = useState('');

  // Status / async flags
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceMessage, setEnhanceMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Water quick-add state
  const [waterMl, setWaterMl] = useState(initialWaterMl);

  // Animation
  const slideAnim = useRef(new Animated.Value(480)).current;

  // Map original editing meal IDs so we know which ones to update vs delete vs add
  const editingMapRef = useRef<Map<string, LoggedMeal>>(new Map());

  // Initialize local food SQLite index once
  useEffect(() => {
    initLocalFoodDatabase().catch((err) => {
      console.warn('[MealLoggerModal] Food DB init:', err);
    });
  }, []);

  // Load kitchen & memory whenever modal opens
  const hydratePrefs = useCallback(async () => {
    const [loadedKitchen, recents, frequents, combos] = await Promise.all([
      loadKitchenProfile(userId),
      getRecentFoods(userId, 15),
      getFrequentFoods(userId, 15),
      getSavedCombos(userId),
    ]);
    setKitchen(loadedKitchen);
    setRecentFoods(recents);
    setFrequentFoods(frequents);
    setSavedCombos(combos);
    return loadedKitchen;
  }, [userId]);

  const historySuggestedCombos = useMemo(
    () => suggestCombosFromHistory(allDiaryMeals, 4),
    [allDiaryMeals]
  );

  const usualCombos = useMemo(() => {
    const seen = new Set<string>();
    const out: MealCombo[] = [];
    for (const c of [...savedCombos, ...historySuggestedCombos]) {
      const k = c.name.trim().toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(c);
    }
    return out;
  }, [savedCombos, historySuggestedCombos]);

  // Reset & open modal
  useEffect(() => {
    if (!visible) {
      slideAnim.setValue(480);
      setFeedbackMsg(null);
      setEnhanceMessage(null);
      setActivePortionItemId(null);
      setReplacingItemId(null);
      return;
    }

    const effectiveDate = initialDateStr || selectedDateStr || getLocalDateString();
    setTargetDateStr(effectiveDate);
    setWaterMl(Math.max(0, initialWaterMl || 0));
    setSaveAsCombo(false);
    setComboName('');
    setEnhanceMessage(null);
    setFeedbackMsg(null);
    setReplacingItemId(null);
    setActivePortionItemId(null);

    if (reducedMotion) {
      slideAnim.setValue(0);
    } else {
      (Animated as any).spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 68,
        friction: 11,
      }).start();
    }

    hydratePrefs().then((loadedKitchen) => {
      if (openKitchenInitially) {
        setPrevStep('capture');
        setStep('kitchen');
        return;
      }

      if (editingMeals && editingMeals.length > 0) {
        const editSlot = normalizeCaptureSlot(editingMeals[0].category);
        setSlot(editSlot);
        const map = new Map<string, LoggedMeal>();
        editingMeals.forEach((m) => {
          map.set(m.clientLogId || m.id, m);
        });
        editingMapRef.current = map;
        setParsedNote(buildParsedNoteFromEditingMeals(editingMeals, loadedKitchen));
        setNoteText(editingMeals.find((m) => m.noteText)?.noteText || '');
        setStep('confirm');
        return;
      }

      editingMapRef.current = new Map();
      const nextSlot = normalizeCaptureSlot(initialSlot);
      setSlot(nextSlot);
      setNoteText(initialNote || '');
      setParsedNote(buildEmptyNote(initialNote || ''));

      if (initialMode === 'water') {
        setStep('water');
      } else if (initialMode === 'search') {
        setSearchInitialTab('search');
        setSearchInitialQuery('');
        setPrevStep('capture');
        setStep('search');
      } else if (initialMode === 'quick-add' || initialMode === 'custom') {
        setSearchInitialTab('custom');
        setSearchInitialQuery('');
        setPrevStep('capture');
        setStep('search');
      } else {
        setStep('capture');
      }
    });
  }, [
    visible,
    initialMode,
    initialSlot,
    initialNote,
    initialDateStr,
    editingMeals,
    openKitchenInitially,
  ]);

  // Hardware Android back button step-back
  const handleStepBack = useCallback(() => {
    if (step === 'portion') {
      setActivePortionItemId(null);
      setStep('confirm');
      return true;
    }
    if (step === 'kitchen') {
      if (openKitchenInitially) {
        onClose();
      } else {
        setStep(prevStep);
      }
      return true;
    }
    if (step === 'search') {
      setReplacingItemId(null);
      setStep(prevStep);
      return true;
    }
    if (step === 'confirm') {
      if (isEditMode) {
        onClose();
      } else {
        setStep('capture');
      }
      return true;
    }
    onClose();
    return true;
  }, [step, prevStep, openKitchenInitially, isEditMode, onClose]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const rn = require('react-native') as {
      BackHandler?: {
        addEventListener: (event: string, handler: () => boolean) => { remove: () => void };
      };
    };
    const sub = rn.BackHandler?.addEventListener('hardwareBackPress', handleStepBack);
    return () => sub?.remove?.();
  }, [visible, handleStepBack]);

  // Parse meal note offline -> move to Confirm
  const handleReviewNote = useCallback(() => {
    const trimmed = noteText.trim();
    if (!trimmed) return;
    triggerVibrate(20);
    const parsed = parseMealNote(trimmed, kitchen, INDIAN_FOOD_CATALOG);
    setParsedNote(parsed);
    setEnhanceMessage(null);
    setStep('confirm');
  }, [noteText, kitchen]);

  // Optional online AI enhancement (strictly validates catalog IDs; never drops local parse)
  const handleEnhanceWithAi = useCallback(async () => {
    const trimmed = (parsedNote.rawNote || noteText).trim();
    if (!trimmed || isEnhancing) return;
    setIsEnhancing(true);
    setEnhanceMessage(null);
    try {
      const res = await parseMealNoteOnline(trimmed, toV2Slot(slot));
      const onlineItems = res.data?.items;
      if (Array.isArray(onlineItems) && onlineItems.length > 0) {
        const normalized = onlineItems.map((it) => ({
          ...it,
          catalogMatch:
            it.catalogMatch && typeof it.catalogMatch.id === 'string'
              ? { id: it.catalogMatch.id, name: it.catalogMatch.name }
              : null,
        }));
        const merged = mergeOnlineParse(parsedNote, normalized, INDIAN_FOOD_CATALOG, kitchen);
        setParsedNote(merged);
        setEnhanceMessage('Enhanced using catalog-verified matches.');
      } else {
        setEnhanceMessage('Keeping your offline parse — no extra matches found.');
      }
    } catch {
      setEnhanceMessage('AI unavailable right now. Kept your offline parse.');
    } finally {
      setIsEnhancing(false);
    }
  }, [parsedNote, noteText, isEnhancing, slot, kitchen]);

  // Use a saved or history-suggested combo
  const handleUseCombo = useCallback(
    (combo: MealCombo) => {
      const items: ParsedMealItem[] = combo.items.map((ci, idx) => {
        const food = catalogById.get(ci.catalogId) || null;
        const unit = ci.unit || (food ? defaultUnitForFood(food) : 'g');
        const fill = ci.fillFraction || 1;
        const effectiveFood: FoodCatalogItem = food || {
          id: ci.catalogId || `combo_${idx}`,
          name: ci.foodName,
          category: 'CUSTOM',
          dietType: 'VEG',
          isHighProtein: false,
          isVerified: false,
          source: 'database-estimate',
          caloriesPer100g: ci.grams > 0 ? Math.round((ci.calories / ci.grams) * 100) : 0,
          protein: ci.grams > 0 ? Math.round(((ci.protein / ci.grams) * 100) * 10) / 10 : 0,
          carbohydrates: ci.grams > 0 ? Math.round(((ci.carbs / ci.grams) * 100) * 10) / 10 : 0,
          fat: ci.grams > 0 ? Math.round(((ci.fat / ci.grams) * 100) * 10) / 10 : 0,
          defaultServingSize: ci.grams || 100,
          defaultServingUnit: 'g',
          portionUnits: [{ unit: 'g', name: 'grams', grams: ci.grams || 100 }],
        };
        const portion = convertPortion(effectiveFood, ci.quantity || 1, unit, fill, kitchen);
        return {
          id: makeDraftItemId(),
          rawText: ci.foodName,
          cleanedText: ci.foodName,
          matchedQuery: ci.foodName.toLowerCase(),
          catalogItem: effectiveFood,
          foodName: ci.foodName,
          quantity: ci.quantity || 1,
          unit,
          utensilSizeSpecified: true,
          fillFraction: fill,
          variantHint: ci.variantHint || 'unknown',
          status: 'verified',
          needsSize: false,
          needsAmount: false,
          disambiguationOptions: [],
          portion,
          confidence: 1,
          source: 'manual',
        };
      });

      const nextNote = rebuildParsedMealNote({
        rawNote: combo.name,
        normalizedNote: combo.name.toLowerCase(),
        variantHint: 'unknown',
        items,
        totals: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, hasSugarData: false },
        unresolvedCount: 0,
        allVerified: true,
        parseSource: 'offline',
        parsedAt: new Date().toISOString(),
      });
      setNoteText(combo.name);
      setParsedNote(nextNote);
      setStep('confirm');
    },
    [kitchen]
  );

  // Confirm step item updates
  const handleSelectKatoriSize = useCallback(
    (itemId: string, kUnit: UtensilType) => {
      setParsedNote((prev) =>
        rebuildParsedMealNote({
          ...prev,
          items: prev.items.map((it) => {
            if (it.id !== itemId) return it;
            return applyPortionToItem(
              it,
              {
                quantity: it.quantity && it.quantity > 0 ? it.quantity : 1,
                unit: kUnit,
                fillFraction: it.fillFraction || 1,
                confirmSize: true,
              },
              kitchen
            );
          }),
        })
      );
    },
    [kitchen]
  );

  const handleResolveDisambiguation = useCallback(
    (itemId: string, option: DisambiguationOption) => {
      setParsedNote((prev) =>
        rebuildParsedMealNote({
          ...prev,
          items: prev.items.map((it) =>
            it.id === itemId ? resolveDisambiguationChoice(it, option, kitchen) : it
          ),
        })
      );
    },
    [kitchen]
  );

  const handleRemoveItem = useCallback((itemId: string) => {
    setParsedNote((prev) =>
      rebuildParsedMealNote({
        ...prev,
        items: prev.items.filter((it) => it.id !== itemId),
      })
    );
  }, []);

  const handleEditPortion = useCallback((item: ParsedMealItem) => {
    setActivePortionItemId(item.id);
    setStep('portion');
  }, []);

  const handleConfirmPortion = useCallback(
    (update: {
      quantity: number;
      unit: UtensilType;
      fillFraction: FillFraction;
      confirmSize: boolean;
    }) => {
      if (!activePortionItemId) {
        setStep('confirm');
        return;
      }
      setParsedNote((prev) =>
        rebuildParsedMealNote({
          ...prev,
          items: prev.items.map((it) =>
            it.id === activePortionItemId ? applyPortionToItem(it, update, kitchen) : it
          ),
        })
      );
      setActivePortionItemId(null);
      setStep('confirm');
    },
    [activePortionItemId, kitchen]
  );

  const handleQuickUtensilPress = useCallback(
    (unit: UtensilType) => {
      const target = parsedNote.items.find((i) => i.catalogItem);
      if (!target) return;
      setParsedNote((prev) =>
        rebuildParsedMealNote({
          ...prev,
          items: prev.items.map((it) =>
            it.id === target.id
              ? recalculateItemNutrition(
                  {
                    ...it,
                    unit,
                    quantity: unit === 'g' ? Math.max(10, Math.round(it.portion?.grams || 100)) : 1,
                    utensilSizeSpecified: true,
                  },
                  kitchen
                )
              : it
          ),
        })
      );
      setActivePortionItemId(target.id);
      setStep('portion');
    },
    [parsedNote.items, kitchen]
  );

  // Add / Replace food from ManualSearchPanel
  const handleSelectFoodFromSearch = useCallback(
    (food: FoodCatalogItem) => {
      const defaultUnit = defaultUnitForFood(food);
      const defaultQty = defaultUnit === 'g' ? food.defaultServingSize || 100 : 1;
      const portion = convertPortion(food, defaultQty, defaultUnit, 1, kitchen);
      const newItem: ParsedMealItem = {
        id: replacingItemId || makeDraftItemId(),
        rawText: food.name,
        cleanedText: food.name,
        matchedQuery: food.name.toLowerCase(),
        catalogItem: food,
        foodName: normalizeFoodName(food.name),
        quantity: defaultQty,
        unit: defaultUnit,
        utensilSizeSpecified: true,
        fillFraction: 1,
        variantHint: 'unknown',
        status: 'verified',
        needsSize: false,
        needsAmount: false,
        disambiguationOptions: [],
        portion,
        confidence: 1,
        source: 'manual',
      };

      setParsedNote((prev) => {
        const nextItems = replacingItemId
          ? prev.items.map((it) => (it.id === replacingItemId ? newItem : it))
          : [...prev.items, newItem];
        return rebuildParsedMealNote({ ...prev, items: nextItems });
      });
      setReplacingItemId(null);
      setActivePortionItemId(newItem.id);
      setStep('portion');
    },
    [kitchen, replacingItemId]
  );

  const handleAddCustomFood = useCallback(
    (draft: CustomFoodDraft) => {
      const customFood: FoodCatalogItem = {
        id: `custom_${Date.now()}`,
        name: draft.name,
        category: 'CUSTOM',
        dietType: 'VEG',
        isHighProtein: draft.protein >= 15,
        isVerified: false,
        source: 'database-estimate',
        caloriesPer100g: draft.caloriesPer100g,
        protein: draft.protein,
        carbohydrates: draft.carbs,
        fat: draft.fat,
        defaultServingSize: draft.servingGrams,
        defaultServingUnit: 'g',
        portionUnits: [{ unit: 'g', name: draft.servingLabel, grams: draft.servingGrams }],
      };
      const portion = convertPortion(customFood, draft.servingGrams, 'g', 1, kitchen);
      const newItem: ParsedMealItem = {
        id: replacingItemId || makeDraftItemId(),
        rawText: draft.name,
        cleanedText: draft.name,
        matchedQuery: draft.name.toLowerCase(),
        catalogItem: customFood,
        foodName: draft.name,
        quantity: draft.servingGrams,
        unit: 'g',
        utensilSizeSpecified: true,
        fillFraction: 1,
        variantHint: 'unknown',
        status: 'verified',
        needsSize: false,
        needsAmount: false,
        disambiguationOptions: [],
        portion,
        confidence: 1,
        source: 'manual',
      };

      setParsedNote((prev) => {
        const nextItems = replacingItemId
          ? prev.items.map((it) => (it.id === replacingItemId ? newItem : it))
          : [...prev.items, newItem];
        return rebuildParsedMealNote({ ...prev, items: nextItems });
      });
      setReplacingItemId(null);
      setStep('confirm');
    },
    [kitchen, replacingItemId]
  );

  // Save / Reset My Kitchen
  const handleSaveKitchen = useCallback(
    async (next: KitchenProfile) => {
      const saved = await saveKitchenProfile(userId, next);
      setKitchen(saved);
      // Recalculate active draft items with new calibrated sizes
      setParsedNote((prev) =>
        rebuildParsedMealNote({
          ...prev,
          items: prev.items.map((it) => recalculateItemNutrition(it, saved)),
        })
      );
      setFeedbackMsg('Kitchen utensil sizes saved');
      setTimeout(() => setFeedbackMsg(null), 1600);
      if (openKitchenInitially) {
        onClose();
      } else {
        setStep(prevStep);
      }
    },
    [userId, openKitchenInitially, onClose, prevStep]
  );

  const handleResetKitchen = useCallback(async () => {
    const def = await resetKitchenProfile(userId);
    setKitchen(def);
    setParsedNote((prev) =>
      rebuildParsedMealNote({
        ...prev,
        items: prev.items.map((it) => recalculateItemNutrition(it, def)),
      })
    );
    setFeedbackMsg('Reset to default utensil sizes');
    setTimeout(() => setFeedbackMsg(null), 1600);
  }, [userId]);

  // Final Submit (Create batch OR Update existing editingMeals)
  const handleSubmitMeal = useCallback(async () => {
    const verified = parsedNote.items.filter(
      (i) => i.status === 'verified' && i.portion && i.portion.grams > 0
    );
    if (verified.length === 0 || isSaving) return;

    setIsSaving(true);
    triggerVibrate(40);

    try {
      const totalCalories = verified.reduce((s, i) => s + (i.portion?.calories || 0), 0);

      if (isEditMode && editingMeals) {
        const keptIds = new Set<string>();
        for (const item of verified) {
          const orig = editingMapRef.current.get(item.id);
          const p = item.portion!;
          if (orig) {
            keptIds.add(orig.id);
            await diaryActions.updateMeal(orig.id, {
              title: `${item.foodName} (${p.label})`,
              foodName: item.foodName,
              foodItemId: item.catalogItem?.id ?? orig.foodItemId,
              category: slot,
              quantity: item.quantity || 1,
              unit: item.unit,
              gramsCalculated: p.grams,
              calories: Math.round(p.calories),
              macros: { protein: p.protein, carbs: p.carbs, fat: p.fat },
              variantHint: item.variantHint !== 'unknown' ? item.variantHint : orig.variantHint,
              isEstimated: p.isEstimated,
              portionMeta: {
                quantity: item.quantity || 1,
                unit: item.unit,
                fillFraction: item.fillFraction,
                volumeMl: p.volumeMl ?? null,
                grams: p.grams,
                conversionSource: p.conversionSource,
                isEstimated: p.isEstimated,
                label: p.label,
              },
            });
          } else {
            await diaryActions.addMealBatch(
              [
                {
                  title: `${item.foodName} (${p.label})`,
                  foodName: item.foodName,
                  foodItemId: item.catalogItem?.id ?? null,
                  category: slot,
                  dateStr: targetDateStr,
                  quantity: item.quantity || 1,
                  unit: item.unit,
                  gramsCalculated: p.grams,
                  calories: Math.round(p.calories),
                  macros: { protein: p.protein, carbs: p.carbs, fat: p.fat },
                  autoLoggedFromOrder: false,
                  noteText: parsedNote.rawNote || null,
                  logSource: 'note',
                  variantHint: item.variantHint !== 'unknown' ? item.variantHint : null,
                  isEstimated: p.isEstimated,
                  isVerified: item.status === 'verified',
                  portionMeta: {
                    quantity: item.quantity || 1,
                    unit: item.unit,
                    fillFraction: item.fillFraction,
                    volumeMl: p.volumeMl ?? null,
                    grams: p.grams,
                    conversionSource: p.conversionSource,
                    isEstimated: p.isEstimated,
                    label: p.label,
                  },
                },
              ],
              editingMeals[0].mealGroupId || undefined
            );
          }
        }

        // Delete any items removed during editing
        for (const orig of editingMeals) {
          if (!keptIds.has(orig.id)) {
            diaryActions.deleteMeal(orig.id);
          }
        }

        onSuccess?.({
          mealType: slot,
          dateStr: targetDateStr,
          count: verified.length,
          totalCalories: Math.round(totalCalories),
        });
        setFeedbackMsg(`Updated ${slot}`);
      } else {
        const mealGroupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const nowIso = new Date().toISOString();

        const batchPayload = verified.map((item) => {
          const p = item.portion!;
          return {
            title: `${item.foodName} (${p.label})`,
            foodName: item.foodName,
            foodItemId: item.catalogItem?.id ?? null,
            category: slot,
            dateStr: targetDateStr,
            loggedAt: nowIso,
            quantity: item.quantity || 1,
            unit: item.unit,
            gramsCalculated: p.grams,
            calories: Math.round(p.calories),
            macros: { protein: p.protein, carbs: p.carbs, fat: p.fat },
            autoLoggedFromOrder: false,
            noteText: parsedNote.rawNote || null,
            logSource: parsedNote.parseSource === 'hybrid_online' ? 'note_ai' : item.source === 'manual' ? 'search' : 'note',
            variantHint: item.variantHint !== 'unknown' ? item.variantHint : null,
            isEstimated: p.isEstimated,
            isVerified: true,
            portionMeta: {
              quantity: item.quantity || 1,
              unit: item.unit,
              fillFraction: item.fillFraction,
              volumeMl: p.volumeMl ?? null,
              grams: p.grams,
              conversionSource: p.conversionSource,
              isEstimated: p.isEstimated,
              label: p.label,
            },
          };
        });

        const created = await diaryActions.addMealBatch(batchPayload, mealGroupId);

        // Update mealMemory recents/frequents
        await recordLoggedItems(
          userId,
          verified.map((it) => ({
            catalogId: it.catalogItem?.id || it.id,
            foodName: it.foodName,
            category: it.catalogItem?.category,
            unit: it.unit,
            quantity: it.quantity || 1,
            fillFraction: it.fillFraction,
            grams: it.portion!.grams,
            calories: Math.round(it.portion!.calories),
            protein: it.portion!.protein,
            carbs: it.portion!.carbs,
            fat: it.portion!.fat,
          })),
          toV2Slot(slot)
        ).catch(() => {});

        // Optional save as usual meal combo
        if (saveAsCombo && verified.length > 0) {
          const fallbackName = verified
            .slice(0, 2)
            .map((v) => v.foodName)
            .join(', ');
          await saveMealCombo(userId, {
            name: comboName.trim() || fallbackName,
            mealSlot: toV2Slot(slot),
            source: 'user_saved',
            items: verified.map((v) => ({
              catalogId: v.catalogItem?.id || v.id,
              foodName: v.foodName,
              quantity: v.quantity || 1,
              unit: v.unit,
              fillFraction: v.fillFraction,
              grams: v.portion!.grams,
              calories: Math.round(v.portion!.calories),
              protein: v.portion!.protein,
              carbs: v.portion!.carbs,
              fat: v.portion!.fat,
              fiber: v.portion!.fiber,
              variantHint: v.variantHint,
            })),
          }).catch(() => {});
        }

        // Fire backwards-compatible onMealLogged per item for callers like trends.tsx
        if (onMealLogged) {
          for (const c of created) {
            onMealLogged({
              id: c.id,
              clientLogId: c.clientLogId || undefined,
              name: c.title,
              slot,
              calories: c.calories,
              protein: c.macros.protein,
              carbs: c.macros.carbs,
              fat: c.macros.fat,
            });
          }
        }

        onSuccess?.({
          mealType: slot,
          dateStr: targetDateStr,
          count: created.length,
          totalCalories: Math.round(totalCalories),
        });

        setFeedbackMsg(`Logged ${Math.round(totalCalories)} kcal to ${slot}`);
      }

      setTimeout(() => {
        setFeedbackMsg(null);
        setIsSaving(false);
        onClose();
      }, 360);
    } catch (err) {
      console.warn('[MealLoggerModal] save error:', err);
      setIsSaving(false);
    }
  }, [
    parsedNote,
    isSaving,
    isEditMode,
    editingMeals,
    slot,
    targetDateStr,
    userId,
    saveAsCombo,
    comboName,
    onMealLogged,
    onSuccess,
    onClose,
  ]);

  // Water quick-add handler (preserved 100%)
  const handleAddWater = useCallback(
    async (deltaMl: number) => {
      const updated = Math.max(0, Math.min(6000, waterMl + deltaMl));
      setWaterMl(updated);
      triggerVibrate(25);

      const sign = deltaMl > 0 ? `+${deltaMl}ml` : `${deltaMl}ml`;
      setFeedbackMsg(`${sign} logged! Total: ${(updated / 1000).toFixed(2)}L`);
      setTimeout(() => setFeedbackMsg(null), 1800);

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

      onWaterLogged?.(updated);
    },
    [waterMl, onWaterLogged]
  );

  const activePortionItem = useMemo(
    () => parsedNote.items.find((i) => i.id === activePortionItemId) || null,
    [parsedNote.items, activePortionItemId]
  );

  const handleRequestPhoto = useCallback(() => {
    if (!onRequestPhotoScan) return;
    onClose();
    onRequestPhotoScan(slot);
  }, [onRequestPhotoScan, onClose, slot]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={handleStepBack}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <TouchableOpacity
          accessible={false}
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />

        <Animated.View
          style={[
            styles.sheetContainer,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <View style={styles.dragHandle} />

          {/* Transient feedback toast */}
          {feedbackMsg && (
            <View style={styles.feedbackBanner}>
              <Ionicons name="checkmark-circle" size={16} color={colors.primary} style={{ marginRight: 6 }} />
              <Text accessibilityLiveRegion="polite" style={styles.feedbackText}>
                {feedbackMsg}
              </Text>
            </View>
          )}

          {step === 'capture' && (
            <MealCaptureStep
              slot={slot}
              dateLabel={formatDateLabel(targetDateStr)}
              noteText={noteText}
              onChangeNote={setNoteText}
              onChangeSlot={setSlot}
              onReview={handleReviewNote}
              onRequestPhotoScan={onRequestPhotoScan ? handleRequestPhoto : undefined}
              onOpenSearch={() => {
                setReplacingItemId(null);
                setSearchInitialTab('search');
                setSearchInitialQuery('');
                setPrevStep('capture');
                setStep('search');
              }}
              onOpenKitchen={() => {
                setPrevStep('capture');
                setStep('kitchen');
              }}
              onClose={onClose}
              kitchen={kitchen}
              usualCombos={usualCombos}
              onUseCombo={handleUseCombo}
              bottomInset={insets.bottom}
            />
          )}

          {step === 'confirm' && (
            <MealConfirmStep
              parsedNote={parsedNote}
              mealSlotLabel={slot}
              dateTimeSubtitle={formatDateTimeSubtitle(targetDateStr)}
              kitchen={kitchen}
              isEditMode={isEditMode}
              isEnhancing={isEnhancing}
              enhanceMessage={enhanceMessage}
              isSaving={isSaving}
              saveAsCombo={saveAsCombo}
              comboName={comboName}
              onToggleSaveAsCombo={setSaveAsCombo}
              onChangeComboName={setComboName}
              onBack={() => (isEditMode ? onClose() : setStep('capture'))}
              onEnhanceWithAi={handleEnhanceWithAi}
              onEditPortion={handleEditPortion}
              onRemoveItem={handleRemoveItem}
              onSelectKatoriSize={handleSelectKatoriSize}
              onResolveDisambiguation={handleResolveDisambiguation}
              onReplaceWithSearch={(item) => {
                setReplacingItemId(item.id);
                setSearchInitialTab('search');
                setSearchInitialQuery(item.foodName);
                setPrevStep('confirm');
                setStep('search');
              }}
              onAddAnotherItem={() => {
                setReplacingItemId(null);
                setSearchInitialTab('search');
                setSearchInitialQuery('');
                setPrevStep('confirm');
                setStep('search');
              }}
              onQuickUtensilPress={handleQuickUtensilPress}
              onSubmit={handleSubmitMeal}
              bottomInset={insets.bottom}
            />
          )}

          {step === 'portion' && activePortionItem && (
            <SmartPortionSheet
              item={activePortionItem}
              kitchen={kitchen}
              onConfirm={handleConfirmPortion}
              onBack={() => {
                setActivePortionItemId(null);
                setStep('confirm');
              }}
              onOpenKitchen={() => {
                setPrevStep('portion');
                setStep('kitchen');
              }}
              bottomInset={insets.bottom}
            />
          )}

          {step === 'kitchen' && (
            <MyKitchenSheet
              profile={kitchen}
              onSave={handleSaveKitchen}
              onReset={handleResetKitchen}
              onBack={() => (openKitchenInitially ? onClose() : setStep(prevStep))}
              bottomInset={insets.bottom}
            />
          )}

          {step === 'search' && (
            <ManualSearchPanel
              initialTab={searchInitialTab}
              initialQuery={searchInitialQuery}
              recentFoods={recentFoods}
              frequentFoods={frequentFoods}
              savedCombos={usualCombos}
              onSelectFood={handleSelectFoodFromSearch}
              onSelectCombo={handleUseCombo}
              onAddCustomFood={handleAddCustomFood}
              onBack={() => {
                setReplacingItemId(null);
                setStep(prevStep);
              }}
              bottomInset={insets.bottom}
            />
          )}

          {step === 'water' && (
            <View style={styles.waterRoot}>
              <View style={styles.waterHeader}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Close water logger"
                  onPress={onClose}
                  style={styles.waterCloseBtn}
                >
                  <Ionicons name="close" size={20} color={colors.text.primary} />
                </TouchableOpacity>
                <Text style={styles.waterTitle}>Daily Hydration</Text>
                <View style={{ width: 40 }} />
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[
                  styles.waterScroll,
                  { paddingBottom: Math.max(24, insets.bottom + 16) },
                ]}
              >
                <View style={styles.waterHeroCard}>
                  <View style={styles.waterIconCircle}>
                    <Ionicons name="water" size={32} color={colors.status.info} />
                  </View>
                  <Text style={styles.waterReadout}>
                    {(waterMl / 1000).toFixed(2)}L{' '}
                    <Text style={styles.waterGoalUnit}>/ {(waterGoal / 1000).toFixed(1)}L</Text>
                  </Text>
                  <Text style={styles.waterPercent}>
                    {waterGoal > 0 ? Math.round((waterMl / waterGoal) * 100) : 0}% of daily water target
                  </Text>
                  <View style={styles.waterTrack}>
                    <View
                      style={[
                        styles.waterFill,
                        {
                          width: `${
                            waterGoal > 0
                              ? Math.min(100, Math.round((waterMl / waterGoal) * 100))
                              : 0
                          }%`,
                        },
                      ]}
                    />
                  </View>
                </View>

                <Text style={styles.waterSectionLabel}>Quick add</Text>
                <View style={styles.waterButtonsRow}>
                  {([250, 500, 750] as const).map((ml) => (
                    <TouchableOpacity
                      key={ml}
                      accessibilityRole="button"
                      activeOpacity={0.82}
                      onPress={() => handleAddWater(ml)}
                      style={styles.waterPillBtn}
                    >
                      <Ionicons name="add" size={16} color={colors.status.info} />
                      <Text style={styles.waterPillText}>+{ml} ml</Text>
                      <Text style={styles.waterPillSub}>
                        {ml === 250 ? 'Glass' : ml === 500 ? 'Bottle' : 'Shaker'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ disabled: waterMl <= 0 }}
                  accessibilityLabel="Remove 250 millilitres of water"
                  activeOpacity={0.75}
                  disabled={waterMl <= 0}
                  onPress={() => handleAddWater(-250)}
                  style={[styles.waterUndoBtn, waterMl <= 0 && { opacity: 0.4 }]}
                >
                  <Ionicons name="remove-circle-outline" size={16} color={colors.text.secondary} />
                  <Text style={styles.waterUndoText}>Undo -250ml</Text>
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
// Styles (NutriBooth Light Theme tokens ONLY)
// ─────────────────────────────────────────────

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
    backgroundColor: colors.canvas,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    height: '94%',
    overflow: 'hidden',
  },
  dragHandle: {
    width: 38,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.borderDark,
    alignSelf: 'center',
    marginBottom: 6,
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandGreenLight,
    borderWidth: 1,
    borderColor: '#CFE0BE',
    marginHorizontal: spacing.lg,
    marginBottom: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radii.md,
  },
  feedbackText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semiBold,
    color: colors.primaryDeep,
  },
  // Water view styles
  waterRoot: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  waterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  waterCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.brandGreenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterTitle: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  waterScroll: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  waterHeroCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  waterIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.status.infoBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  waterReadout: {
    fontSize: 32,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  waterGoalUnit: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.medium,
    color: colors.text.secondary,
  },
  waterPercent: {
    fontSize: typography.sizes.sm,
    color: colors.text.secondary,
    marginTop: 4,
    marginBottom: spacing.md,
  },
  waterTrack: {
    width: '100%',
    height: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.status.infoBg,
    overflow: 'hidden',
  },
  waterFill: {
    height: '100%',
    borderRadius: radii.pill,
    backgroundColor: colors.status.info,
  },
  waterSectionLabel: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
    marginBottom: spacing.sm,
  },
  waterButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: spacing.lg,
  },
  waterPillBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 2,
  },
  waterPillText: {
    fontSize: typography.sizes.md,
    fontWeight: typography.weights.bold,
    color: colors.primaryDeep,
  },
  waterPillSub: {
    fontSize: 12,
    color: colors.text.secondary,
  },
  waterUndoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  waterUndoText: {
    fontSize: typography.sizes.sm,
    color: colors.text.secondary,
    fontWeight: typography.weights.medium,
  },
});
