import type { FoodCatalogItem } from '../../data/indianFoodCatalog';
import type {
  ConversionSource,
  FillFraction,
  KitchenProfile,
  PortionResult,
  UtensilType,
} from './types';

/**
 * Pure TypeScript portion & utensil converter with food-specific densities.
 * Zero React Native imports so unit tests run directly in Node.
 */

export const DEFAULT_KITCHEN_VOLUMES: KitchenProfile = {
  smallKatoriMl: 100,
  mediumKatoriMl: 150,
  largeKatoriMl: 250,
  bowlMl: 250,
  glassMl: 250,
  cupMl: 200,
  plateG: 350,
  tspMl: 5,
  tbspMl: 15,
  ladleMl: 60,
  katoriConfirmed: false,
};

export const VOLUME_UNITS: ReadonlySet<UtensilType> = new Set<UtensilType>([
  'katori_small',
  'katori_med',
  'katori_large',
  'bowl',
  'glass',
  'cup',
  'tsp',
  'tbsp',
  'ladle',
  'ml',
]);

export const KATORI_UNITS: ReadonlySet<UtensilType> = new Set<UtensilType>([
  'katori_small',
  'katori_med',
  'katori_large',
]);

export const VALID_FILL_FRACTIONS: readonly FillFraction[] = [0.25, 0.5, 0.75, 1];

export const UTENSIL_LABELS: Record<UtensilType, { singular: string; plural: string; short: string }> = {
  katori_small: { singular: 'small katori', plural: 'small katoris', short: 'S katori' },
  katori_med: { singular: 'medium katori', plural: 'medium katoris', short: 'M katori' },
  katori_large: { singular: 'large katori', plural: 'large katoris', short: 'L katori' },
  bowl: { singular: 'bowl', plural: 'bowls', short: 'Bowl' },
  plate: { singular: 'plate', plural: 'plates', short: 'Plate' },
  half_plate: { singular: 'half plate', plural: 'half plates', short: '½ plate' },
  piece: { singular: 'piece', plural: 'pieces', short: 'Piece' },
  glass: { singular: 'glass', plural: 'glasses', short: 'Glass' },
  cup: { singular: 'cup', plural: 'cups', short: 'Cup' },
  tsp: { singular: 'tsp', plural: 'tsp', short: 'tsp' },
  tbsp: { singular: 'tbsp', plural: 'tbsp', short: 'tbsp' },
  ladle: { singular: 'ladle', plural: 'ladles', short: 'Ladle' },
  scoop: { singular: 'scoop', plural: 'scoops', short: 'Scoop' },
  g: { singular: 'g', plural: 'g', short: 'g' },
  ml: { singular: 'ml', plural: 'ml', short: 'ml' },
};

/**
 * Food-specific bulk density (grams per ml).
 * Deliberately NEVER defaults non-water foods blindly to 1.0 unless they are water-based liquids.
 */
interface DensityRule {
  keywords: readonly string[];
  densityGPerMl: number;
  label: string;
}

