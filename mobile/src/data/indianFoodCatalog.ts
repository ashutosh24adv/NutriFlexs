// Auto-generated 3,000+ Indian & Gym Food Catalog
import catalogData from './indianFoodCatalog.json';

export interface PortionUnit {
  unit: string;
  name: string;
  grams: number;
}

export interface FoodCatalogItem {
  id: string;
  name: string;
  hindiName?: string;
  category: string;
  dietType: 'VEG' | 'EGGETARIAN' | 'NON_VEG' | 'JAIN' | 'VEGAN';
  isHighProtein: boolean;
  isVerified: boolean;
  verifiedSource?: string;
  caloriesPer100g: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  fiber?: number;
  defaultServingSize: number;
  defaultServingUnit: string;
  portionUnits: PortionUnit[];
}

export const INDIAN_FOOD_CATALOG: FoodCatalogItem[] = catalogData as FoodCatalogItem[];

export const MEAL_CATEGORY_MAP: Record<string, string[]> = {
  INDIAN: ['DALS_LEGUMES', 'BREADS', 'RICE', 'SABZI', 'SOUTH_INDIAN'],
  BREAKFAST: ['OATS_CEREALS', 'SOUTH_INDIAN', 'FRUITS_SEEDS', 'PEANUT_BUTTER'],
  LUNCH: ['DALS_LEGUMES', 'BREADS', 'RICE', 'SABZI'],
  DINNER: ['DALS_LEGUMES', 'BREADS', 'RICE', 'SABZI', 'FITNESS_PROTEIN'],
  SNACKS: ['SNACKS', 'FRUITS_SEEDS', 'PEANUT_BUTTER', 'FITNESS_PROTEIN'],
};

function matchesCategoryFilter(itemCategory: string, filterCategory?: string): boolean {
  if (!filterCategory || filterCategory === 'ALL') return true;
  const mapped = MEAL_CATEGORY_MAP[filterCategory];
  if (mapped) {
    return mapped.includes(itemCategory);
  }
  return itemCategory === filterCategory;
}

export function searchLocalFoods(query: string, options?: { category?: string; dietType?: string; limit?: number }): FoodCatalogItem[] {
  const q = (query || '').toLowerCase().trim();
  const limit = options?.limit || 25;
  if (!q) {
    const filtered = INDIAN_FOOD_CATALOG.filter((item) => {
      if (!matchesCategoryFilter(item.category, options?.category)) return false;
      if (options?.dietType && options.dietType !== 'ALL' && item.dietType !== options.dietType) return false;
      return true;
    });
    return filtered.slice(0, limit);
  }

  const terms = q.split(/\s+/);
  const results: { item: FoodCatalogItem; score: number }[] = [];

  for (const item of INDIAN_FOOD_CATALOG) {
    if (!matchesCategoryFilter(item.category, options?.category)) {
      continue;
    }
    if (options?.dietType && options.dietType !== 'ALL' && item.dietType !== options.dietType) {
      continue;
    }

    const nameLower = item.name.toLowerCase();
    const hindiLower = (item.hindiName || '').toLowerCase();

    let matched = true;
    let score = 0;

    for (const term of terms) {
      if (nameLower.startsWith(term)) {
        score += 50;
      } else if (nameLower.includes(term)) {
        score += 20;
      } else if (hindiLower.includes(term)) {
        score += 15;
      } else {
        matched = false;
        break;
      }
    }

    if (matched) {
      if (item.isHighProtein) score += 10;
      if (item.isVerified) score += 5;
      results.push({ item, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, limit).map(r => r.item);
}
