import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function isSchemaPendingError(error: unknown): boolean {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return code === "P2021" || code === "P2022";
}

const servingUnitSchema = z.object({
  unit: z.string().trim().min(1).max(32),
  label: z.string().trim().max(64).optional(),
  name: z.string().trim().max(64).optional(),
  grams: z.coerce.number().finite().positive().max(5000),
});

const createCustomFoodSchema = z
  .object({
    name: z.string().trim().min(2, "Food name must be at least 2 characters").max(100),
    category: z.string().trim().min(1).max(50).optional().default("Custom foods"),
    description: z.string().trim().max(255).nullable().optional(),
    brand: z.string().trim().max(80).nullable().optional(),
    caloriesPer100g: z.coerce.number().finite().min(0).max(900),
    protein: z.coerce.number().finite().min(0).max(100),
    carbohydrates: z.coerce.number().finite().min(0).max(100),
    fat: z.coerce.number().finite().min(0).max(100),
    fiber: z.coerce.number().finite().min(0).max(100).nullable().optional(),
    totalSugar: z.coerce.number().finite().min(0).max(100).nullable().optional(),
    addedSugar: z.coerce.number().finite().min(0).max(100).nullable().optional(),
    defaultServingSize: z.coerce.number().finite().positive().max(5000).optional().default(1),
    defaultServingUnit: z.string().trim().min(1).max(30).optional().default("serving"),
    servingWeightGrams: z.coerce.number().finite().positive().max(5000).optional().default(100),
    servingUnits: z.array(servingUnitSchema).max(12).optional(),
  })
  .refine(
    (d) =>
      d.totalSugar === undefined ||
      d.totalSugar === null ||
      d.addedSugar === undefined ||
      d.addedSugar === null ||
      d.addedSugar <= d.totalSugar,
    { message: "addedSugar cannot exceed totalSugar" }
  );

export async function GET(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const foods = await withDbRetry(() =>
      prisma.foodItem.findMany({
        where: {
          isCustom: true,
          createdById: authUser.id,
          isActive: true,
        },
        orderBy: { updatedAt: "desc" },
      })
    );

    return NextResponse.json({
      success: true,
      foods,
    });
  } catch (error: unknown) {
    if (isSchemaPendingError(error)) {
      return NextResponse.json(
        {
          success: false,
          code: "SCHEMA_PENDING",
          error: "Custom foods storage is not yet available on this database.",
        },
        { status: 503 }
      );
    }
    return safeErrorResponse(error, "Failed to load custom foods", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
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

    const parsed = createCustomFoodSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid custom food payload",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const food = await withDbRetry(() =>
      prisma.foodItem.create({
        data: {
          name: data.name,
          category: data.category,
          description: data.description || "User created custom food",
          brand: data.brand || null,
          caloriesPer100g: Math.round(data.caloriesPer100g * 10) / 10,
          protein: Math.round(data.protein * 10) / 10,
          carbohydrates: Math.round(data.carbohydrates * 10) / 10,
          fat: Math.round(data.fat * 10) / 10,
          fiber:
            data.fiber !== undefined && data.fiber !== null
              ? Math.round(data.fiber * 10) / 10
              : 0,
          sugar:
            data.totalSugar !== undefined && data.totalSugar !== null
              ? Math.round(data.totalSugar * 10) / 10
              : 0,
          totalSugar:
            data.totalSugar !== undefined && data.totalSugar !== null
              ? Math.round(data.totalSugar * 10) / 10
              : null,
          addedSugar:
            data.addedSugar !== undefined && data.addedSugar !== null
              ? Math.round(data.addedSugar * 10) / 10
              : null,
          defaultServingSize: data.defaultServingSize,
          defaultServingUnit: data.defaultServingUnit,
          servingWeightGrams: data.servingWeightGrams,
          ...(data.servingUnits
            ? {
                servingUnits: data.servingUnits.map((u) => ({
                  unit: u.unit,
                  label: u.label || u.name || u.unit,
                  grams: u.grams,
                })),
              }
            : {}),
          dataSource: "User Custom",
          isVerified: false,
          isCustom: true,
          createdById: authUser.id,
          isActive: true,
        },
      })
    );

    return NextResponse.json(
      {
        success: true,
        food,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    if (isSchemaPendingError(error)) {
      return NextResponse.json(
        {
          success: false,
          code: "SCHEMA_PENDING",
          error: "Custom foods storage is not yet available on this database.",
        },
        { status: 503 }
      );
    }
    return safeErrorResponse(error, "Failed to create custom food", 500);
  }
}
