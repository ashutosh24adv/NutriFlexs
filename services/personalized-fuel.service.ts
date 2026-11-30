import { prisma, withDbRetry, withTimedQuery } from "@/lib/prisma";
import { getProducts } from "@/services/product.service";
import { getLocalDateKey } from "@/services/nutrition.service";

export type FitnessGoalNormalized =
  | "WEIGHT_LOSS"
  | "WEIGHT_GAIN"
  | "WEIGHT_MAINTENANCE"
  | "IMPROVE_FITNESS";

export type DietaryPreferenceNormalized =
  | "VEGETARIAN"
  | "VEGAN"
  | "EGGETARIAN"
  | "NON_VEGETARIAN";

export type MealPeriod =
  | "BREAKFAST"
  | "POST_WORKOUT"
  | "LUNCH"
  | "EVENING_SNACK"
  | "DINNER";

export interface RecommendedFuelItem {
  product: any;
  score: number;
  isPersonalized: boolean;
  reasons: string[];
  primaryReason: string;
  scoreBreakdown: {
    fitnessGoal: number;
    proteinMacro: number;
    calorieFit: number;
    dietaryFit: number;
    mealTiming: number;
  };
}

export interface PersonalizedFuelContext {
  mode: "PERSONALIZED" | "INCOMPLETE_PROFILE" | "GUEST";
  isPersonalized: boolean;
  needsProfileCompletion: boolean;
  missingFactors: string[];
  mealPeriod: MealPeriod;
  mealPeriodLabel: string;
  vegMode: boolean;
  fitnessGoal: FitnessGoalNormalized | null;
  dietPreference: DietaryPreferenceNormalized | null;
  calories: {
    target: number | null;
    consumed: number;
    remaining: number | null;
  };
  protein: {
    target: number | null;
    consumed: number;
    remaining: number | null;
  };
}

export interface PersonalizedFuelResponse {
  context: PersonalizedFuelContext;
  topRecommendation: RecommendedFuelItem | null;
  recommendations: RecommendedFuelItem[];
}

const MEAT_SEAFOOD_KEYWORDS = [
  "chicken",
  "fish",
  "mutton",
  "lamb",
  "prawn",
  "shrimp",
  "meat",
  "tuna",
  "salmon",
  "turkey",
  "beef",
  "pork",
  "bacon",
  "ham",
  "anchovy",
];

const EGG_KEYWORDS = ["egg", "omelette", "omelet", "bhurji", "boiled egg"];

const DAIRY_ANIMAL_KEYWORDS = [
  "milk",
  "cheese",
  "paneer",
  "curd",
  "yogurt",
  "yoghurt",
  "whey",
  "butter",
  "ghee",
  "cream",
  "honey",
  "casein",
  ...EGG_KEYWORDS,
  ...MEAT_SEAFOOD_KEYWORDS,
];

export function normalizeFitnessGoal(raw?: string | null): FitnessGoalNormalized | null {
  if (!raw) return null;
  const val = raw.toUpperCase().trim().replace(/[-\s]+/g, "_");
  if (val === "WEIGHT_LOSS" || val === "LOSE_WEIGHT" || val === "FAT_LOSS") {
    return "WEIGHT_LOSS";
  }
  if (val === "WEIGHT_GAIN" || val === "BUILD_MUSCLE" || val === "MUSCLE_GAIN") {
    return "WEIGHT_GAIN";
  }
  if (val === "IMPROVE_FITNESS" || val === "ATHLETIC_PERFORMANCE" || val === "FITNESS") {
    return "IMPROVE_FITNESS";
  }
  if (val === "WEIGHT_MAINTENANCE" || val === "MAINTAIN" || val === "HEALTHIER_HABITS") {
    return "WEIGHT_MAINTENANCE";
  }
  return null;
}

export function normalizeDietPreference(
  raw?: string | null,
  isVegetarianFlag?: boolean
): DietaryPreferenceNormalized | null {
  if (raw) {
    const val = raw.toUpperCase().trim().replace(/[-\s]+/g, "_");
    if (val === "VEGAN" || val === "PLANT_BASED") return "VEGAN";
    if (val === "VEGETARIAN" || val === "VEG") return "VEGETARIAN";
    if (val === "EGGETARIAN" || val === "EGG") return "EGGETARIAN";
    if (val === "NON_VEGETARIAN" || val === "NON_VEG" || val === "ANY" || val === "OMNIVORE") {
      return "NON_VEGETARIAN";
    }
  }
  if (isVegetarianFlag === true) return "VEGETARIAN";
  return null;
}

