import type { FoodCatalogItem } from '../../data/indianFoodCatalog';
import {
  DISAMBIGUATION_GROUPS,
  HINGLISH_ALIASES,
  KNOWN_UNCATALOGED_TERMS,
  NOTE_FILLER_PHRASES,
  detectVariantFromText,
  resolveAliasCatalogId,
  type AliasEntry,
} from './hinglishAliases';
import {
  DEFAULT_KITCHEN_VOLUMES,
  KATORI_UNITS,
  convertPortion,
  defaultUnitForFood,
  normalizeFillFraction,
} from './portionConverter';
import type {
  DisambiguationOption,
  FillFraction,
  ItemStatus,
  KitchenProfile,
  MealSlot,
  NutritionSummary,
  OnlineParsedMealItemInput,
  ParsedMealItem,
  ParsedMealNote,
  UtensilType,
  VariantType,
} from './types';

/**
 * Deterministic offline Smart Meal Note parser (EN + Hindi + Hinglish).
 * Pure TypeScript (zero React Native imports) so unit tests run directly in Node.
 */

const DEVANAGARI_DIGITS: Readonly<Record<string, string>> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  ek: 1,
  एक: 1,
  two: 2,
  do: 2,
  दो: 2,
  three: 3,
  teen: 3,
  तीन: 3,
  four: 4,
  char: 4,
  chaar: 4,
  चार: 4,
  five: 5,
  paanch: 5,
  panch: 5,
  पांच: 5,
  पाँच: 5,
  six: 6,
  che: 6,
  chhe: 6,
  chhah: 6,
  छह: 6,
  seven: 7,
  saat: 7,
  सात: 7,
  eight: 8,
  aath: 8,
  आठ: 8,
  nine: 9,
  nau: 9,
  नौ: 9,
  ten: 10,
  das: 10,
  दस: 10,
  half: 0.5,
  aadha: 0.5,
  adha: 0.5,
  aadhi: 0.5,
  adhi: 0.5,
  आधा: 0.5,
  आधी: 0.5,
  quarter: 0.25,
  pauna: 0.75,
  pauni: 0.75,
  पौना: 0.75,
  sawa: 1.25,
  सवा: 1.25,
  dedh: 1.5,
  डेढ़: 1.5,
  dhai: 2.5,
  dhaai: 2.5,
  ढाई: 2.5,
};

const AMBIGUOUS_QTY_PATTERNS: readonly string[] = [
  'a bit of',
  'a bit',
  'a little',
  'little bit',
  'thoda sa',
  'thodi si',
  'thode se',
  'thoda',
  'thodi',
  'thode',
  'some',
  'kuch',
  'zara',
  'little',
  'थोड़ा सा',
  'थोड़ी सी',
  'थोड़ा',
  'थोड़ी',
  'कुछ',
  'ज़रा',
];

const SIZE_MODIFIERS: ReadonlyArray<{ size: 'small' | 'med' | 'large'; words: readonly string[] }> = [
  { size: 'small', words: ['small', 'sm', 'chhota', 'chhoti', 'chota', 'choti', 'mini', 'छोटा', 'छोटी'] },
  { size: 'med', words: ['medium', 'med', 'regular', 'normal', 'standard', 'मीडियम', 'मध्यम'] },
  { size: 'large', words: ['large', 'lg', 'big', 'bada', 'badi', 'badha', 'badhi', 'huge', 'बड़ा', 'बड़ी'] },
];

const FILL_MODIFIERS: ReadonlyArray<{ fill: FillFraction; patterns: readonly string[] }> = [
  { fill: 0.25, patterns: ['1/4 full', 'quarter full', '¼ full', 'one fourth full'] },
  { fill: 0.5, patterns: ['1/2 full', 'half full', '½ full', 'half-full'] },
  { fill: 0.75, patterns: ['3/4 full', 'three fourth full', '¾ full'] },
];

const UNIT_TOKENS: ReadonlyArray<{ unit: UtensilType | 'katori_unspecified'; tokens: readonly string[] }> = [
  { unit: 'katori_small', tokens: ['small katori', 'chhoti katori', 'choti katori', 'katori small', 'katori_small'] },
  { unit: 'katori_large', tokens: ['large katori', 'badi katori', 'big katori', 'katori large', 'katori_large'] },
  { unit: 'katori_med', tokens: ['medium katori', 'med katori', 'regular katori', 'katori med', 'katori_med'] },
  { unit: 'katori_unspecified', tokens: ['katoris', 'katori', 'katorie', 'कटोरी', 'कटोरियाँ'] },
  { unit: 'half_plate', tokens: ['half plate', 'half-plate', 'half_plate', 'aadhi plate', 'adhi plate'] },
  { unit: 'plate', tokens: ['plates', 'plate', 'full plate', 'प्लेट'] },
  { unit: 'bowl', tokens: ['bowls', 'bowl', 'बाउल'] },
  { unit: 'glass', tokens: ['glasses', 'glass', 'gilas', 'गिलास'] },
  { unit: 'cup', tokens: ['cups', 'cup', 'कप'] },
  { unit: 'tbsp', tokens: ['tablespoons', 'tablespoon', 'tbsp', 'bada chammach', 'बड़ा चम्मच'] },
  { unit: 'tsp', tokens: ['teaspoons', 'teaspoon', 'tsp', 'chammach', 'chamach', 'chhota chammach', 'चम्मच'] },
  { unit: 'ladle', tokens: ['ladles', 'ladle', 'karchhi', 'karchi', 'करछी'] },
  { unit: 'scoop', tokens: ['scoops', 'scoop', 'स्कूप'] },
  { unit: 'piece', tokens: ['pieces', 'piece', 'pcs', 'pc', 'slices', 'slice', 'पीस', 'टुकड़ा'] },
  { unit: 'ml', tokens: ['milliliters', 'millilitres', 'ml', 'मिली'] },
  { unit: 'g', tokens: ['grams', 'gram', 'gms', 'gm', 'g', 'ग्राम'] },
];

