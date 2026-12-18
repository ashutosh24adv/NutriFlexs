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

/**
 * Collapses duplicated leading brand tokens such as "Amul Amul High Protein Paneer"
 * into "Amul High Protein Paneer".
 */
export function normalizeFoodName(name: string): string {
  if (!name || typeof name !== 'string') return '';
  let clean = name.trim().replace(/\s+/g, ' ');
  clean = clean.replace(/^([A-Za-z0-9&'.-]+(?:\s+[A-Za-z0-9&'.-]+)?)\s+\1\b/i, '$1');
  return clean;
}

export const INDIAN_FOOD_CATALOG: FoodCatalogItem[] = (catalogData as FoodCatalogItem[]).map(
  (item) => ({
    ...item,
    name: normalizeFoodName(item.name),
  })
);

export function searchLocalFoods(
  query: string,
  options?: { category?: string; dietType?: string; limit?: number }
): FoodCatalogItem[] {
  const q = (query || '').toLowerCase().trim();
  const limit = options?.limit || 25;
  const categoryFilter = options?.category && options.category !== 'ALL' ? options.category : null;
  const dietFilter = options?.dietType && options.dietType !== 'ALL' ? options.dietType : null;

  const filteredByMeta = INDIAN_FOOD_CATALOG.filter((item) => {
    if (categoryFilter && item.category !== categoryFilter) {
      return false;
    }
    if (dietFilter && item.dietType !== dietFilter) {
      return false;
    }
    return true;
  });

  if (!q) {
    return filteredByMeta.slice(0, limit);
  }

  const terms = q.split(/\s+/);
  const results: { item: FoodCatalogItem; score: number }[] = [];

  for (const item of filteredByMeta) {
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
  return results.slice(0, limit).map((r) => r.item);
}