export function resolveMealPeriodFromTime(timeZone = "Asia/Kolkata", now = new Date()): MealPeriod {
  try {
    const hourStr = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      hour12: false,
    }).format(now);
    const hour = parseInt(hourStr, 10);
    if (hour >= 5 && hour < 11) return "BREAKFAST";
    if (hour >= 11 && hour < 16) return "LUNCH";
    if (hour >= 16 && hour < 19) return "EVENING_SNACK";
    if (hour >= 19 && hour < 23) return "DINNER";
    return "EVENING_SNACK";
  } catch {
    return "LUNCH";
  }
}

export function getMealPeriodLabel(period: MealPeriod): string {
  switch (period) {
    case "BREAKFAST":
      return "Breakfast";
    case "POST_WORKOUT":
      return "Post-workout";
    case "LUNCH":
      return "Lunch";
    case "EVENING_SNACK":
      return "Evening snack";
    case "DINNER":
      return "Dinner";
  }
}

function getGoalLabel(goal: FitnessGoalNormalized): string {
  switch (goal) {
    case "WEIGHT_LOSS":
      return "weight-loss";
    case "WEIGHT_GAIN":
      return "weight-gain";
    case "WEIGHT_MAINTENANCE":
      return "weight-maintenance";
    case "IMPROVE_FITNESS":
      return "fitness";
  }
}

function getIngredientCorpus(product: any): string {
  const ingNames = Array.isArray(product.ingredients)
    ? product.ingredients
        .map((pi: any) => pi?.ingredient?.name || pi?.name || "")
        .filter(Boolean)
    : [];
  return `${product.name || ""} ${product.description || ""} ${ingNames.join(" ")}`.toLowerCase();
}

function containsKeyword(corpus: string, keywords: string[]): boolean {
  return keywords.some((kw) => new RegExp(`\\b${kw}s?\\b`, "i").test(corpus));
}

/**
 * Mandatory hard eligibility filter for nutrition completeness, Veg mode, and dietary restrictions.
 * Never allows a high score to override a hard restriction.
 */
export function isProductEligibleForUser(
  product: any,
  options: {
    vegMode: boolean;
    dietPreference: DietaryPreferenceNormalized | null;
    requireFullNutrition?: boolean;
  }
): boolean {
  if (!product || product.isAvailable === false) return false;

  // Nutrition completeness check: do not treat missing values as zero
  if (options.requireFullNutrition !== false) {
    const hasValidMacros =
      typeof product.calories === "number" &&
      Number.isFinite(product.calories) &&
      product.calories > 0 &&
      typeof product.protein === "number" &&
      Number.isFinite(product.protein) &&
      product.protein >= 0 &&
      typeof product.carbs === "number" &&
      Number.isFinite(product.carbs) &&
      typeof product.fats === "number" &&
      Number.isFinite(product.fats);
    if (!hasValidMacros) return false;
  }

  const corpus = getIngredientCorpus(product);
  const hasIngredientsList = Array.isArray(product.ingredients) && product.ingredients.length > 0;

  // Veg Mode ON: strictly verified vegetarian products only
  if (options.vegMode) {
    if (product.isVeg !== true) return false;
    if (containsKeyword(corpus, [...MEAT_SEAFOOD_KEYWORDS, ...EGG_KEYWORDS])) {
      return false;
    }
  }

  // Saved Dietary Preference hard filter
  const pref = options.dietPreference;
  if (pref === "VEGAN") {
    // Must be marked veg AND have verified ingredients (if classification/ingredients missing, do not assume vegan)
    if (product.isVeg !== true || !hasIngredientsList) return false;
    if (containsKeyword(corpus, DAIRY_ANIMAL_KEYWORDS)) return false;
  } else if (pref === "VEGETARIAN") {
    if (product.isVeg !== true) return false;
    if (containsKeyword(corpus, [...MEAT_SEAFOOD_KEYWORDS, ...EGG_KEYWORDS])) {
      return false;
    }
  } else if (pref === "EGGETARIAN") {
    // Allow veg items or egg items, never meat/poultry/seafood
    if (containsKeyword(corpus, MEAT_SEAFOOD_KEYWORDS)) return false;
    if (product.isVeg !== true && !containsKeyword(corpus, EGG_KEYWORDS)) {
      return false;
    }
  }

  return true;
}