// Pre-sort aliases longest-first once at module load for exact dish precision
const FLAT_ALIASES: ReadonlyArray<{ phrase: string; entry: AliasEntry }> = HINGLISH_ALIASES.flatMap((entry) =>
  entry.aliases.map((alias) => ({ phrase: alias.toLowerCase(), entry }))
).sort((a, b) => b.phrase.length - a.phrase.length);

function normalizeScriptDigits(input: string): string {
  return input
    .replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] || ch)
    .replace(/1½/g, '1.5 ')
    .replace(/2½/g, '2.5 ')
    .replace(/½/g, '0.5 ')
    .replace(/¼/g, '0.25 ')
    .replace(/¾/g, '0.75 ');
}

function singularizeWord(word: string): string[] {
  if (word.length < 4) return [];
  // Keep naturally plural-looking words / non-plural endings intact
  if (word.endsWith('ss') || word.endsWith('us')) return [];
  const candidates: string[] = [];
  if (word.endsWith('ies') && word.length > 4) {
    candidates.push(`${word.slice(0, -3)}y`);
  }
  if (word.endsWith('es') && word.length > 4) {
    candidates.push(word.slice(0, -1));
    candidates.push(word.slice(0, -2));
  } else if (word.endsWith('s')) {
    candidates.push(word.slice(0, -1));
  }
  return candidates;
}

/**
 * Generates ordered lookup candidates: exact query first, then safe singularized
 * fallbacks so e.g. "2 rotis" -> "roti", "2 gulab jamuns" -> "gulab jamun",
 * while keeping "oats", "peas", "lentils", "chips", "hummus", "lassi", "chaas" intact.
 */