const SPECIFIC_DENSITY_RULES: readonly DensityRule[] = [
  // Multi-word dishes & spreads first (must beat single-word ingredients like "butter"/"oil"/"milk")
  { keywords: ['peanut butter', 'almond butter'], densityGPerMl: 1.09, label: 'peanut butter' },
  { keywords: ['dal makhani', 'black lentils'], densityGPerMl: 1.08, label: 'dal makhani' },
  { keywords: ['butter chicken', 'murgh makhani', 'paneer butter masala', 'shahi paneer', 'kadhai paneer', 'kadai paneer', 'palak paneer', 'matar paneer', 'mutton', 'curry'], densityGPerMl: 1.04, label: 'gravy dish' },
  { keywords: ['kheer', 'payasam', 'halwa'], densityGPerMl: 1.08, label: 'sweet pudding' },
  { keywords: ['khichdi', 'dalia', 'cooked oats'], densityGPerMl: 0.95, label: 'khichdi/porridge' },
  { keywords: ['curd rice', 'sambar rice', 'lemon rice', 'tomato rice', 'coconut rice', 'tamarind rice'], densityGPerMl: 0.90, label: 'mixed rice' },
  { keywords: ['jeera rice'], densityGPerMl: 0.72, label: 'jeera rice' },
  { keywords: ['biryani'], densityGPerMl: 0.78, label: 'biryani' },
  { keywords: ['pulao'], densityGPerMl: 0.75, label: 'pulao' },
  { keywords: ['white rice', 'basmati', 'brown rice', 'matta rice', 'quinoa', 'cooked white rice', 'rice'], densityGPerMl: 0.70, label: 'cooked rice' },
  { keywords: ['paneer bhurji', 'egg bhurji'], densityGPerMl: 0.85, label: 'bhurji' },
  { keywords: ['puffed rice', 'murmura', 'kurmura'], densityGPerMl: 0.08, label: 'puffed rice' },
  { keywords: ['flattened rice', 'poha raw', 'aval raw'], densityGPerMl: 0.35, label: 'raw poha' },
  { keywords: ['cooked poha', 'kanda batata poha', 'poha'], densityGPerMl: 0.65, label: 'cooked poha' },
  { keywords: ['upma'], densityGPerMl: 0.88, label: 'cooked upma' },
  { keywords: ['soya chunks dry', 'soya granules dry', 'dry raw nutrela'], densityGPerMl: 0.35, label: 'dry soya' },

  // Thick dals & legumes
  { keywords: ['rajma', 'chole', 'chana masala', 'kala chana', 'lobia', 'matki'], densityGPerMl: 1.06, label: 'thick legume curry' },
  { keywords: ['dal tadka', 'dal fry', 'moong dal', 'toor dal', 'arhar', 'masoor dal', 'red lentil', 'chana dal', 'urad dal', 'panchmel', 'dal palak', 'dal'], densityGPerMl: 1.02, label: 'cooked dal' },
  { keywords: ['kadhi'], densityGPerMl: 1.02, label: 'kadhi' },
  { keywords: ['sambar'], densityGPerMl: 1.02, label: 'sambar' },
  { keywords: ['rasam'], densityGPerMl: 1.0, label: 'rasam' },

  // Dry grains, cereals, powders (airy, much lighter than water)
  { keywords: ['raw oats', 'rolled oats', 'instant oats', 'steel cut oats', 'jumbo oats', 'oatmeal', 'dry'], densityGPerMl: 0.42, label: 'dry oats' },
  { keywords: ['whey', 'protein powder', 'isolate', 'gainer', 'bcaa', 'sattu', 'powder'], densityGPerMl: 0.55, label: 'dry powder' },
  { keywords: ['chia seeds raw', 'flax seeds', 'alsi', 'pumpkin seeds', 'sunflower seeds', 'watermelon seeds', 'magaz'], densityGPerMl: 0.62, label: 'seeds' },
  { keywords: ['almond', 'almonds', 'badam', 'cashew', 'cashews', 'kaju', 'walnut', 'walnuts', 'akhrot', 'pista', 'pistachios'], densityGPerMl: 0.60, label: 'nuts' },
  { keywords: ['bhujia', 'sev', 'chips', 'doritos', 'pringles'], densityGPerMl: 0.35, label: 'dry snack' },

  // Dry sabzis vs wet sabzis
  { keywords: ['aloo gobi', 'bhindi', 'jeera aloo', 'aloo jeera', 'karela', 'arbi', 'poriyal', 'cabbage', 'carrot beans', 'dry sabzi', 'shimla mirch'], densityGPerMl: 0.68, label: 'dry sabzi' },
  { keywords: ['baingan bharta', 'sarson ka saag', 'palak saag'], densityGPerMl: 0.94, label: 'mashed sabzi' },
  { keywords: ['lauki', 'tori', 'turai', 'tinda', 'mix vegetable', 'aloo matar', 'matar mushroom', 'gatte', 'sev tameta', 'aloo posto', 'shukto'], densityGPerMl: 0.90, label: 'semi-gravy sabzi' },

  // Chutneys & dairy
  { keywords: ['chutney'], densityGPerMl: 1.05, label: 'chutney' },
  { keywords: ['raita'], densityGPerMl: 0.98, label: 'raita' },
  { keywords: ['hung curd', 'chakka', 'greek yogurt'], densityGPerMl: 1.06, label: 'thick yogurt' },
  { keywords: ['dahi', 'curd'], densityGPerMl: 1.03, label: 'dahi' },
  { keywords: ['lassi'], densityGPerMl: 1.04, label: 'lassi' },
  { keywords: ['buttermilk', 'chaas'], densityGPerMl: 1.01, label: 'chaas' },
  { keywords: ['milk', 'doodh'], densityGPerMl: 1.03, label: 'milk' },
  { keywords: ['chai', 'tea', 'coffee'], densityGPerMl: 1.01, label: 'brewed beverage' },
  { keywords: ['frooti', 'maaza', 'juice', 'gatorade', 'soda', 'thums up', 'sprite', 'monster'], densityGPerMl: 1.04, label: 'sweet drink' },

  // Pure fats, oils & syrups (after composite dishes!)
  { keywords: ['desi ghee', 'ghee', 'clarified butter'], densityGPerMl: 0.91, label: 'ghee' },
  { keywords: ['olive oil', 'mustard oil', 'coconut oil', 'cooking oil', 'oil'], densityGPerMl: 0.92, label: 'oil' },
  { keywords: ['honey', 'shahad'], densityGPerMl: 1.42, label: 'honey' },
  { keywords: ['butter', 'makkhan'], densityGPerMl: 0.95, label: 'butter' },
];