function scoreFitnessGoal(product: any, goal: FitnessGoalNormalized | null): number {
  if (!goal) return 50; // Neutral when goal is not configured

  const productGoals: string[] = Array.isArray(product.dietGoals)
    ? product.dietGoals.map((dg: any) => String(dg.goal || dg).toUpperCase())
    : [];

  const calories = Math.max(1, Number(product.calories));
  const protein = Number(product.protein);
  const proteinDensity = (protein * 4) / calories; // Fraction of calories from protein

  let score = 40;
  if (goal === "WEIGHT_LOSS") {
    if (productGoals.includes("WEIGHT_LOSS")) score += 35;
    if (proteinDensity >= 0.25) score += 20;
    else if (proteinDensity >= 0.16) score += 10;
    if (calories >= 120 && calories <= 420) score += 5;
  } else if (goal === "WEIGHT_GAIN") {
    if (productGoals.includes("WEIGHT_GAIN")) score += 35;
    if (calories >= 380 && protein >= 22) score += 25;
    else if (calories >= 260 && protein >= 15) score += 15;
  } else if (goal === "WEIGHT_MAINTENANCE") {
    if (productGoals.includes("WEIGHT_MAINTENANCE")) score += 35;
    if (calories >= 200 && calories <= 550 && protein >= 12) score += 20;
    else if (protein >= 8) score += 10;
  } else if (goal === "IMPROVE_FITNESS") {
    if (productGoals.includes("WEIGHT_MAINTENANCE") || productGoals.includes("WEIGHT_GAIN")) {
      score += 30;
    }
    if (protein >= 20) score += 25;
    else if (protein >= 12) score += 15;
  }

  return Math.min(100, Math.max(0, score));
}

function scoreProteinMacro(product: any, remainingProtein: number | null): number {
  const protein = Number(product.protein);
  const calories = Math.max(1, Number(product.calories));
  const proteinPer100Kcal = (protein / calories) * 100;

  if (remainingProtein === null) {
    return Math.min(100, Math.round(protein * 2.5 + proteinPer100Kcal * 2));
  }

  if (remainingProtein <= 0) {
    // Target already met: favor moderate, clean protein without excessive surplus
    return protein <= 25 ? 75 : 55;
  }

  // Ideal single meal covers 25%–70% of remaining protein need (capped cleanly)
  const ratio = protein / Math.max(10, remainingProtein);
  let coverageScore = 0;
  if (ratio >= 0.25 && ratio <= 0.85) {
    coverageScore = 85;
  } else if (ratio > 0.85 && ratio <= 1.25) {
    coverageScore = 75;
  } else if (ratio >= 0.12) {
    coverageScore = 55;
  } else {
    coverageScore = 30;
  }

  const densityBonus = Math.min(15, Math.round(proteinPer100Kcal * 1.5));
  return Math.min(100, coverageScore + densityBonus);
}

function scoreCalorieCompatibility(product: any, remainingCalories: number | null): number {
  if (remainingCalories === null) return 50;

  const cals = Number(product.calories);
  if (remainingCalories <= 0) {
    // Budget exhausted: only lighter options fit reasonably
    return cals <= 220 ? 70 : cals <= 350 ? 40 : 15;
  }

  // Reasonable meal window: 15% to 65% of remaining daily calories (never reward ultra-low calories alone)
  const ratio = cals / remainingCalories;
  if (ratio >= 0.15 && ratio <= 0.65) return 100;
  if (ratio > 0.65 && ratio <= 1.0) return 80;
  if (ratio > 1.0 && ratio <= 1.15) return 45;
  if (ratio < 0.15) return 55; // Too small to be a full meal, though light
  return 15; // Exceeds remaining budget significantly
}

function scoreDietaryCompatibility(
  product: any,
  vegMode: boolean,
  dietPreference: DietaryPreferenceNormalized | null
): number {
  const hasIngredients = Array.isArray(product.ingredients) && product.ingredients.length > 0;
  if (vegMode || dietPreference) {
    return hasIngredients ? 100 : 80;
  }
  return hasIngredients ? 75 : 60;
}