function buildQueryVariants(query: string): string[] {
  const seen = new Set<string>([query]);
  const out: string[] = [query];
  const words = query.split(/\s+/).filter(Boolean);
  if (words.length === 0) return out;

  // Singularize the last word (covers "rotis", "gulab jamuns", "aloo parathas", "boiled eggs")
  const lastIdx = words.length - 1;
  for (const alt of singularizeWord(words[lastIdx])) {
    const next = [...words.slice(0, lastIdx), alt].join(' ');
    if (!seen.has(next)) {
      seen.add(next);
      out.push(next);
    }
  }

  // Also singularize all eligible words for multi-word plurals (e.g. "chilled boiled eggs")
  if (words.length > 1) {
    const singularAll = words
      .map((w) => singularizeWord(w)[0] || w)
      .join(' ');
    if (!seen.has(singularAll)) {
      seen.add(singularAll);
      out.push(singularAll);
    }
  }

  return out;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  const hasAscii = /^[a-z0-9\s._'-]+$/i.test(phrase);
  if (hasAscii) {
    const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(phrase)}(?:$|[^a-z0-9])`, 'i');
    return re.test(haystack);
  }
  return haystack.includes(phrase);
}

function removeWholePhrase(haystack: string, phrase: string): string {
  const hasAscii = /^[a-z0-9\s._'-]+$/i.test(phrase);
  if (hasAscii) {
    const re = new RegExp(`(?:^|(?<=[^a-z0-9]))${escapeRegExp(phrase)}(?=$|[^a-z0-9])`, 'gi');
    return haystack.replace(re, ' ');
  }
  return haystack.split(phrase).join(' ');
}

function detectMealSlot(raw: string): MealSlot | undefined {
  const lower = raw.toLowerCase();
  if (/\b(breakfast|nashta|subah)\b/.test(lower) || lower.includes('नाश्ता')) return 'BREAKFAST';
  if (/\b(lunch|dopahar)\b/.test(lower) || lower.includes('दोपहर')) return 'LUNCH';
  if (/\b(dinner|raat)\b/.test(lower) || lower.includes('रात')) return 'DINNER';
  if (/\b(snack|snacks|sham|shaam|evening)\b/.test(lower) || lower.includes('शाम')) return 'SNACKS';
  return undefined;
}

function stripFillers(text: string): string {
  let out = ` ${text} `;
  const sorted = [...NOTE_FILLER_PHRASES].sort((a, b) => b.length - a.length);
  for (const filler of sorted) {
    if (containsWholePhrase(out, filler)) {
      out = removeWholePhrase(out, filler);
    }
  }
  // Remove variant words only after variantHint was already captured
  const variantWords = ['homemade', 'home made', 'home-made', 'ghar ka', 'ghar ki', 'ghar ke', 'gharka', 'restaurant', 'hotel', 'dhaba', 'takeout', 'takeaway', 'swiggy', 'zomato', 'packaged', 'packet', 'bahar ka', 'bahar ki', 'bahar se'];
  for (const vw of variantWords) {
    if (containsWholePhrase(out, vw)) {
      out = removeWholePhrase(out, vw);
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function splitIntoClauses(normalizedNote: string): string[] {
  // Replace separators with a pipe delimiter
  const separated = normalizedNote
    .replace(/[\n\r;,+&]+/g, ' | ')
    .replace(/\b(?:and|aur|tatha|with|ke saath|ke sath)\b/gi, ' | ')
    .replace(/(?:और|तथा|के साथ)/g, ' | ');

  return separated
    .split('|')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^(and|aur|with)$/i.test(s));
}

interface ExtractedQuantityUnit {
  quantity: number | null;
  explicitQuantity: boolean;
  ambiguousAmount: boolean;
  unit: UtensilType | null;
  utensilSizeSpecified: boolean;
  fillFraction: FillFraction;
  remainder: string;
}

function extractQuantityAndUnit(clause: string): ExtractedQuantityUnit {
  let working = clause.toLowerCase().replace(/\s+/g, ' ').trim();
  let ambiguousAmount = false;
  let fillFraction: FillFraction = 1;

  // Check fill modifiers first (e.g. "half full katori")
  for (const fm of FILL_MODIFIERS) {
    for (const pat of fm.patterns) {
      if (working.includes(pat)) {
        fillFraction = fm.fill;
        working = working.split(pat).join(' ').replace(/\s+/g, ' ').trim();
      }
    }
  }

  // Check ambiguous quantity words
  for (const amb of AMBIGUOUS_QTY_PATTERNS) {
    if (containsWholePhrase(working, amb)) {
      ambiguousAmount = true;
      working = removeWholePhrase(working, amb).replace(/\s+/g, ' ').trim();
      break;
    }
  }

  // Extract explicit numeric quantity (supports glued forms like "100g", "200ml", "1.5tbsp", "1/2")
  let quantity: number | null = null;
  let explicitQuantity = false;

  // 1) Mixed fraction e.g. "1 1/2"
  const mixedFrac = working.match(/(?:^|\s)(\d+)\s+(\d+)\s*\/\s*(\d+)(?=\s|[a-z]|$)/i);
  if (mixedFrac && Number(mixedFrac[3]) > 0) {
    quantity = Number(mixedFrac[1]) + Number(mixedFrac[2]) / Number(mixedFrac[3]);
    explicitQuantity = true;
    working = working.replace(mixedFrac[0], ' ').replace(/\s+/g, ' ').trim();
  }

  // 2) Simple fraction e.g. "1/2", "3/4"
  if (!explicitQuantity) {
    const frac = working.match(/(?:^|\s)(\d+)\s*\/\s*(\d+)(?=\s|[a-z]|$)/i);
    if (frac && Number(frac[2]) > 0) {
      quantity = Number(frac[1]) / Number(frac[2]);
      explicitQuantity = true;
      working = working.replace(frac[0], ' ').replace(/\s+/g, ' ').trim();
    }
  }

  // 3) Decimal or integer (including glued units like "150g", "200ml")
  if (!explicitQuantity) {
    const glued = working.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*(g|gm|gms|gram|grams|ml|tsp|tbsp|kg)\b/i);
    if (glued) {
      const val = Number(glued[1]);
      if (Number.isFinite(val) && val > 0) {
        const u = glued[2].toLowerCase();
        quantity = u === 'kg' ? val * 1000 : val;
        explicitQuantity = true;
        // Keep normalized unit token in place for step below
        const replacementUnit = u === 'kg' ? 'g' : u;
        working = working.replace(glued[0], ` ${replacementUnit} `).replace(/\s+/g, ' ').trim();
      }
    }
  }

  if (!explicitQuantity) {
    const numMatch = working.match(/(?:^|\s)(\d+(?:\.\d+)?)(?=\s|$)/);
    if (numMatch) {
      const val = Number(numMatch[1]);
      if (Number.isFinite(val) && val > 0) {
        quantity = val;
        explicitQuantity = true;
        working = working.replace(numMatch[0], ' ').replace(/\s+/g, ' ').trim();
      }
    }
  }

  // 4) Word number (ek, do, aadha, half, pauna, dedh, dhai, one, two...)
  if (!explicitQuantity) {
    for (const [word, val] of Object.entries(WORD_NUMBERS)) {
      if (containsWholePhrase(working, word)) {
        // Avoid stripping "a" inside foods like "vitamin a"
        if (word === 'a' && !/^a\s+/.test(working)) continue;
        quantity = val;
        explicitQuantity = true;
        working = removeWholePhrase(working, word).replace(/\s+/g, ' ').trim();
        break;
      }
    }
  }

  // Detect standalone size modifier (small / chhota / medium / large / bada)
  let detectedSize: 'small' | 'med' | 'large' | null = null;
  for (const sm of SIZE_MODIFIERS) {
    for (const w of sm.words) {
      if (containsWholePhrase(working, w)) {
        detectedSize = sm.size;
        working = removeWholePhrase(working, w).replace(/\s+/g, ' ').trim();
        break;
      }
    }
    if (detectedSize) break;
  }

  // Detect unit token
  let unit: UtensilType | null = null;
  let utensilSizeSpecified = detectedSize !== null;

  for (const entry of UNIT_TOKENS) {
    for (const token of entry.tokens) {
      if (containsWholePhrase(working, token)) {
        if (entry.unit === 'katori_unspecified') {
          if (detectedSize === 'small') unit = 'katori_small';
          else if (detectedSize === 'large') unit = 'katori_large';
          else unit = 'katori_med';
          // utensilSizeSpecified stays true ONLY if small/med/large was explicitly stated
        } else if (entry.unit === 'katori_small' || entry.unit === 'katori_med' || entry.unit === 'katori_large') {
          unit = entry.unit;
          utensilSizeSpecified = true;
        } else {
          unit = entry.unit;
        }
        working = removeWholePhrase(working, token).replace(/\s+/g, ' ').trim();
        break;
      }
    }
    if (unit) break;
  }

  // Special case: "half" right before a katori/bowl/plate without explicit number
  if (ambiguousAmount) {
    quantity = null;
    explicitQuantity = false;
  }

  return {
    quantity: explicitQuantity ? quantity : null,
    explicitQuantity,
    ambiguousAmount,
    unit,
    utensilSizeSpecified,
    fillFraction,
    remainder: working.replace(/^[\s.,:-]+|[\s.,:-]+$/g, '').trim(),
  };
}

function buildCatalogIndex(catalog: FoodCatalogItem[]): Map<string, FoodCatalogItem> {
  const map = new Map<string, FoodCatalogItem>();
  for (const item of catalog) {
    map.set(item.id, item);
  }
  return map;
}

function resolveDisambiguationOptions(
  optionRefs: ReadonlyArray<{ catalogId: string; label: string; subtitle?: string; variantHint?: VariantType }>,
  catalogById: Map<string, FoodCatalogItem>
): DisambiguationOption[] {
  const out: DisambiguationOption[] = [];
  for (const ref of optionRefs) {
    const food = catalogById.get(ref.catalogId);
    if (!food) continue;
    out.push({
      catalogId: food.id,
      label: ref.label,
      subtitle: ref.subtitle,
      variantHint: ref.variantHint,
      food,
    });
  }
  return out;
}

function findFuzzyCatalogMatch(query: string, catalog: FoodCatalogItem[]): { item: FoodCatalogItem | null; score: number } {
  const q = query.toLowerCase().trim();
  if (!q || q.length < 3) return { item: null, score: 0 };

  // Strict exact-or-high-overlap match so we never match random unrelated items
  const terms = q.split(/\s+/).filter((t) => t.length >= 2);
  if (terms.length === 0) return { item: null, score: 0 };

  let best: FoodCatalogItem | null = null;
  let bestScore = 0;

  for (const item of catalog) {
    const nameLower = item.name.toLowerCase();
    const hindiLower = (item.hindiName || '').toLowerCase();

    let matchedTerms = 0;
    let score = 0;
    for (const term of terms) {
      if (containsWholePhrase(nameLower, term)) {
        matchedTerms += 1;
        score += 30;
      } else if (hindiLower && hindiLower.includes(term)) {
        matchedTerms += 1;
        score += 25;
      }
    }

    if (matchedTerms === terms.length && score > bestScore) {
      // Bonus for shorter / more specific dish name match
      const brevityBonus = Math.max(0, 20 - Math.floor(nameLower.length / 6));
      bestScore = score + brevityBonus;
      best = item;
    }
  }

  return bestScore >= 35 ? { item: best, score: bestScore } : { item: null, score: 0 };
}

function computeTotals(items: ParsedMealItem[]): NutritionSummary {
  let calories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;
  let sugar = 0;
  let hasAnySugar = false;

  for (const item of items) {
    if (!item.portion) continue;
    // Skip not_found or ambiguous/needs_amount from verified meal totals
    if (item.status === 'not_found' || item.status === 'needs_amount' || item.status === 'needs_disambiguation') {
      continue;
    }
    calories += item.portion.calories;
    protein += item.portion.protein;
    carbs += item.portion.carbs;
    fat += item.portion.fat;
    fiber += item.portion.fiber;
    if (item.portion.hasSugarData && typeof item.portion.sugar === 'number') {
      sugar += item.portion.sugar;
      hasAnySugar = true;
    }
  }

  return {
    calories: Math.round(calories),
    protein: Math.round(protein * 10) / 10,
    carbs: Math.round(carbs * 10) / 10,
    fat: Math.round(fat * 10) / 10,
    fiber: Math.round(fiber * 10) / 10,
    sugar: hasAnySugar ? Math.round(sugar * 10) / 10 : undefined,
    hasSugarData: hasAnySugar,
  };
}

function makeItemId(index: number): string {
  return `pm_${index}_${Date.now().toString(36).slice(-4)}`;
}

function buildParsedStatus(opts: {
  hasCatalogItem: boolean;
  isDisambiguated: boolean;
  ambiguousAmount: boolean;
  unit: UtensilType;
  utensilSizeSpecified: boolean;
  kitchen: KitchenProfile;
}): { status: ItemStatus; needsSize: boolean; needsAmount: boolean; reason?: string } {
  if (!opts.hasCatalogItem) {
    return { status: 'not_found', needsSize: false, needsAmount: false, reason: 'Not found in offline catalog' };
  }

  const needsSize = KATORI_UNITS.has(opts.unit) && !opts.utensilSizeSpecified && !opts.kitchen.katoriConfirmed;

  if (!opts.isDisambiguated) {
    return {
      status: 'needs_disambiguation',
      needsSize,
      needsAmount: opts.ambiguousAmount,
      reason: 'Choose the exact dish',
    };
  }

  if (opts.ambiguousAmount) {
    return {
      status: 'needs_amount',
      needsSize,
      needsAmount: true,
      reason: 'How much did you have?',
    };
  }

  if (needsSize) {
    return {
      status: 'needs_size',
      needsSize: true,
      needsAmount: false,
      reason: 'How large was your katori?',
    };
  }

  return {
    status: 'verified',
    needsSize: false,
    needsAmount: false,
  };
}

/**
 * Deterministic offline parser for EN / Hindi / Hinglish meal notes.
 */
export function parseMealNote(
  rawText: string,
  kitchenProfile: Partial<KitchenProfile> | undefined,
  catalog: FoodCatalogItem[]
): ParsedMealNote {
  const kitchen: KitchenProfile = { ...DEFAULT_KITCHEN_VOLUMES, ...kitchenProfile };
  const rawNote = typeof rawText === 'string' ? rawText.trim() : '';
  const normalizedNote = normalizeScriptDigits(rawNote).replace(/\s+/g, ' ').trim();
  const detectedMealSlot = detectMealSlot(rawNote);
  const noteVariant = detectVariantFromText(rawNote);
  const catalogById = buildCatalogIndex(catalog);

  if (!normalizedNote) {
    return {
      rawNote,
      normalizedNote: '',
      detectedMealSlot,
      variantHint: noteVariant,
      items: [],
      totals: { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, hasSugarData: false },
      unresolvedCount: 0,
      allVerified: false,
      parseSource: 'offline',
      parsedAt: new Date().toISOString(),
    };
  }

  const clauses = splitIntoClauses(normalizedNote);
  const items: ParsedMealItem[] = [];

  clauses.forEach((rawClause, idx) => {
    const clauseVariant = detectVariantFromText(rawClause);
    const effectiveVariant: VariantType = clauseVariant !== 'unknown' ? clauseVariant : noteVariant;
    const fillerStripped = stripFillers(rawClause);
    if (!fillerStripped) return;

    const extracted = extractQuantityAndUnit(fillerStripped);
    const foodQuery = extracted.remainder.replace(/\s+/g, ' ').trim().toLowerCase();
    if (!foodQuery) return;

    const queryVariants = buildQueryVariants(foodQuery);

    // 1) Check specific EN/HI/Hinglish aliases FIRST (longest match wins -> exact dish precision)
    let matchedAlias: AliasEntry | null = null;
    for (const qv of queryVariants) {
      for (const candidate of FLAT_ALIASES) {
        if (containsWholePhrase(qv, candidate.phrase)) {
          matchedAlias = candidate.entry;
          break;
        }
      }
      if (matchedAlias) break;
    }

    // 2) Check disambiguation groups (only if no specific alias matched!)
    let matchedGroup: (typeof DISAMBIGUATION_GROUPS)[number] | undefined;
    if (!matchedAlias) {
      for (const qv of queryVariants) {
        matchedGroup = DISAMBIGUATION_GROUPS.find((g) => g.triggers.some((t) => containsWholePhrase(qv, t)));
        if (matchedGroup) break;
      }
    }

    if (matchedGroup) {
      const options = resolveDisambiguationOptions(matchedGroup.options, catalogById);
      const firstFood = options[0]?.food || null;
      const unit: UtensilType = extracted.unit || (firstFood ? defaultUnitForFood(firstFood) : 'katori_med');
      const statusInfo = buildParsedStatus({
        hasCatalogItem: options.length > 0,
        isDisambiguated: false,
        ambiguousAmount: extracted.ambiguousAmount,
        unit,
        utensilSizeSpecified: extracted.utensilSizeSpecified,
        kitchen,
      });

      items.push({
        id: makeItemId(idx),
        rawText: rawClause,
        cleanedText: fillerStripped,
        matchedQuery: foodQuery,
        catalogItem: null,
        foodName: options[0] ? foodQuery.charAt(0).toUpperCase() + foodQuery.slice(1) : foodQuery,
        quantity: extracted.ambiguousAmount ? null : extracted.quantity ?? 1,
        unit,
        utensilSizeSpecified: extracted.utensilSizeSpecified,
        fillFraction: extracted.fillFraction,
        variantHint: effectiveVariant,
        status: statusInfo.status,
        statusReason: statusInfo.reason,
        needsSize: statusInfo.needsSize,
        needsAmount: statusInfo.needsAmount,
        disambiguationPrompt: matchedGroup.prompt,
        disambiguationOptions: options,
        portion: null,
        confidence: 0.55,
        source: 'offline_parser',
      });
      return;
    }

    // 3) Check known uncataloged Indian items -> honest not_found (NEVER fabricate!)
    if (!matchedAlias) {
      let uncatalogedReason: string | undefined;
      for (const qv of queryVariants) {
        uncatalogedReason = KNOWN_UNCATALOGED_TERMS.get(qv);
        if (uncatalogedReason) break;
      }
      if (uncatalogedReason) {
        items.push({
          id: makeItemId(idx),
          rawText: rawClause,
          cleanedText: fillerStripped,
          matchedQuery: foodQuery,
          catalogItem: null,
          foodName: foodQuery.charAt(0).toUpperCase() + foodQuery.slice(1),
          quantity: extracted.ambiguousAmount ? null : extracted.quantity ?? 1,
          unit: extracted.unit || 'cup',
          utensilSizeSpecified: extracted.utensilSizeSpecified,
          fillFraction: extracted.fillFraction,
          variantHint: effectiveVariant,
          status: 'not_found',
          statusReason: uncatalogedReason,
          needsSize: false,
          needsAmount: extracted.ambiguousAmount,
          disambiguationOptions: [],
          portion: null,
          confidence: 0,
          source: 'offline_parser',
        });
        return;
      }
    }

    // 4) Resolve catalog item via alias or strict fuzzy match
    let catalogItem: FoodCatalogItem | null = null;
    let displayLabel = foodQuery.charAt(0).toUpperCase() + foodQuery.slice(1);
    let confidence = 0;

    if (matchedAlias) {
      const resolvedId = resolveAliasCatalogId(matchedAlias, effectiveVariant);
      catalogItem = catalogById.get(resolvedId) || catalogById.get(matchedAlias.catalogId) || null;
      displayLabel = catalogItem ? matchedAlias.label : displayLabel;
      confidence = catalogItem ? 0.92 : 0;
    } else {
      let bestFuzzy: { item: FoodCatalogItem | null; score: number } = { item: null, score: 0 };
      for (const qv of queryVariants) {
        const fuzzy = findFuzzyCatalogMatch(qv, catalog);
        if (fuzzy.item) {
          bestFuzzy = fuzzy;
          break;
        }
      }
      if (bestFuzzy.item) {
        catalogItem = bestFuzzy.item;
        displayLabel = bestFuzzy.item.name;
        confidence = Math.min(0.85, bestFuzzy.score / 80);
      }
    }

    if (!catalogItem) {
      items.push({
        id: makeItemId(idx),
        rawText: rawClause,
        cleanedText: fillerStripped,
        matchedQuery: foodQuery,
        catalogItem: null,
        foodName: displayLabel,
        quantity: extracted.ambiguousAmount ? null : extracted.quantity ?? 1,
        unit: extracted.unit || 'g',
        utensilSizeSpecified: extracted.utensilSizeSpecified,
        fillFraction: extracted.fillFraction,
        variantHint: effectiveVariant,
        status: 'not_found',
        statusReason: 'Not found in offline catalog. Tap to search or add custom.',
        needsSize: false,
        needsAmount: extracted.ambiguousAmount,
        disambiguationOptions: [],
        portion: null,
        confidence: 0,
        source: 'offline_parser',
      });
      return;
    }

    const unit: UtensilType = extracted.unit || defaultUnitForFood(catalogItem);
    const defaultQty = unit === 'g' ? catalogItem.defaultServingSize || 100 : unit === 'ml' ? 200 : 1;
    const quantity = extracted.ambiguousAmount ? null : extracted.quantity ?? defaultQty;

    const statusInfo = buildParsedStatus({
      hasCatalogItem: true,
      isDisambiguated: true,
      ambiguousAmount: extracted.ambiguousAmount,
      unit,
      utensilSizeSpecified: extracted.utensilSizeSpecified,
      kitchen,
    });

    const portion =
      quantity !== null
        ? convertPortion(catalogItem, quantity, unit, extracted.fillFraction, kitchen)
        : null;

    items.push({
      id: makeItemId(idx),
      rawText: rawClause,
      cleanedText: fillerStripped,
      matchedQuery: foodQuery,
      catalogItem,
      foodName: displayLabel,
      quantity,
      unit,
      utensilSizeSpecified: extracted.utensilSizeSpecified,
      fillFraction: extracted.fillFraction,
      variantHint: effectiveVariant,
      status: statusInfo.status,
      statusReason: statusInfo.reason,
      needsSize: statusInfo.needsSize,
      needsAmount: statusInfo.needsAmount,
      disambiguationOptions: [],
      portion,
      confidence,
      source: 'offline_parser',
    });
  });

  const totals = computeTotals(items);
  const unresolvedCount = items.filter((i) => i.status !== 'verified').length;

  return {
    rawNote,
    normalizedNote,
    detectedMealSlot,
    variantHint: noteVariant,
    items,
    totals,
    unresolvedCount,
    allVerified: items.length > 0 && unresolvedCount === 0,
    parseSource: 'offline',
    parsedAt: new Date().toISOString(),
  };
}

/**
 * Recomputes a single ParsedMealItem's portion & status after KitchenProfile or portion edits.
 */
export function recalculateItemNutrition(
  item: ParsedMealItem,
  kitchenProfile?: Partial<KitchenProfile>
): ParsedMealItem {
  const kitchen: KitchenProfile = { ...DEFAULT_KITCHEN_VOLUMES, ...kitchenProfile };

  if (!item.catalogItem) {
    return { ...item, portion: null };
  }

  const isDisambiguated = item.status !== 'needs_disambiguation';
  const hasAmount = typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0;
  const portion = hasAmount
    ? convertPortion(item.catalogItem, item.quantity as number, item.unit, item.fillFraction, kitchen)
    : null;

  const statusInfo = buildParsedStatus({
    hasCatalogItem: true,
    isDisambiguated,
    ambiguousAmount: !hasAmount,
    unit: item.unit,
    utensilSizeSpecified: item.utensilSizeSpecified,
    kitchen,
  });

  return {
    ...item,
    portion,
    status: statusInfo.status,
    statusReason: statusInfo.reason,
    needsSize: statusInfo.needsSize,
    needsAmount: statusInfo.needsAmount,
  };
}

/**
 * Resolves a disambiguation prompt by locking in the chosen real catalog option.
 */
export function resolveDisambiguationChoice(
  item: ParsedMealItem,
  option: DisambiguationOption,
  kitchenProfile?: Partial<KitchenProfile>
): ParsedMealItem {
  const kitchen: KitchenProfile = { ...DEFAULT_KITCHEN_VOLUMES, ...kitchenProfile };
  const unit: UtensilType = item.unit || defaultUnitForFood(option.food);
  const nextQty = item.needsAmount
    ? null
    : item.quantity ?? (unit === 'g' ? option.food.defaultServingSize || 100 : 1);

  const base: ParsedMealItem = {
    ...item,
    catalogItem: option.food,
    foodName: option.label || option.food.name,
    unit,
    quantity: nextQty,
    variantHint: option.variantHint || item.variantHint,
    disambiguationOptions: [],
    disambiguationPrompt: undefined,
    status: 'verified',
    confidence: 1,
  };
  return recalculateItemNutrition(base, kitchen);
}

/**
 * Updates a parsed item's confirmed utensil size, quantity, and fill fraction.
 */
export function applyPortionToItem(
  item: ParsedMealItem,
  update: { quantity: number; unit: UtensilType; fillFraction?: FillFraction; confirmSize?: boolean },
  kitchenProfile?: Partial<KitchenProfile>
): ParsedMealItem {
  const updated: ParsedMealItem = {
    ...item,
    quantity: update.quantity,
    unit: update.unit,
    fillFraction: normalizeFillFraction(update.fillFraction ?? item.fillFraction),
    utensilSizeSpecified: update.confirmSize !== undefined ? update.confirmSize : true,
    needsAmount: false,
    needsSize: false,
    status: item.catalogItem ? 'verified' : item.status,
  };
  return recalculateItemNutrition(updated, kitchenProfile);
}

/**
 * Rebuilds note-level totals & verification flags after any item edit.
 */
export function rebuildParsedMealNote(note: ParsedMealNote): ParsedMealNote {
  const totals = computeTotals(note.items);
  const unresolvedCount = note.items.filter((i) => i.status !== 'verified').length;
  return {
    ...note,
    totals,
    unresolvedCount,
    allVerified: note.items.length > 0 && unresolvedCount === 0,
  };
}

function normalizeOnlineUnit(raw?: string | null): UtensilType | null {
  if (!raw) return null;
  const u = raw.toLowerCase().trim();
  const map: Record<string, UtensilType> = {
    katori_small: 'katori_small',
    katori_med: 'katori_med',
    katori: 'katori_med',
    katori_large: 'katori_large',
    bowl: 'bowl',
    plate: 'plate',
    half_plate: 'half_plate',
    piece: 'piece',
    glass: 'glass',
    cup: 'cup',
    tsp: 'tsp',
    tbsp: 'tbsp',
    ladle: 'ladle',
    scoop: 'scoop',
    g: 'g',
    ml: 'ml',
  };
  return map[u] || null;
}

/**
 * Merges optional online AI-parsed items strictly validating every catalogId
 * against the real local catalog (ZERO fabricated macros accepted from AI!).
 */
export function mergeOnlineParse(
  local: ParsedMealNote,
  onlineItems: OnlineParsedMealItemInput[] | null | undefined,
  catalog: FoodCatalogItem[],
  kitchenProfile?: Partial<KitchenProfile>
): ParsedMealNote {
  if (!Array.isArray(onlineItems) || onlineItems.length === 0) {
    return local;
  }

  const kitchen: KitchenProfile = { ...DEFAULT_KITCHEN_VOLUMES, ...kitchenProfile };
  const catalogById = buildCatalogIndex(catalog);
  const nextItems: ParsedMealItem[] = [...local.items];

  for (const online of onlineItems) {
    const rawText = (online.rawText || online.foodName || '').trim();
    if (!rawText) continue;

    // Validate strictly against real catalog ID (supports both flat catalogId and backend-v2 catalogMatch.id)
    const onlineCatalogId = online.catalogId || online.catalogMatch?.id || null;
    const verifiedFood =
      (onlineCatalogId && catalogById.get(onlineCatalogId)) ||
      (online.foodName ? findFuzzyCatalogMatch(online.foodName, catalog).item : null);

    // Check if local already has a verified or matching item for this text
    const existingIdx = nextItems.findIndex(
      (i) => i.rawText.toLowerCase() === rawText.toLowerCase() || (verifiedFood && i.catalogItem?.id === verifiedFood.id)
    );

    if (existingIdx >= 0 && nextItems[existingIdx].status === 'verified') {
      continue;
    }

    if (!verifiedFood) {
      // Never accept fabricated macros — leave local item intact or add honest not_found
      if (existingIdx < 0) {
        nextItems.push({
          id: makeItemId(nextItems.length),
          rawText,
          cleanedText: rawText,
          matchedQuery: (online.foodName || rawText).toLowerCase(),
          catalogItem: null,
          foodName: online.foodName || rawText,
          quantity: typeof online.quantity === 'number' && online.quantity > 0 ? online.quantity : null,
          unit: normalizeOnlineUnit(online.unit) || 'g',
          utensilSizeSpecified: Boolean(online.utensilSize),
          fillFraction: normalizeFillFraction(online.fillFraction),
          variantHint:
            online.variantHint === 'homemade' || online.variantHint === 'restaurant' || online.variantHint === 'packaged'
              ? online.variantHint
              : local.variantHint,
          status: 'not_found',
          statusReason: online.ambiguityReason || 'Not matched in NutriBooth food catalog.',
          needsSize: false,
          needsAmount: typeof online.quantity !== 'number' || online.quantity <= 0,
          disambiguationOptions: [],
          portion: null,
          confidence: 0,
          source: 'online_ai',
        });
      }
      continue;
    }

    const mappedUnit = normalizeOnlineUnit(online.unit) || defaultUnitForFood(verifiedFood);
    const hasQty = typeof online.quantity === 'number' && Number.isFinite(online.quantity) && online.quantity > 0;
    const fill = normalizeFillFraction(online.fillFraction);
    const sizeSpecified = Boolean(online.utensilSize) || mappedUnit === 'katori_small' || mappedUnit === 'katori_large';

    const mergedItem = recalculateItemNutrition(
      {
        id: existingIdx >= 0 ? nextItems[existingIdx].id : makeItemId(nextItems.length),
        rawText,
        cleanedText: rawText,
        matchedQuery: (online.foodName || verifiedFood.name).toLowerCase(),
        catalogItem: verifiedFood,
        foodName: online.foodName || verifiedFood.name,
        quantity: hasQty ? (online.quantity as number) : null,
        unit: mappedUnit,
        utensilSizeSpecified: sizeSpecified,
        fillFraction: fill,
        variantHint:
          online.variantHint === 'homemade' || online.variantHint === 'restaurant' || online.variantHint === 'packaged'
            ? online.variantHint
            : local.variantHint,
        status: 'verified',
        needsSize: false,
        needsAmount: !hasQty,
        disambiguationOptions: [],
        portion: null,
        confidence: 0.85,
        source: 'online_ai',
      },
      kitchen
    );

    if (existingIdx >= 0) {
      nextItems[existingIdx] = mergedItem;
    } else {
      nextItems.push(mergedItem);
    }
  }

  return rebuildParsedMealNote({
    ...local,
    items: nextItems,
    parseSource: 'hybrid_online',
  });
}
