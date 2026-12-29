import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { MealType } from "@prisma/client";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { isValidDateKey } from "@/services/nutrition-goal.service";
import { evaluateMealLoggingReward } from "@/services/rewards.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function isSchemaPendingError(error: unknown): boolean {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return code === "P2021" || code === "P2022";
}

function normalizeMealTypeStrict(input: string): MealType | null {
  const norm = input.trim().toUpperCase();
  if (norm === "SNACK") return MealType.SNACKS;
  if (
    norm === "BREAKFAST" ||
    norm === "LUNCH" ||
    norm === "SNACKS" ||
    norm === "DINNER"
  ) {
    return norm as MealType;
  }
  return null;
}

function getTodayDateKey(timeZone = "Asia/Kolkata"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const logSavedMealSchema = z.object({
  mealType: z.string().trim().min(1, "mealType is required").max(32),
  dateKey: z.string().trim().max(20).optional(),
  loggedAt: z.union([z.string().trim().max(64), z.number().finite()]).optional(),
  clientLogIdPrefix: z.string().trim().min(1).max(90).optional(),
});

export async function POST(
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

    const mealId = (params?.id || "").trim();
    if (!mealId) {
      return NextResponse.json(
        { success: false, error: "Saved meal ID is required" },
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

    const parsed = logSavedMealSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid log request payload",
        },
        { status: 400 }
      );
    }

    const mealType = normalizeMealTypeStrict(parsed.data.mealType);
    if (!mealType) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid mealType. Expected BREAKFAST, LUNCH, SNACKS, or DINNER.",
        },
        { status: 400 }
      );
    }

    const rawDateKey = (parsed.data.dateKey || "").trim();
    if (rawDateKey && !isValidDateKey(rawDateKey)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid dateKey format. Expected YYYY-MM-DD.",
        },
        { status: 400 }
      );
    }
    const dateKey = rawDateKey || getTodayDateKey();

    let loggedAt = new Date();
    if (parsed.data.loggedAt !== undefined) {
      const d = new Date(parsed.data.loggedAt);
      if (isNaN(d.getTime())) {
        return NextResponse.json(
          { success: false, error: "Invalid loggedAt timestamp" },
          { status: 400 }
        );
      }
      loggedAt = d;
    }

    const meal = await withDbRetry(() =>
      prisma.savedMeal.findFirst({
        where: { id: mealId, userId: authUser.id },
        include: { items: true },
      })
    );

    if (!meal) {
      return NextResponse.json(
        { success: false, error: "Saved meal not found" },
        { status: 404 }
      );
    }

    if (meal.items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Saved meal has no items to log" },
        { status: 400 }
      );
    }

    const prefix = parsed.data.clientLogIdPrefix || null;
    const logs = [];
    let createdCount = 0;
    let deduplicatedCount = 0;

    // Insert sequentially outside a single transaction so a P2002 idempotent
    // hit on one item never aborts sibling items in PostgreSQL.
    for (const item of meal.items) {
      const clientLogId = prefix
        ? `${prefix}:${item.id}`.slice(0, 128)
        : null;

      const { log, deduplicated } = await withDbRetry(async () => {
        try {
          const created = await prisma.foodLog.create({
            data: {
              userId: authUser.id,
              clientLogId,
              foodItemId: item.foodItemId || null,
              foodVariantId: item.foodVariantId || null,
              productId: item.productId || null,
              foodNameSnapshot: item.foodName,
              variantNameSnapshot: item.variantNameSnapshot || null,
              servingUnitSnapshot: item.unit,
              mealType,
              quantity: item.quantity,
              unit: item.unit,
              calories: item.calories,
              protein: item.protein,
              carbohydrates: item.carbohydrates,
              fat: item.fat,
              dateKey,
              loggedAt,
            },
          });
          return { log: created, deduplicated: false };
        } catch (error) {
          if (clientLogId && (error as { code?: string }).code === "P2002") {
            const existing = await prisma.foodLog.findUnique({
              where: {
                userId_clientLogId: { userId: authUser.id, clientLogId },
              },
            });
            if (existing) {
              return { log: existing, deduplicated: true };
            }
          }
          throw error;
        }
      });

      if (deduplicated) deduplicatedCount += 1;
      else createdCount += 1;

      logs.push({
        id: log.id,
        clientLogId: log.clientLogId,
        foodName: log.foodNameSnapshot,
        title: log.foodNameSnapshot,
        variantName: log.variantNameSnapshot,
        mealType: log.mealType,
        slot: log.mealType,
        quantity: log.quantity,
        unit: log.unit,
        grams: log.gramsCalculated,
        calories: log.calories,
        protein: log.protein,
        carbs: log.carbohydrates,
        fat: log.fat,
        totalSugar: log.totalSugar,
        addedSugar: log.addedSugar,
        hasSugarData: log.hasSugarData,
        loggedAt: log.loggedAt.toISOString(),
        dateKey: log.dateKey,
        deduplicated,
      });
    }

    const rewardResult =
      createdCount > 0
        ? await evaluateMealLoggingReward(authUser.id, dateKey).catch(() => null)
        : null;

    return NextResponse.json({
      success: true,
      mealId: meal.id,
      mealName: meal.name,
      loggedItemsCount: logs.length,
      createdCount,
      deduplicatedCount,
      deduplicated: createdCount === 0 && deduplicatedCount > 0,
      fuelPointsEarned: rewardResult?.awarded ? rewardResult.points : 0,
      logs,
    });
  } catch (error: unknown) {
    if (isSchemaPendingError(error)) {
      return NextResponse.json(
        {
          success: false,
          code: "SCHEMA_PENDING",
          error: "Saved meals storage is not yet available on this database.",
        },
        { status: 503 }
      );
    }
    return safeErrorResponse(error, "Failed to log saved meal", 500);
  }
}
