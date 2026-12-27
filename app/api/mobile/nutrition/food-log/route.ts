import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { evaluateMealLoggingReward } from "@/services/rewards.service";
import { MealType } from "@prisma/client";

export const dynamic = "force-dynamic";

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

    const body = await req.json();

    const foodName = (body.foodName || body.title || body.name || "").trim();
    if (!foodName) {
      return NextResponse.json(
        { success: false, error: "Food name or title is required" },
        { status: 400 }
      );
    }

    const rawClientLogId =
      typeof body.clientLogId === "string" ? body.clientLogId.trim() : "";
    const clientLogId =
      rawClientLogId.length > 0 && rawClientLogId.length <= 128
        ? rawClientLogId
        : null;

    const mealType = normalizeMealType(body.mealType || body.category || body.slot);
    const quantity =
      typeof body.quantity === "number" && Number.isFinite(body.quantity) && body.quantity > 0
        ? Math.min(500, body.quantity)
        : 1;
    const unit = ((body.unit || "serving") + "").trim().slice(0, 64) || "serving";
    const rawDateKey = (body.dateKey || body.dateStr || body.date || "").trim();
    const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(rawDateKey)
      ? rawDateKey
      : getTodayDateKey();

    const clampMetric = (v: unknown, max: number) =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.min(max, v) : 0;

    const calories = clampMetric(body.calories, 20000);
    const protein = clampMetric(body.protein, 2000);
    const carbohydrates = clampMetric(
      typeof body.carbohydrates === "number" ? body.carbohydrates : body.carbs,
      2000
    );
    const fat = clampMetric(body.fat, 2000);

    const gramsCalculated =
      typeof body.gramsCalculated === "number" && Number.isFinite(body.gramsCalculated)
        ? Math.max(0, Math.min(50000, body.gramsCalculated))
        : typeof body.grams === "number" && Number.isFinite(body.grams)
        ? Math.max(0, Math.min(50000, body.grams))
        : null;

    const foodItemId = body.foodItemId || null;
    const foodVariantId = body.foodVariantId || null;
    const productId = body.productId || null;
    const variantNameSnapshot = body.variantName || body.variantNameSnapshot || null;
    const parsedLoggedAt = body.loggedAt ? new Date(body.loggedAt) : new Date();
    const loggedAt = Number.isNaN(parsedLoggedAt.getTime()) ? new Date() : parsedLoggedAt;

    let deduplicated = false;
    let savedLog: any = null;

    try {
      const txResult = await withDbRetry(() =>
        prisma.$transaction(async (tx) => {
          if (clientLogId) {
            const existing = await tx.foodLog.findUnique({
              where: {
                userId_clientLogId: {
                  userId,
                  clientLogId,
                },
              },
            });
            if (existing) {
              return { log: existing, deduplicated: true };
            }
          }

          const created = await tx.foodLog.create({
            data: {
              userId,
              clientLogId,
              foodNameSnapshot: foodName.slice(0, 200),
              variantNameSnapshot,
              mealType,
              quantity,
              unit,
              gramsCalculated,
              calories,
              protein,
              carbohydrates,
              fat,
              dateKey,
              loggedAt,
              foodItemId,
              foodVariantId,
              productId,
            },
          });
          return { log: created, deduplicated: false };
        })
      );
      savedLog = txResult.log;
      deduplicated = txResult.deduplicated;
    } catch (err: any) {
      // Handle concurrent duplicate race condition (P2002 on userId + clientLogId)
      if (err?.code === "P2002" && clientLogId) {
        const existing = await prisma.foodLog.findUnique({
          where: {
            userId_clientLogId: {
              userId,
              clientLogId,
            },
          },
        });
        if (existing) {
          savedLog = existing;
          deduplicated = true;
        } else {
          throw err;
        }
      } else {
        throw err;
      }
    }

    const rewardResult = deduplicated
      ? { awarded: false, points: 0 }
      : await evaluateMealLoggingReward(userId, dateKey).catch(() => ({
          awarded: false,
          points: 0,
        }));

    return NextResponse.json({
      success: true,
      deduplicated,
      fuelPointsEarned: rewardResult.awarded ? rewardResult.points : 0,
      log: {
        id: savedLog.id,
        clientLogId: savedLog.clientLogId,
        foodName: savedLog.foodNameSnapshot,
        title: savedLog.foodNameSnapshot,
        variantName: savedLog.variantNameSnapshot,
        mealType: savedLog.mealType,
        slot: savedLog.mealType,
        quantity: savedLog.quantity,
        unit: savedLog.unit,
        grams: savedLog.gramsCalculated,
        calories: savedLog.calories,
        protein: savedLog.protein,
        carbs: savedLog.carbohydrates,
        fat: savedLog.fat,
        loggedAt: savedLog.loggedAt.toISOString(),
        dateKey: savedLog.dateKey,
      },
    });
  } catch (error: any) {
    console.error("[Mobile Food Log POST Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to create food log entry" },
      { status: 500 }
    );
  }
}
