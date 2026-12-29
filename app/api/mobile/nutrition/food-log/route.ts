import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { evaluateMealLoggingReward } from "@/services/rewards.service";
import { safeErrorResponse } from "@/lib/api-security";
import { isValidDateKey } from "@/services/nutrition-goal.service";
import {
  calculateItemNutrition,
  calculateVariantNutrition,
} from "@/services/nutrition.service";
import { MealType } from "@prisma/client";

export const dynamic = "force-dynamic";

const mobileFoodLogSchema = z.object({
  clientLogId: z.string().trim().min(1).max(128).nullish(),
  foodName: z.string().trim().min(1).max(160).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160).optional(),
  mealType: z.string().trim().max(40).optional(),
  category: z.string().trim().max(40).optional(),
  slot: z.string().trim().max(40).optional(),
  quantity: z.coerce.number().finite().positive().max(5000).optional().default(1),
  unit: z.string().trim().min(1).max(40).optional().default("serving"),
  dateKey: z.string().trim().max(20).optional(),
  dateStr: z.string().trim().max(20).optional(),
  date: z.string().trim().max(20).optional(),
  calories: z.coerce.number().finite().min(0).max(20000).optional().default(0),
  protein: z.coerce.number().finite().min(0).max(2000).optional().default(0),
  carbohydrates: z.coerce.number().finite().min(0).max(3000).optional(),
  carbs: z.coerce.number().finite().min(0).max(3000).optional(),
  fat: z.coerce.number().finite().min(0).max(2000).optional().default(0),
  totalSugar: z.coerce.number().finite().min(0).max(2000).nullable().optional(),
  addedSugar: z.coerce.number().finite().min(0).max(2000).nullable().optional(),
  sugar: z.coerce.number().finite().min(0).max(2000).nullable().optional(),
  gramsCalculated: z.coerce.number().finite().min(0).max(20000).nullable().optional(),
  grams: z.coerce.number().finite().min(0).max(20000).nullable().optional(),
  foodItemId: z.string().trim().max(100).nullable().optional(),
  foodVariantId: z.string().trim().max(100).nullable().optional(),
  productId: z.string().trim().max(100).nullable().optional(),
  variantName: z.string().trim().max(120).nullable().optional(),
  variantNameSnapshot: z.string().trim().max(120).nullable().optional(),
  loggedAt: z.union([z.string().trim().max(64), z.number().finite()]).optional(),
});

function normalizeMealType(input?: string): MealType {
  const norm = (input || "").toUpperCase().trim();
  if (norm.includes("BREAKFAST")) return MealType.BREAKFAST;
  if (norm.includes("LUNCH")) return MealType.LUNCH;
  if (norm.includes("SNACK")) return MealType.SNACKS;
  if (norm.includes("DINNER")) return MealType.DINNER;
  return MealType.LUNCH;
}

function getTodayDateKey(timeZone = "Asia/Kolkata"): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

