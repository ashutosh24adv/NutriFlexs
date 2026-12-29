import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { MealType } from "@prisma/client";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { isValidDateKey } from "@/services/nutrition-goal.service";
import {
  calculateItemNutrition,
  calculateVariantNutrition,
} from "@/services/nutrition.service";
import { INDIAN_FOOD_CATALOG } from "@/lib/nutrition/indianFoodCatalog";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VALID_MEAL_TYPES = new Set<string>([
  "BREAKFAST",
  "LUNCH",
  "SNACKS",
  "DINNER",
]);

function normalizeMealTypeStrict(input: string): MealType | null {
  const norm = input.trim().toUpperCase();
  if (norm === "SNACK") return MealType.SNACKS;
  if (VALID_MEAL_TYPES.has(norm)) return norm as MealType;
  return null;
}

function isSchemaPendingError(error: unknown): boolean {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return code === "P2021" || code === "P2022";
}

const updateFoodLogSchema = z.object({
  quantity: z.coerce.number().finite().positive().max(5000).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  mealType: z.string().trim().min(1).max(32).optional(),
  foodNameSnapshot: z.string().trim().min(1).max(160).optional(),
  servingUnitSnapshot: z.string().trim().max(60).nullable().optional(),
  gramsCalculated: z.coerce.number().finite().min(0).max(5000).nullable().optional(),
  calories: z.coerce.number().finite().min(0).max(10000).optional(),
  protein: z.coerce.number().finite().min(0).max(1000).optional(),
  carbohydrates: z.coerce.number().finite().min(0).max(2000).optional(),
  fat: z.coerce.number().finite().min(0).max(1000).optional(),
  totalSugar: z.coerce.number().finite().min(0).max(1000).nullable().optional(),
  addedSugar: z.coerce.number().finite().min(0).max(1000).nullable().optional(),
  hasSugarData: z.boolean().optional(),
  loggedAt: z.union([z.string().trim().max(64), z.number().finite()]).optional(),
  dateKey: z.string().trim().max(20).optional(),
  recomputeFromRef: z.boolean().optional().default(false),
  catalogId: z.string().trim().max(120).nullable().optional(),
});

function formatEntry(log: {
  id: string;
  clientLogId: string | null;
  foodItemId: string | null;
  foodVariantId: string | null;
  productId: string | null;
  foodNameSnapshot: string;
  variantNameSnapshot: string | null;
  mealType: MealType;
  quantity: number;
  unit: string;
  servingUnitSnapshot: string | null;
  gramsCalculated: number | null;
  calories: number;
  protein: number;
  carbohydrates: number;
  fat: number;
  totalSugar: number | null;
  addedSugar: number | null;
  hasSugarData: boolean;
  loggedAt: Date;
  dateKey: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: log.id,
    clientLogId: log.clientLogId,
    foodItemId: log.foodItemId,
    foodVariantId: log.foodVariantId,
    productId: log.productId,
    foodNameSnapshot: log.foodNameSnapshot,
    foodName: log.foodNameSnapshot,
    title: log.foodNameSnapshot,
    variantNameSnapshot: log.variantNameSnapshot,
    variantName: log.variantNameSnapshot,
    mealType: log.mealType,
    slot: log.mealType,
    quantity: log.quantity,
    unit: log.unit,
    servingUnitSnapshot: log.servingUnitSnapshot,
    gramsCalculated: log.gramsCalculated,
    grams: log.gramsCalculated,
    calories: log.calories,
    protein: log.protein,
    carbohydrates: log.carbohydrates,
    carbs: log.carbohydrates,
    fat: log.fat,
    totalSugar: log.totalSugar,
    addedSugar: log.addedSugar,
    hasSugarData: log.hasSugarData,
    loggedAt: log.loggedAt.toISOString(),
    dateKey: log.dateKey,
    createdAt: log.createdAt.toISOString(),
    updatedAt: log.updatedAt.toISOString(),
  };
}