function scoreMealTiming(product: any, mealPeriod: MealPeriod): number {
  const slug = String(product.category?.slug || "").toLowerCase();
  const name = String(product.name || "").toLowerCase();
  const cals = Number(product.calories);
  const protein = Number(product.protein);

  switch (mealPeriod) {
    case "BREAKFAST":
      if (slug === "juices" || name.includes("egg") || name.includes("oat") || name.includes("shake") || cals <= 380) {
        return 95;
      }
      return 60;
    case "POST_WORKOUT":
      if (protein >= 22 || slug === "combos" || slug === "protein") return 100;
      if (protein >= 14) return 75;
      return 45;
    case "LUNCH":
      if (slug === "bowls" || slug === "combos" || slug === "salads" || (cals >= 250 && protein >= 15)) {
        return 95;
      }
      return 65;
    case "EVENING_SNACK":
      if (slug === "juices" || slug === "protein" || cals <= 320) return 95;
      return 55;
    case "DINNER":
      if (slug === "bowls" || slug === "salads" || (cals >= 220 && cals <= 550 && protein >= 15)) {
        return 95;
      }
      return 60;
  }
}

function buildExplanations(params: {
  product: any;
  breakdown: RecommendedFuelItem["scoreBreakdown"];
  fitnessGoal: FitnessGoalNormalized | null;
  dietPreference: DietaryPreferenceNormalized | null;
  vegMode: boolean;
  mealPeriod: MealPeriod;
  remainingCalories: number | null;
  remainingProtein: number | null;
}): string[] {
  const {
    product,
    breakdown,
    fitnessGoal,
    dietPreference,
    vegMode,
    mealPeriod,
    remainingCalories,
    remainingProtein,
  } = params;

  const reasons: Array<{ weight: number; text: string }> = [];

  if (remainingProtein !== null && remainingProtein > 0 && product.protein >= 10 && breakdown.proteinMacro >= 65) {
    reasons.push({
      weight: breakdown.proteinMacro * 0.25,
      text: `Helps you reach your remaining ${Math.round(remainingProtein)}g protein target.`,
    });
  } else if (product.protein >= 20 && breakdown.proteinMacro >= 60) {
    reasons.push({
      weight: breakdown.proteinMacro * 0.25,
      text: `Provides ${Math.round(product.protein)}g protein to support your daily intake.`,
    });
  }

  if (remainingCalories !== null && remainingCalories > 0 && product.calories <= remainingCalories && breakdown.calorieFit >= 70) {
    reasons.push({
      weight: breakdown.calorieFit * 0.2,
      text: `Fits your remaining ${Math.round(remainingCalories)} kcal budget.`,
    });
  }

  if (fitnessGoal && breakdown.fitnessGoal >= 70) {
    reasons.push({
      weight: breakdown.fitnessGoal * 0.3,
      text: `Matches your ${getGoalLabel(fitnessGoal)} goal.`,
    });
  }

  if (vegMode && product.isVeg) {
    reasons.push({
      weight: breakdown.dietaryFit * 0.15,
      text: "Matches your Vegetarian Mode filter.",
    });
  } else if (dietPreference && dietPreference !== "NON_VEGETARIAN") {
    const label =
      dietPreference === "VEGAN"
        ? "vegan"
        : dietPreference === "EGGETARIAN"
          ? "eggetarian"
          : "vegetarian";
    reasons.push({
      weight: breakdown.dietaryFit * 0.15,
      text: `Matches your ${label} preference.`,
    });
  }

  if (breakdown.mealTiming >= 80) {
    reasons.push({
      weight: breakdown.mealTiming * 0.1,
      text: `Suitable for your ${getMealPeriodLabel(mealPeriod).toLowerCase()} period.`,
    });
  }

  reasons.sort((a, b) => b.weight - a.weight);
  const uniqueTexts = Array.from(new Set(reasons.map((r) => r.text)));

  if (uniqueTexts.length === 0) {
    uniqueTexts.push(
      `Balanced ${product.calories} kcal and ${Math.round(product.protein)}g protein option.`
    );
  }

  return uniqueTexts.slice(0, 3);
}

/**
 * Generates real, server-authoritative personalized fuel recommendations
 * using all 6 factors: Fitness Goal, Calorie Target, Protein Target,
 * Dietary Preference, Veg Mode, and Meal Timing.
 */