const CATEGORY_DEFAULT_DENSITY: Record<string, number> = {
  OATS_CEREALS: 0.42,
  FITNESS_PROTEIN: 0.85,
  PEANUT_BUTTER: 1.09,
  FRUITS_SEEDS: 0.72,
  BREADS: 0.55,
  DALS_LEGUMES: 1.02,
  RICE: 0.72,
  SABZI: 0.82,
  SOUTH_INDIAN: 0.95,
  SNACKS: 0.70,
  DAIRY: 1.03,
  BEVERAGES: 1.03,
  SWEETS: 1.08,
};

function isFiniteNonNeg(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

function round1(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 10) / 10;
}

function roundInt(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

export function normalizeFillFraction(raw?: number | null): FillFraction {
  if (raw === 0.25 || raw === 0.5 || raw === 0.75 || raw === 1) return raw;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 1;
  if (raw <= 0.375) return 0.25;
  if (raw <= 0.625) return 0.5;
  if (raw <= 0.875) return 0.75;
  return 1;
}

export function getFoodDensityGPerMl(food: Pick<FoodCatalogItem, 'id' | 'name' | 'category'>): {
  densityGPerMl: number;
  isSpecific: boolean;
} {
  const haystack = ` ${food.id} ${food.name} `
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  for (const rule of SPECIFIC_DENSITY_RULES) {
    if (rule.keywords.some((kw) => haystack.includes(` ${kw} `))) {
      return { densityGPerMl: rule.densityGPerMl, isSpecific: true };
    }
  }
  const catDensity = CATEGORY_DEFAULT_DENSITY[food.category];
  if (isFiniteNonNeg(catDensity) && catDensity > 0) {
    return { densityGPerMl: catDensity, isSpecific: false };
  }
  return { densityGPerMl: 0.9, isSpecific: false };
}

export function getUtensilVolumeMl(unit: UtensilType, kitchen?: Partial<KitchenProfile>): number | null {
  const k = { ...DEFAULT_KITCHEN_VOLUMES, ...kitchen };
  switch (unit) {
    case 'katori_small':
      return k.smallKatoriMl;
    case 'katori_med':
      return k.mediumKatoriMl;
    case 'katori_large':
      return k.largeKatoriMl;
    case 'bowl':
      return k.bowlMl;
    case 'glass':
      return k.glassMl;
    case 'cup':
      return k.cupMl;
    case 'tsp':
      return k.tspMl;
    case 'tbsp':
      return k.tbspMl;
    case 'ladle':
      return k.ladleMl;
    case 'ml':
      return 1;
    default:
      return null;
  }
}

function findCatalogUnitGrams(food: FoodCatalogItem, unit: UtensilType): number | null {
  const units = food.portionUnits || [];
  const exact = units.find((u) => u.unit === unit);
  if (exact && isFiniteNonNeg(exact.grams) && exact.grams > 0) {
    return exact.grams;
  }

  // Soft aliases between catalog unit names and V2 UtensilType
  const aliasMap: Partial<Record<UtensilType, string[]>> = {
    katori_small: ['small_bowl'],
    katori_med: ['bowl', 'serving'],
    katori_large: ['large_bowl'],
    bowl: ['katori_med', 'serving'],
    plate: ['plate_full', 'plate_6pcs'],
    half_plate: ['plate_half'],
    piece: ['piece_med', 'egg_1', 'whites_1', 'slice'],
    cup: ['cup_100g', 'cup_cubed'],
    tbsp: ['tbsp_1'],
    scoop: ['serving_40g'],
  };

  const aliases = aliasMap[unit] || [];
  for (const alias of aliases) {
    const found = units.find((u) => u.unit === alias);
    if (found && isFiniteNonNeg(found.grams) && found.grams > 0) {
      return found.grams;
    }
  }

  if (unit === 'half_plate') {
    const fullPlate = units.find((u) => u.unit === 'plate' || u.unit === 'plate_full');
    if (fullPlate && isFiniteNonNeg(fullPlate.grams) && fullPlate.grams > 0) {
      return fullPlate.grams * 0.5;
    }
  }

  // Handle single piece/scoop/tbsp fallback from defaultServingUnit
  if (unit === 'piece' && (food.defaultServingUnit.startsWith('piece') || food.defaultServingUnit === 'slice' || food.defaultServingUnit.startsWith('egg'))) {
    if (isFiniteNonNeg(food.defaultServingSize) && food.defaultServingSize > 0) {
      return food.defaultServingSize;
    }
  }
  if (unit === 'scoop' && food.defaultServingUnit === 'scoop' && isFiniteNonNeg(food.defaultServingSize) && food.defaultServingSize > 0) {
    return food.defaultServingSize;
  }

  return null;
}

export function formatQuantityNumber(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return '0';
  if (Math.abs(qty - 0.25) < 0.01) return '¼';
  if (Math.abs(qty - 0.5) < 0.01) return '½';
  if (Math.abs(qty - 0.75) < 0.01) return '¾';
  if (Math.abs(qty - 1.5) < 0.01) return '1½';
  if (Math.abs(qty - 2.5) < 0.01) return '2½';
  return Number.isInteger(qty) ? String(qty) : String(Math.round(qty * 100) / 100);
}

export function formatPortionLabel(
  quantity: number,
  unit: UtensilType,
  fillFraction: FillFraction,
  grams: number
): string {
  const meta = UTENSIL_LABELS[unit] || { singular: unit, plural: unit, short: unit };
  const qtyLabel = formatQuantityNumber(quantity);
  if (unit === 'g') return `${roundInt(grams)} g`;
  if (unit === 'ml') return `${roundInt(quantity * fillFraction)} ml (~${roundInt(grams)} g)`;
  const unitWord = quantity === 1 ? meta.singular : meta.plural;
  const fillPrefix =
    fillFraction === 1
      ? ''
      : fillFraction === 0.25
        ? '¼-full '
        : fillFraction === 0.5
          ? '½-full '
          : '¾-full ';
  return `${qtyLabel} ${fillPrefix}${unitWord} (${roundInt(grams)} g)`;
}

function zeroPortion(label = 'Amount needed'): PortionResult {
  return {
    grams: 0,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    sugar: undefined,
    hasSugarData: false,
    conversionSource: 'missing_reference',
    isEstimated: true,
    label,
  };
}

/**
 * Computes grams, optional volumeMl, and macros for a catalog food item + utensil + fill fraction.
 */
export function convertPortion(
  food: FoodCatalogItem,
  quantity: number,
  unit: UtensilType,
  fillFraction: FillFraction = 1,
  kitchen?: Partial<KitchenProfile>
): PortionResult {
  if (!food || !Number.isFinite(quantity) || quantity <= 0) {
    return zeroPortion('Invalid quantity');
  }

  const fill = normalizeFillFraction(fillFraction);
  const k: KitchenProfile = { ...DEFAULT_KITCHEN_VOLUMES, ...kitchen };
  const { densityGPerMl, isSpecific } = getFoodDensityGPerMl(food);

  let grams = 0;
  let volumeMl: number | undefined;
  let conversionSource: ConversionSource = 'missing_reference';
  let isEstimated = false;

  if (unit === 'g') {
    grams = quantity * fill;
    conversionSource = 'direct_weight';
    isEstimated = false;
  } else if (unit === 'ml') {
    volumeMl = quantity * fill;
    grams = volumeMl * densityGPerMl;
    conversionSource = 'food_density';
    isEstimated = !isSpecific || true;
  } else if (KATORI_UNITS.has(unit) || unit === 'bowl' || unit === 'glass' || unit === 'cup' || unit === 'ladle' || unit === 'tsp' || unit === 'tbsp') {
    const unitMl = getUtensilVolumeMl(unit, k);
    const catalogGrams = findCatalogUnitGrams(food, unit);

    // Check if user calibrated this utensil differently from default
    const defaultMl = getUtensilVolumeMl(unit, DEFAULT_KITCHEN_VOLUMES);
    const isCustomCalibrated =
      unitMl !== null &&
      defaultMl !== null &&
      Math.abs(unitMl - defaultMl) > 0.5;

    const isKatoriCalibrated = KATORI_UNITS.has(unit) && Boolean(k.katoriConfirmed);

    if (unitMl !== null && (isCustomCalibrated || isKatoriCalibrated)) {
      volumeMl = unitMl * quantity * fill;
      grams = volumeMl * densityGPerMl;
      conversionSource = 'kitchen_calibrated';
      isEstimated = true;
    } else if (catalogGrams !== null && (unit === 'tsp' || unit === 'tbsp')) {
      grams = catalogGrams * quantity * fill;
      volumeMl = unitMl !== null ? unitMl * quantity * fill : undefined;
      conversionSource = 'catalog_unit';
      isEstimated = false;
    } else if (unitMl !== null) {
      volumeMl = unitMl * quantity * fill;
      grams = volumeMl * densityGPerMl;
      conversionSource = 'food_density';
      isEstimated = true;
    } else if (catalogGrams !== null) {
      grams = catalogGrams * quantity * fill;
      conversionSource = 'catalog_unit';
      isEstimated = false;
    } else {
      return zeroPortion('Missing utensil reference');
    }
  } else if (unit === 'plate' || unit === 'half_plate') {
    const catalogGrams = findCatalogUnitGrams(food, unit);
    const basePlateG = catalogGrams !== null ? catalogGrams : unit === 'half_plate' ? k.plateG * 0.5 : k.plateG;
    grams = basePlateG * quantity * fill;
    conversionSource = catalogGrams !== null ? 'catalog_unit' : 'kitchen_calibrated';
    isEstimated = catalogGrams === null;
  } else {
    // piece, scoop
    const catalogGrams = findCatalogUnitGrams(food, unit);
    if (catalogGrams !== null) {
      grams = catalogGrams * quantity * fill;
      conversionSource = 'catalog_unit';
      isEstimated = false;
    } else if (unit === 'scoop' && (food.category === 'FITNESS_PROTEIN' || food.category === 'OATS_CEREALS')) {
      grams = 30 * quantity * fill;
      conversionSource = 'food_density';
      isEstimated = true;
    } else if (isFiniteNonNeg(food.defaultServingSize) && food.defaultServingSize > 0) {
      grams = food.defaultServingSize * quantity * fill;
      conversionSource = 'missing_reference';
      isEstimated = true;
    } else {
      return zeroPortion('No piece reference');
    }
  }

  if (!Number.isFinite(grams) || grams < 0) {
    return zeroPortion('Invalid conversion');
  }

  grams = round1(grams);
  const ratio = grams / 100;
  const calPer100 = isFiniteNonNeg(food.caloriesPer100g) ? food.caloriesPer100g : 0;
  const pPer100 = isFiniteNonNeg(food.protein) ? food.protein : 0;
  const cPer100 = isFiniteNonNeg(food.carbohydrates) ? food.carbohydrates : 0;
  const fPer100 = isFiniteNonNeg(food.fat) ? food.fat : 0;
  const fibPer100 = isFiniteNonNeg(food.fiber) ? food.fiber : 0;
  const hasSugarData = isFiniteNonNeg(food.sugar);

  return {
    grams,
    volumeMl: volumeMl !== undefined && Number.isFinite(volumeMl) ? round1(volumeMl) : undefined,
    calories: roundInt(calPer100 * ratio),
    protein: round1(pPer100 * ratio),
    carbs: round1(cPer100 * ratio),
    fat: round1(fPer100 * ratio),
    fiber: round1(fibPer100 * ratio),
    sugar: hasSugarData ? round1((food.sugar as number) * ratio) : undefined,
    hasSugarData,
    conversionSource,
    isEstimated,
    label: formatPortionLabel(quantity, unit, fill, grams),
  };
}

function isPureOilOrGhee(food: Pick<FoodCatalogItem, 'id' | 'name' | 'category'>): boolean {
  const nameLower = (food.name || '').toLowerCase();
  const idLower = (food.id || '').toLowerCase();
  if (food.category === 'BREADS' || food.category === 'DALS_LEGUMES' || food.category === 'RICE' || food.category === 'SABZI' || food.category === 'SWEETS') {
    return false;
  }
  if (idLower.includes('desi-ghee') || nameLower.startsWith('desi ghee') || nameLower === 'ghee') {
    return true;
  }
  return /^(?:olive|mustard|coconut|cooking|refined|sunflower|sesame|vegetable)\s+oil\b/.test(nameLower);
}

/**
 * Picks the most natural default utensil for a food item.
 */
export function defaultUnitForFood(food: FoodCatalogItem): UtensilType {
  const lower = `${food.id} ${food.name}`.toLowerCase();
  const def = (food.defaultServingUnit || '').toLowerCase();

  if (food.category === 'BEVERAGES' || lower.includes('lassi') || lower.includes('buttermilk') || lower.includes('chaas') || lower.includes('milk')) {
    return 'glass';
  }
  if (/\b(chai|tea|coffee)\b/.test(lower)) {
    return 'cup';
  }
  if (isPureOilOrGhee(food)) return 'tsp';
  if (food.category === 'PEANUT_BUTTER' || lower.includes('butter') || lower.includes('chutney')) return 'tbsp';
  if (lower.includes('whey') || lower.includes('protein powder') || lower.includes('isolate') || lower.includes('gainer') || def === 'scoop') {
    return 'scoop';
  }
  if (food.category === 'BREADS' || food.category === 'SOUTH_INDIAN') {
    if (lower.includes('chutney')) return 'tbsp';
    return 'piece';
  }
  if (lower.includes('egg') && !lower.includes('bhurji') && !lower.includes('curry') && !lower.includes('biryani')) {
    return 'piece';
  }
  if (food.category === 'FRUITS_SEEDS') {
    if (lower.includes('seed') || lower.includes('flax') || lower.includes('chia')) return 'tbsp';
    if (lower.includes('pomegranate') || lower.includes('papaya')) return 'bowl';
    return 'piece';
  }
  if (food.category === 'DALS_LEGUMES' || food.category === 'RICE' || food.category === 'SABZI') {
    if (lower.includes('biryani') || lower.includes('pulao')) return 'plate';
    if (lower.includes('raita') || lower.includes('dahi')) return 'katori_med';
    if (def === 'katori_small') return 'katori_small';
    if (def === 'katori_large') return 'katori_large';
    return 'katori_med';
  }
  if (food.category === 'DAIRY') {
    if (lower.includes('dahi') || lower.includes('curd') || lower.includes('raita') || lower.includes('hung curd')) return 'katori_med';
    if (lower.includes('paneer') && (lower.includes('masala') || lower.includes('palak') || lower.includes('matar') || lower.includes('kadai') || lower.includes('bhurji') || lower.includes('shahi'))) {
      return 'katori_med';
    }
    if (lower.includes('cheese slice')) return 'piece';
    if (lower.includes('greek yogurt')) return 'cup';
    return 'g';
  }
  if (food.category === 'SNACKS') {
    if (lower.includes('poha') || lower.includes('upma') || lower.includes('pav bhaji') || lower.includes('pani puri')) return 'plate';
    if (lower.includes('samosa') || lower.includes('vada pav') || lower.includes('dhokla')) return 'piece';
    return 'g';
  }
  if (food.category === 'SWEETS') {
    if (lower.includes('kheer') || lower.includes('halwa')) return 'katori_small';
    return 'piece';
  }
  if (food.category === 'OATS_CEREALS') return 'g';
  return 'g';
}

/**
 * Returns the ordered utensil choices relevant for a food item.
 */
export function availableUtensilsForFood(food: FoodCatalogItem): UtensilType[] {
  const lower = `${food.id} ${food.name}`.toLowerCase();

  if (food.category === 'BEVERAGES' || lower.includes('lassi') || lower.includes('buttermilk') || lower.includes('chaas') || lower.includes('milk') || /\b(chai|tea|coffee)\b/.test(lower)) {
    return ['glass', 'cup', 'ml', 'g'];
  }
  if (food.category === 'PEANUT_BUTTER' || isPureOilOrGhee(food) || lower.includes('butter') || lower.includes('chutney')) {
    return ['tsp', 'tbsp', 'katori_small', 'g'];
  }
  if (lower.includes('whey') || lower.includes('protein powder') || lower.includes('isolate') || lower.includes('gainer')) {
    return ['scoop', 'tbsp', 'g'];
  }
  if (food.category === 'BREADS') {
    return ['piece', 'g'];
  }
  if (food.category === 'DALS_LEGUMES' || food.category === 'SABZI') {
    return ['katori_small', 'katori_med', 'katori_large', 'bowl', 'ladle', 'g'];
  }
  if (food.category === 'RICE') {
    return ['katori_small', 'katori_med', 'katori_large', 'bowl', 'plate', 'half_plate', 'cup', 'g'];
  }
  if (food.category === 'SOUTH_INDIAN') {
    return ['piece', 'plate', 'g'];
  }
  if (food.category === 'FRUITS_SEEDS') {
    if (lower.includes('seed') || lower.includes('chia') || lower.includes('flax')) {
      return ['tbsp', 'tsp', 'katori_small', 'g'];
    }
    return ['piece', 'katori_small', 'bowl', 'cup', 'g'];
  }
  if (food.category === 'DAIRY') {
    if (lower.includes('dahi') || lower.includes('curd') || lower.includes('raita') || lower.includes('paneer')) {
      return ['katori_small', 'katori_med', 'katori_large', 'bowl', 'cup', 'g'];
    }
    return ['piece', 'cup', 'tbsp', 'g'];
  }
  if (food.category === 'SNACKS') {
    return ['plate', 'half_plate', 'piece', 'bowl', 'g'];
  }
  if (food.category === 'OATS_CEREALS') {
    return ['g', 'tbsp', 'katori_small', 'cup', 'bowl'];
  }
  return ['katori_med', 'bowl', 'plate', 'piece', 'tbsp', 'g'];
}