async function handleUpdate(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const logId = (params?.id || "").trim();
    if (!logId) {
      return NextResponse.json(
        { success: false, error: "Food log ID is required" },
        { status: 400 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const parsed = updateFoodLogSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid update payload",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    let normalizedMealType: MealType | undefined;
    if (data.mealType !== undefined) {
      const m = normalizeMealTypeStrict(data.mealType);
      if (!m) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid mealType. Expected BREAKFAST, LUNCH, SNACKS, or DINNER.",
          },
          { status: 400 }
        );
      }
      normalizedMealType = m;
    }

    if (data.dateKey !== undefined && !isValidDateKey(data.dateKey)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid dateKey format. Expected YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }

    let parsedLoggedAt: Date | undefined;
    if (data.loggedAt !== undefined) {
      const d = new Date(data.loggedAt);
      if (isNaN(d.getTime())) {
        return NextResponse.json(
          { success: false, error: "Invalid loggedAt timestamp" },
          { status: 400 }
        );
      }
      parsedLoggedAt = d;
    }

    const existing = await withDbRetry(() =>
      prisma.foodLog.findFirst({
        where: { id: logId, userId: authUser.id },
      })
    );

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Food log entry not found" },
        { status: 404 }
      );
    }

    const nextQuantity = data.quantity ?? existing.quantity;
    const nextUnit = data.unit ?? existing.unit;

    let nextCalories = data.calories ?? existing.calories;
    let nextProtein = data.protein ?? existing.protein;
    let nextCarbs = data.carbohydrates ?? existing.carbohydrates;
    let nextFat = data.fat ?? existing.fat;
    let nextGrams: number | null =
      data.gramsCalculated !== undefined
        ? data.gramsCalculated
        : existing.gramsCalculated;
    let nextTotalSugar: number | null =
      data.totalSugar !== undefined ? data.totalSugar : existing.totalSugar;
    let nextAddedSugar: number | null =
      data.addedSugar !== undefined ? data.addedSugar : existing.addedSugar;
    let nextHasSugarData: boolean =
      data.hasSugarData !== undefined ? data.hasSugarData : existing.hasSugarData;

    if (data.recomputeFromRef) {
      let recomputed = false;

      if (existing.foodVariantId) {
        const variant = await withDbRetry(() =>
          prisma.foodVariant.findUnique({
            where: { id: existing.foodVariantId! },
            include: { foodItem: true },
          })
        );
        if (variant) {
          const calc = calculateVariantNutrition(
            variant,
            nextQuantity,
            nextUnit,
            variant.foodItem?.servingWeightGrams || 180
          );
          nextCalories = calc.calories;
          nextProtein = calc.protein;
          nextCarbs = calc.carbohydrates;
          nextFat = calc.fat;
          nextGrams = calc.grams;
          if (calc.totalSugar !== null) nextTotalSugar = calc.totalSugar;
          if (calc.addedSugar !== null) nextAddedSugar = calc.addedSugar;
          nextHasSugarData =
            calc.hasSugarData || nextTotalSugar !== null || nextAddedSugar !== null;
          recomputed = true;
        }
      }

      if (!recomputed && existing.foodItemId) {
        const item = await withDbRetry(() =>
          prisma.foodItem.findUnique({ where: { id: existing.foodItemId! } })
        );
        if (item) {
          const calc = calculateItemNutrition(item, nextQuantity, nextUnit);
          nextCalories = calc.calories;
          nextProtein = calc.protein;
          nextCarbs = calc.carbohydrates;
          nextFat = calc.fat;
          nextGrams = calc.grams;
          if (calc.totalSugar !== null) nextTotalSugar = calc.totalSugar;
          if (calc.addedSugar !== null) nextAddedSugar = calc.addedSugar;
          nextHasSugarData =
            calc.hasSugarData || nextTotalSugar !== null || nextAddedSugar !== null;
          recomputed = true;
        }
      }

      if (!recomputed && existing.productId) {
        const product = await withDbRetry(() =>
          prisma.product.findUnique({ where: { id: existing.productId! } })
        );
        if (product) {
          nextCalories = Math.round(product.calories * nextQuantity * 10) / 10;
          nextProtein = Math.round(product.protein * nextQuantity * 10) / 10;
          nextCarbs = Math.round(product.carbs * nextQuantity * 10) / 10;
          nextFat = Math.round(product.fats * nextQuantity * 10) / 10;
          if (product.totalSugar !== null && product.totalSugar !== undefined) {
            nextTotalSugar = Math.round(product.totalSugar * nextQuantity * 10) / 10;
            nextAddedSugar =
              product.addedSugar !== null && product.addedSugar !== undefined
                ? Math.round(product.addedSugar * nextQuantity * 10) / 10
                : 0;
            nextHasSugarData = true;
          }
          recomputed = true;
        }
      }

      if (!recomputed && data.catalogId) {
        const catItem = INDIAN_FOOD_CATALOG.find((c) => c.id === data.catalogId);
        if (catItem) {
          const servingUnits = catItem.portionUnits.map((u) => ({
            unit: u.unit,
            label: u.name,
            grams: u.grams,
          }));
          const defaultUnitGrams =
            catItem.portionUnits.find((u) => u.unit === catItem.defaultServingUnit)
              ?.grams ?? 100;
          const calc = calculateItemNutrition(
            {
              caloriesPer100g: catItem.caloriesPer100g,
              protein: catItem.protein,
              carbohydrates: catItem.carbohydrates,
              fat: catItem.fat,
              fiber: catItem.fiber ?? null,
              sugar: catItem.sugar ?? null,
              defaultServingSize: catItem.defaultServingSize,
              defaultServingUnit: catItem.defaultServingUnit,
              servingWeightGrams: defaultUnitGrams,
              servingUnits,
            },
            nextQuantity,
            nextUnit
          );
          nextCalories = calc.calories;
          nextProtein = calc.protein;
          nextCarbs = calc.carbohydrates;
          nextFat = calc.fat;
          nextGrams = calc.grams;
          if (calc.totalSugar !== null) nextTotalSugar = calc.totalSugar;
          nextHasSugarData =
            calc.hasSugarData || nextTotalSugar !== null || nextAddedSugar !== null;
        }
      }
    }

    if (
      !Number.isFinite(nextCalories) ||
      nextCalories < 0 ||
      nextCalories > 10000
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "calories must be a finite number between 0 and 10000",
        },
        { status: 400 }
      );
    }

    if (
      nextGrams !== null &&
      (!Number.isFinite(nextGrams) || nextGrams < 0 || nextGrams > 5000)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "gramsCalculated must be a finite number between 0 and 5000",
        },
        { status: 400 }
      );
    }

    if (
      !Number.isFinite(nextProtein) ||
      nextProtein < 0 ||
      !Number.isFinite(nextCarbs) ||
      nextCarbs < 0 ||
      !Number.isFinite(nextFat) ||
      nextFat < 0
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Macro values must be finite non-negative numbers",
        },
        { status: 400 }
      );
    }

    if (data.hasSugarData === undefined && (data.totalSugar !== undefined || data.addedSugar !== undefined)) {
      nextHasSugarData = nextTotalSugar !== null || nextAddedSugar !== null;
    }

    const updated = await withDbRetry(() =>
      prisma.foodLog.update({
        where: { id: existing.id },
        data: {
          quantity: nextQuantity,
          unit: nextUnit,
          ...(normalizedMealType !== undefined
            ? { mealType: normalizedMealType }
            : {}),
          ...(data.foodNameSnapshot !== undefined
            ? { foodNameSnapshot: data.foodNameSnapshot }
            : {}),
          ...(data.servingUnitSnapshot !== undefined
            ? { servingUnitSnapshot: data.servingUnitSnapshot }
            : {}),
          gramsCalculated: nextGrams !== null ? Math.round(nextGrams * 10) / 10 : null,
          calories: Math.round(nextCalories * 10) / 10,
          protein: Math.round(nextProtein * 10) / 10,
          carbohydrates: Math.round(nextCarbs * 10) / 10,
          fat: Math.round(nextFat * 10) / 10,
          totalSugar:
            nextTotalSugar !== null ? Math.round(nextTotalSugar * 10) / 10 : null,
          addedSugar:
            nextAddedSugar !== null ? Math.round(nextAddedSugar * 10) / 10 : null,
          hasSugarData: nextHasSugarData,
          ...(parsedLoggedAt !== undefined ? { loggedAt: parsedLoggedAt } : {}),
          ...(data.dateKey !== undefined ? { dateKey: data.dateKey } : {}),
        },
      })
    );

    return NextResponse.json({
      success: true,
      entry: formatEntry(updated),
    });
  } catch (error: unknown) {
    if (isSchemaPendingError(error)) {
      return NextResponse.json(
        {
          success: false,
          code: "SCHEMA_PENDING",
          error: "Food log schema update is pending.",
        },
        { status: 503 }
      );
    }
    return safeErrorResponse(error, "Failed to update food log entry", 500);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  return handleUpdate(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: { id: string } }
) {
  return handleUpdate(req, context);
}

/**
 * DELETE /api/mobile/nutrition/food-log/[id]
 * Deletes a food log entry linked to the authenticated athlete.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = authUser.id;
    const logId = params.id;

    if (!logId) {
      return NextResponse.json(
        { success: false, error: "Food log ID is required" },
        { status: 400 }
      );
    }

    const existing = await withDbRetry(() =>
      prisma.foodLog.findFirst({
        where: { id: logId, userId },
      })
    );

    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Food log entry not found or unauthorized" },
        { status: 404 }
      );
    }

    await withDbRetry(() =>
      prisma.foodLog.delete({
        where: { id: logId },
      })
    );

    return NextResponse.json({
      success: true,
      message: "Food log entry deleted successfully",
      id: logId,
    });
  } catch (error: any) {
    console.error("[Mobile Food Log DELETE Error]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to delete food log entry" },
      { status: 500 }
    );
  }
}