export async function getPersonalizedFuelRecommendations(params: {
  userId?: string | null;
  vegMode?: boolean;
  mealPeriod?: MealPeriod | null;
  timeZone?: string;
  limit?: number;
}): Promise<PersonalizedFuelResponse> {
  const { userId, vegMode, mealPeriod: requestedMealPeriod, timeZone = "Asia/Kolkata", limit = 12 } = params;
  const mealPeriod = requestedMealPeriod || resolveMealPeriodFromTime(timeZone);
  const mealPeriodLabel = getMealPeriodLabel(mealPeriod);
  const todayKey = getLocalDateKey(timeZone);

  return withTimedQuery("personalizedFuel.getRecommendations", async () => {
    const [allProducts, userProfile, todayAgg] = await Promise.all([
      getProducts({ availableOnly: true }),
      userId
        ? withDbRetry(() =>
            prisma.user.findUnique({
              where: { id: userId },
              select: {
                id: true,
                primaryGoal: true,
                primaryNutritionGoal: true,
                dietPreference: true,
                isVegetarian: true,
                proteinGoalGrams: true,
                customDailyProteinGoal: true,
                hasCompletedNutritionOnboarding: true,
                nutritionGoal: {
                  select: {
                    dailyCalorieGoal: true,
                    calorieTarget: true,
                    proteinGoal: true,
                    proteinTarget: true,
                    primaryGoal: true,
                    dietPreference: true,
                    onboardingCompleted: true,
                  },
                },
              },
            })
          )
        : Promise.resolve(null),
      userId
        ? withDbRetry(() =>
            prisma.foodLog.aggregate({
              where: { userId, dateKey: todayKey },
              _sum: {
                calories: true,
                protein: true,
              },
            })
          )
        : Promise.resolve(null),
    ]);

    const normalizedProducts = allProducts.map((p: any) => ({
      ...p,
      dietGoals: Array.isArray(p.dietGoals)
        ? p.dietGoals.map((dg: any) => dg.goal || dg)
        : [],
    }));

    // Guest path: popular/featured items respecting Veg mode, never labelled as personalized
    if (!userId || !userProfile) {
      const effectiveVegMode = vegMode === true;
      const guestEligible = normalizedProducts.filter((p: any) =>
        isProductEligibleForUser(p, {
          vegMode: effectiveVegMode,
          dietPreference: null,
          requireFullNutrition: true,
        })
      );

      const popularSorted = [...guestEligible].sort((a, b) => {
        const aPop = (a.isFeatured ? 2 : 0) + (a.isPopular ? 1 : 0);
        const bPop = (b.isFeatured ? 2 : 0) + (b.isPopular ? 1 : 0);
        if (bPop !== aPop) return bPop - aPop;
        return Number(b.protein) - Number(a.protein);
      });

      const guestItems: RecommendedFuelItem[] = popularSorted.slice(0, limit).map((product) => ({
        product,
        score: 0,
        isPersonalized: false,
        reasons: [
          product.isFeatured
            ? "Featured NutriFlexs menu pick."
            : "Popular NutriFlexs menu item.",
        ],
        primaryReason: product.isFeatured
          ? "Featured NutriFlexs menu pick."
          : "Popular NutriFlexs menu item.",
        scoreBreakdown: {
          fitnessGoal: 0,
          proteinMacro: 0,
          calorieFit: 0,
          dietaryFit: 0,
          mealTiming: 0,
        },
      }));

      return {
        context: {
          mode: "GUEST",
          isPersonalized: false,
          needsProfileCompletion: false,
          missingFactors: ["Sign in to unlock personalized fuel recommendations"],
          mealPeriod,
          mealPeriodLabel,
          vegMode: effectiveVegMode,
          fitnessGoal: null,
          dietPreference: null,
          calories: { target: null, consumed: 0, remaining: null },
          protein: { target: null, consumed: 0, remaining: null },
        },
        topRecommendation: guestItems[0] || null,
        recommendations: guestItems,
      };
    }

    // Authenticated user context
    const fitnessGoal = normalizeFitnessGoal(
      userProfile.nutritionGoal?.primaryGoal ||
        userProfile.primaryGoal ||
        userProfile.primaryNutritionGoal
    );
    const calorieTarget =
      userProfile.nutritionGoal?.dailyCalorieGoal ??
      userProfile.nutritionGoal?.calorieTarget ??
      null;
    const proteinTarget =
      userProfile.customDailyProteinGoal ??
      userProfile.nutritionGoal?.proteinGoal ??
      userProfile.nutritionGoal?.proteinTarget ??
      (userProfile.proteinGoalGrams > 0 ? userProfile.proteinGoalGrams : null);
    const dietPreference = normalizeDietPreference(
      userProfile.nutritionGoal?.dietPreference || userProfile.dietPreference,
      userProfile.isVegetarian
    );

    const effectiveVegMode = vegMode !== undefined ? vegMode : Boolean(userProfile.isVegetarian);

    const consumedCalories = Math.round(todayAgg?._sum?.calories || 0);
    const consumedProtein = Math.round((todayAgg?._sum?.protein || 0) * 10) / 10;
    const remainingCalories =
      calorieTarget !== null ? Math.max(0, calorieTarget - consumedCalories) : null;
    const remainingProtein =
      proteinTarget !== null ? Math.max(0, Math.round((proteinTarget - consumedProtein) * 10) / 10) : null;

    const missingFactors: string[] = [];
    if (!fitnessGoal) missingFactors.push("Fitness goal");
    if (calorieTarget === null) missingFactors.push("Daily calorie target");
    if (proteinTarget === null) missingFactors.push("Daily protein target");
    if (!dietPreference) missingFactors.push("Dietary preference");

    const hasCompletedOnboarding = Boolean(
      userProfile.hasCompletedNutritionOnboarding || userProfile.nutritionGoal?.onboardingCompleted
    );
    const hasAnyGoalData = Boolean(fitnessGoal || calorieTarget !== null || proteinTarget !== null);
    const needsProfileCompletion = !hasCompletedOnboarding && !hasAnyGoalData;
    const isPersonalized = hasAnyGoalData;

    const eligibleProducts = normalizedProducts.filter((p: any) =>
      isProductEligibleForUser(p, {
        vegMode: effectiveVegMode,
        dietPreference,
        requireFullNutrition: true,
      })
    );

    const scored: RecommendedFuelItem[] = eligibleProducts.map((product: any) => {
      const fitnessGoalScore = scoreFitnessGoal(product, fitnessGoal);
      const proteinMacroScore = scoreProteinMacro(product, remainingProtein);
      const calorieFitScore = scoreCalorieCompatibility(product, remainingCalories);
      const dietaryFitScore = scoreDietaryCompatibility(product, effectiveVegMode, dietPreference);
      const mealTimingScore = scoreMealTiming(product, mealPeriod);

      // Weighted score using exact 30 / 25 / 20 / 15 / 10 weights
      const totalScore = Math.round(
        (fitnessGoalScore * 0.3 +
          proteinMacroScore * 0.25 +
          calorieFitScore * 0.2 +
          dietaryFitScore * 0.15 +
          mealTimingScore * 0.1) *
          10
      ) / 10;

      const breakdown = {
        fitnessGoal: fitnessGoalScore,
        proteinMacro: proteinMacroScore,
        calorieFit: calorieFitScore,
        dietaryFit: dietaryFitScore,
        mealTiming: mealTimingScore,
      };

      const reasons = isPersonalized
        ? buildExplanations({
            product,
            breakdown,
            fitnessGoal,
            dietPreference,
            vegMode: effectiveVegMode,
            mealPeriod,
            remainingCalories,
            remainingProtein,
          })
        : [
            product.isFeatured
              ? "Featured menu item (complete your nutrition profile for personalized picks)."
              : "Popular menu item (complete your nutrition profile for personalized picks).",
          ];

      return {
        product,
        score: totalScore,
        isPersonalized,
        reasons,
        primaryReason: reasons[0],
        scoreBreakdown: breakdown,
      };
    });

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return Number(b.product.protein) - Number(a.product.protein);
    });

    const limited = scored.slice(0, limit);

    return {
      context: {
        mode: needsProfileCompletion ? "INCOMPLETE_PROFILE" : "PERSONALIZED",
        isPersonalized,
        needsProfileCompletion,
        missingFactors,
        mealPeriod,
        mealPeriodLabel,
        vegMode: effectiveVegMode,
        fitnessGoal,
        dietPreference,
        calories: {
          target: calorieTarget,
          consumed: consumedCalories,
          remaining: remainingCalories,
        },
        protein: {
          target: proteinTarget,
          consumed: consumedProtein,
          remaining: remainingProtein,
        },
      },
      topRecommendation: limited[0] || null,
      recommendations: limited,
    };
  });
}
