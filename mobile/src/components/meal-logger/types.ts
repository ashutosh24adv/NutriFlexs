import { FoodCatalogItem, PortionUnit } from '../../data/indianFoodCatalog';

export type MealSlot =
  | 'Breakfast'
  | 'Morning Snack'
  | 'Lunch'
  | 'Evening Snack'
  | 'Dinner'
  | 'Snacks';

export const ALL_MEAL_SLOTS: MealSlot[] = [
  'Breakfast',
  'Morning Snack',
  'Lunch',
  'Evening Snack',
  'Dinner',
  'Snacks',
];

export type CatalogCategoryFilter =
  | 'ALL'
  | 'RECENT'
  | 'FAVORITES'
  | 'INDIAN'
  | 'BREAKFAST'
  | 'FITNESS_PROTEIN'
  | 'OATS_CEREALS'
  | 'FRUITS_SEEDS'
  | 'SNACKS'
  | 'LUNCH'
  | 'DINNER'
  | 'PEANUT_BUTTER'
  | 'DALS_LEGUMES'
  | 'BREADS'
  | 'RICE';

export interface CategoryFilterOption {
  key: CatalogCategoryFilter;
  label: string;
}

export const ESSENTIAL_FILTERS: CategoryFilterOption[] = [
  { key: 'RECENT', label: 'Recent' },
  { key: 'FAVORITES', label: 'Favorites' },
  { key: 'INDIAN', label: 'Indian' },
  { key: 'ALL', label: 'All' },
  { key: 'BREAKFAST', label: 'Breakfast' },
  { key: 'FITNESS_PROTEIN', label: 'Protein' },
  { key: 'OATS_CEREALS', label: 'Oats & Cereals' },
  { key: 'FRUITS_SEEDS', label: 'Fruits' },
  { key: 'SNACKS', label: 'Snacks' },
  { key: 'DALS_LEGUMES', label: 'Dals & Curries' },
  { key: 'BREADS', label: 'Rotis & Breads' },
  { key: 'RICE', label: 'Rice & Pulao' },
];

export type DietFilterOption = 'ALL' | 'VEG' | 'EGGETARIAN' | 'NON_VEG';
export type TadkaLevel = 'NONE' | 'HOMESTYLE' | 'STANDARD' | 'DHABA';
export type GheeLevel = 'NONE' | 'LIGHT' | 'DESI';

export interface CalculatedNutrition {
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface SelectedFoodDraft {
  draftId: string;
  food: FoodCatalogItem;
  portion: PortionUnit | null;
  quantity: number;
  tadkaLevel: TadkaLevel;
  gheeLevel: GheeLevel;
  nutrition: CalculatedNutrition;
}

export function getPreparationLabel(name?: string): 'Raw / Dry' | 'Cooked' | null {
  if (!name) return null;
  const lower = name.toLowerCase();
  if (/\b(raw|dry|uncooked)\b/.test(lower)) return 'Raw / Dry';
  if (/\b(cooked|boiled|steamed|grilled|roasted|fried|baked|shaken|mixed|overnight)\b/.test(lower)) {
    return 'Cooked';
  }
  return null;
}

export function getDietDotColor(diet?: string): string {
  switch (diet) {
    case 'NON_VEG':
      return '#EA580C';
    case 'EGGETARIAN':
      return '#D97706';
    case 'VEGAN':
    case 'VEG':
    default:
      return '#2F7D16';
  }
}

export function getCategoryIconName(category?: string): string {
  switch (category) {
    case 'FITNESS_PROTEIN':
      return 'barbell-outline';
    case 'OATS_CEREALS':
      return 'cafe-outline';
    case 'PEANUT_BUTTER':
      return 'nutrition-outline';
    case 'FRUITS_SEEDS':
      return 'leaf-outline';
    case 'BREADS':
      return 'disc-outline';
    case 'DALS_LEGUMES':
    case 'SABZI':
      return 'restaurant-outline';
    case 'RICE':
      return 'bowl-outline';
    case 'SOUTH_INDIAN':
      return 'sunny-outline';
    case 'SNACKS':
      return 'fast-food-outline';
    default:
      return 'nutrition-outline';
  }
}

export function isDalOrSabziFood(food: FoodCatalogItem | null): boolean {
  if (!food) return false;
  return food.category === 'DALS_LEGUMES' || food.category === 'SABZI';
}

export function isBreadOrRotiFood(food: FoodCatalogItem | null): boolean {
  if (!food) return false;
  const nameLower = food.name.toLowerCase();
  return (
    food.category === 'BREADS' ||
    nameLower.includes('roti') ||
    nameLower.includes('paratha') ||
    nameLower.includes('phulka')
  );
}

export function computeFoodNutrition(params: {
  food: FoodCatalogItem | null;
  portion: PortionUnit | null;
  quantity: number;
  tadkaLevel: TadkaLevel;
  gheeLevel: GheeLevel;
}): CalculatedNutrition {
  const { food, portion, quantity, tadkaLevel, gheeLevel } = params;
  if (!food) {
    return { grams: 0, calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  }

  const qty = Math.max(0.1, Number.isFinite(quantity) ? quantity : 1);
  const unitGrams = portion ? portion.grams : food.defaultServingSize || 100;
  const totalGrams = Math.round(unitGrams * qty);
  const factor = totalGrams / 100;

  let cals = food.caloriesPer100g * factor;
  const p = food.protein * factor;
  const c = food.carbohydrates * factor;
  let f = food.fat * factor;
  const fib = (food.fiber || 0) * factor;

  if (isDalOrSabziFood(food)) {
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

  if (isBreadOrRotiFood(food)) {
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
}
