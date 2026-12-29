import type { FoodCatalogItem } from '../../data/indianFoodCatalog';

export type MealSlot = 'BREAKFAST' | 'LUNCH' | 'SNACKS' | 'DINNER';

export type UtensilType =
  | 'katori_small'
  | 'katori_med'
  | 'katori_large'
  | 'bowl'
  | 'plate'
  | 'half_plate'
  | 'piece'
  | 'glass'
  | 'cup'
  | 'tsp'
  | 'tbsp'
  | 'ladle'
  | 'scoop'
  | 'g'
  | 'ml';

export type FillFraction = 0.25 | 0.5 | 0.75 | 1;

export interface KitchenProfile {
  smallKatoriMl: number;
  mediumKatoriMl: number;
  largeKatoriMl: number;
  bowlMl: number;
  glassMl: number;
  cupMl: number;
  plateG: number;
  tspMl: number;
  tbspMl: number;
  ladleMl: number;
  katoriConfirmed: boolean;
  updatedAt?: string;
}

export type ConversionSource =
  | 'kitchen_calibrated'
  | 'catalog_unit'
  | 'food_density'
  | 'direct_weight'
  | 'missing_reference';

export interface NutritionSummary {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar?: number;
  hasSugarData: boolean;
}

export interface PortionResult extends NutritionSummary {
  grams: number;
  volumeMl?: number;
  conversionSource: ConversionSource;
  isEstimated: boolean;
  label: string;
}

export type VariantType = 'homemade' | 'restaurant' | 'packaged' | 'unknown';

export type ItemStatus =
  | 'verified'
  | 'needs_size'
  | 'needs_amount'
  | 'needs_disambiguation'
  | 'not_found';

export interface DisambiguationOption {
  catalogId: string;
  label: string;
  subtitle?: string;
  variantHint?: VariantType;
  food: FoodCatalogItem;
}

export interface ParsedMealItem {
  id: string;
  rawText: string;
  cleanedText: string;
  matchedQuery: string;
  catalogItem: FoodCatalogItem | null;
  foodName: string;
  quantity: number | null;
  unit: UtensilType;
  utensilSizeSpecified: boolean;
  fillFraction: FillFraction;
  variantHint: VariantType;
  status: ItemStatus;
  statusReason?: string;
  needsSize: boolean;
  needsAmount: boolean;
  disambiguationPrompt?: string;
  disambiguationOptions: DisambiguationOption[];
  portion: PortionResult | null;
  confidence: number;
  tadkaExtraGheeTsp?: number;
  source: 'offline_parser' | 'online_ai' | 'manual';
}

export interface ParsedMealNote {
  rawNote: string;
  normalizedNote: string;
  detectedMealSlot?: MealSlot;
  variantHint: VariantType;
  items: ParsedMealItem[];
  totals: NutritionSummary;
  unresolvedCount: number;
  allVerified: boolean;
  parseSource: 'offline' | 'hybrid_online';
  parsedAt: string;
}

export interface MealComboItem {
  catalogId: string;
  foodName: string;
  quantity: number;
  unit: UtensilType;
  fillFraction: FillFraction;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  hasSugarData?: boolean;
  variantHint?: VariantType;
}

export interface MealCombo {
  id: string;
  name: string;
  mealSlot: MealSlot;
  items: MealComboItem[];
  totalCalories: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  useCount: number;
  lastUsedAt: string;
  source: 'user_saved' | 'history_suggested';
}

export interface FrequentFoodEntry {
  catalogId: string;
  foodName: string;
  category?: string;
  count: number;
  lastLoggedAt: string;
  lastUnit: UtensilType;
  lastQuantity: number;
  lastFillFraction: FillFraction;
  lastGrams: number;
  lastCalories: number;
  lastProtein: number;
  lastCarbs: number;
  lastFat: number;
  lastMealSlot?: MealSlot;
}

export interface RecentFoodEntry {
  catalogId: string;
  foodName: string;
  category?: string;
  loggedAt: string;
  unit: UtensilType;
  quantity: number;
  fillFraction: FillFraction;
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  mealSlot?: MealSlot;
}

export interface VoiceInputAvailability {
  available: boolean;
  reason?: 'no_native_stt' | 'permission_denied' | 'unsupported_platform';
  fallbackHint: string;
}

export interface VoiceRecognitionCallbacks {
  onPartial?: (text: string) => void;
  onResult?: (text: string) => void;
  onError?: (message: string) => void;
  onEnd?: () => void;
}

export interface VoiceInputProvider {
  id: string;
  isAvailable: () => Promise<boolean>;
  start: (locale: string, callbacks: VoiceRecognitionCallbacks) => Promise<void>;
  stop: () => Promise<void>;
  cancel?: () => Promise<void>;
}

export type VoiceRecognitionProvider = VoiceInputProvider;

export interface MealMemoryState {
  recentFoods: RecentFoodEntry[];
  frequentFoods: Record<string, FrequentFoodEntry>;
  savedCombos: MealCombo[];
}

export interface OnlineParsedMealItemInput {
  rawText?: string;
  foodName?: string;
  catalogId?: string | null;
  catalogMatch?: { id: string; name?: string } | null;
  matched?: boolean;
  quantity?: number | null;
  unit?: string | null;
  utensilSize?: string | null;
  fillFraction?: number | null;
  variantHint?: string | null;
  ambiguityReason?: string | null;
  candidateDishes?: string[] | null;
}

export interface DiaryHistoryEntryLike {
  id?: string;
  dateStr?: string;
  category?: string;
  mealType?: string;
  title?: string;
  foodName?: string;
  catalogId?: string;
  grams?: number;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  unit?: string;
  quantity?: number;
  mealGroupId?: string | null;
  loggedAt?: string;
}