/**
 * POST /api/mobile/nutrition/food-log
 * Creates a new food log entry in Neon PostgreSQL linked to the authenticated user.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = authUser.id;

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const parsed = mobileFoodLogSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid food log payload",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const foodName = (data.foodName || data.title || data.name || "").trim();
    if (!foodName) {
      return NextResponse.json(
        { success: false, error: "Food name or title is required" },
        { status: 400 }
      );
    }

    const rawDateKey = (data.dateKey || data.dateStr || data.date || "").trim();
    if (rawDateKey && !isValidDateKey(rawDateKey)) {
      return NextResponse.json(
        { success: false, error: "Invalid dateKey format. Expected YYYY-MM-DD." },
        { status: 400 }
      );
    }
    const dateKey = rawDateKey || getTodayDateKey();

    let loggedAt = new Date();
    if (data.loggedAt !== undefined) {
      const parsedDate = new Date(data.loggedAt);
      if (isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { success: false, error: "Invalid loggedAt timestamp" },
          { status: 400 }
        );
      }
      loggedAt = parsedDate;
    }

    const mealType = normalizeMealType(data.mealType || data.category || data.slot);
    const quantity = data.quantity;
    const unit = data.unit;

    let calories = data.calories;
    let protein = data.protein;
    let carbohydrates = data.carbohydrates ?? data.carbs ?? 0;
    let fat = data.fat;
    let totalSugar: number | null =
      data.totalSugar !== undefined && data.totalSugar !== null
        ? Math.round(data.totalSugar * 10) / 10
        : data.sugar !== undefined && data.sugar !== null
        ? Math.round(data.sugar * 10) / 10
        : null;
    let addedSugar: number | null =
      data.addedSugar !== undefined && data.addedSugar !== null
        ? Math.round(data.addedSugar * 10) / 10
        : null;
    let gramsCalculated = data.gramsCalculated ?? data.grams ?? null;

    let resolvedFoodItemId: string | null = null;
    let resolvedFoodVariantId: string | null = null;
    let resolvedProductId: string | null = null;
    let variantNameSnapshot = data.variantName || data.variantNameSnapshot || null;

    // Recompute authoritative macros from DB when a valid DB reference is supplied
    if (data.foodVariantId) {
      const variant = await withDbRetry(() =>
        prisma.foodVariant.findUnique({
          where: { id: data.foodVariantId! },
          include: { foodItem: true },
        })
      );
      if (variant) {
        resolvedFoodVariantId = variant.id;
        resolvedFoodItemId = variant.foodItemId;
        variantNameSnapshot = variantNameSnapshot || variant.name;
        const computed = calculateVariantNutrition(
          variant,
          quantity,
          unit,
          variant.foodItem?.servingWeightGrams || 180
        );
        calories = computed.calories;
        protein = computed.protein;
        carbohydrates = computed.carbohydrates;
        fat = computed.fat;
        gramsCalculated = computed.grams;
        if (computed.totalSugar !== null) {
          totalSugar = computed.totalSugar;
        }
        if (computed.addedSugar !== null) {
          addedSugar = computed.addedSugar;
        }
      }
    } else if (data.foodItemId) {
      const item = await withDbRetry(() =>
        prisma.foodItem.findUnique({ where: { id: data.foodItemId! } })
      );
      if (item) {
        resolvedFoodItemId = item.id;
        const computed = calculateItemNutrition(item, quantity, unit);
        calories = computed.calories;
        protein = computed.protein;
        carbohydrates = computed.carbohydrates;
        fat = computed.fat;
        gramsCalculated = computed.grams;
        if (computed.totalSugar !== null) {
          totalSugar = computed.totalSugar;
        }
        if (computed.addedSugar !== null) {
          addedSugar = computed.addedSugar;
        }
      }
    } else if (data.productId) {
      const product = await withDbRetry(() =>
        prisma.product.findUnique({ where: { id: data.productId! } })
      );
      if (product) {
        resolvedProductId = product.id;
        calories = Math.round(product.calories * quantity * 10) / 10;
        protein = Math.round(product.protein * quantity * 10) / 10;
        carbohydrates = Math.round(product.carbs * quantity * 10) / 10;
        fat = Math.round(product.fats * quantity * 10) / 10;
        if (product.totalSugar !== null && product.totalSugar !== undefined) {
          totalSugar = Math.round(product.totalSugar * quantity * 10) / 10;
          addedSugar =
            product.addedSugar !== null && product.addedSugar !== undefined
              ? Math.round(product.addedSugar * quantity * 10) / 10
              : 0;
        }
      }
    }

    if (totalSugar === null && addedSugar !== null) {
      totalSugar = addedSugar;
    }
    const hasSugarData = totalSugar !== null || addedSugar !== null;

    const clientLogId = data.clientLogId || null;
    const logData = {
      clientLogId,
      userId,
      foodNameSnapshot: foodName,
      variantNameSnapshot,
      mealType,
      quantity,
      unit,
      gramsCalculated,
      calories,
      protein,
      carbohydrates,
      fat,
      totalSugar,
      addedSugar,
      hasSugarData,
      dateKey,
      loggedAt,
      foodItemId: resolvedFoodItemId,
      foodVariantId: resolvedFoodVariantId,
      productId: resolvedProductId,
    };
    const { log: newLog, deduplicated } = await withDbRetry(async () => {
      try {
        const log = await prisma.foodLog.create({ data: logData });
        return { log, deduplicated: false };
      } catch (error) {
        // A retry after a lost response must return the original user's entry.
        if (clientLogId && (error as { code?: string }).code === "P2002") {
          const existing = await prisma.foodLog.findUnique({
            where: { userId_clientLogId: { userId, clientLogId } },
          });
          if (existing) return { log: existing, deduplicated: true };
        }
        throw error;
      }
    });

    const rewardResult = deduplicated
      ? null
      : await evaluateMealLoggingReward(userId, dateKey).catch(() => null);

    return NextResponse.json({
      success: true,
      deduplicated,
      fuelPointsEarned: rewardResult?.awarded ? rewardResult.points : 0,
      log: {
        id: newLog.id,
        clientLogId: newLog.clientLogId,
        foodName: newLog.foodNameSnapshot,
        title: newLog.foodNameSnapshot,
        variantName: newLog.variantNameSnapshot,
        mealType: newLog.mealType,
        slot: newLog.mealType,
        quantity: newLog.quantity,
        unit: newLog.unit,
        grams: newLog.gramsCalculated,
        calories: newLog.calories,
        protein: newLog.protein,
        carbs: newLog.carbohydrates,
        fat: newLog.fat,
        totalSugar: newLog.totalSugar,
        addedSugar: newLog.addedSugar,
        hasSugarData: newLog.hasSugarData,
        loggedAt: newLog.loggedAt.toISOString(),
        dateKey: newLog.dateKey,
      },
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to create food log entry", 500);
  }
}
