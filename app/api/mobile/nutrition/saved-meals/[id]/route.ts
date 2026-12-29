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

const savedMealItemSchema = z.object({
  foodName: z.string().trim().min(1, "Item foodName is required").max(120),
  foodItemId: z.string().trim().max(100).nullable().optional(),
  foodVariantId: z.string().trim().max(100).nullable().optional(),
  productId: z.string().trim().max(100).nullable().optional(),
  variantNameSnapshot: z.string().trim().max(120).nullable().optional(),
  quantity: z.coerce.number().finite().positive().max(1000),
  unit: z.string().trim().min(1).max(40).default("serving"),
  calories: z.coerce.number().finite().min(0).max(10000),
  protein: z.coerce.number().finite().min(0).max(1000),
  carbohydrates: z.coerce.number().finite().min(0).max(1500),
  fat: z.coerce.number().finite().min(0).max(1000),
  caloriesPer100g: z.coerce.number().finite().min(0).max(900).optional(),
  servingWeightGrams: z.coerce.number().finite().positive().max(5000).optional(),
});

const patchSavedMealSchema = z.object({
  name: z.string().trim().min(1, "Meal name is required").max(120).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  items: z
    .array(savedMealItemSchema)
    .min(1, "A saved meal must contain at least one food item")
    .max(50)
    .optional(),
});

const putSavedMealSchema = z.object({
  name: z.string().trim().min(1, "Meal name is required").max(120),
  description: z.string().trim().max(300).nullable().optional(),
  items: z
    .array(savedMealItemSchema)
    .min(1, "A saved meal must contain at least one food item")
    .max(50),
});

function formatSavedMeal(meal: {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: Array<{
    id: string;
    savedMealId: string;
    foodItemId: string | null;
    foodVariantId: string | null;
    productId: string | null;
    foodName: string;
    variantNameSnapshot: string | null;
    quantity: number;
    unit: string;
    calories: number;
    protein: number;
    carbohydrates: number;
    fat: number;
    caloriesPer100g: number | null;
    servingWeightGrams: number | null;
  }>;
}) {
  const totalCalories =
    Math.round(meal.items.reduce((acc, i) => acc + i.calories, 0) * 10) / 10;
  const totalProtein =
    Math.round(meal.items.reduce((acc, i) => acc + i.protein, 0) * 10) / 10;
  const totalCarbs =
    Math.round(meal.items.reduce((acc, i) => acc + i.carbohydrates, 0) * 10) / 10;
  const totalFat =
    Math.round(meal.items.reduce((acc, i) => acc + i.fat, 0) * 10) / 10;

  return {
    id: meal.id,
    name: meal.name,
    description: meal.description,
    items: meal.items,
    totalCalories,
    totalProtein,
    totalCarbs,
    totalFat,
    itemCount: meal.items.length,
    createdAt: meal.createdAt.toISOString(),
    updatedAt: meal.updatedAt.toISOString(),
  };
}

async function resolveValidRefs(
  items: Array<z.infer<typeof savedMealItemSchema>>
) {
  const foodItemIds = Array.from(
    new Set(items.map((i) => i.foodItemId).filter((v): v is string => Boolean(v)))
  );
  const foodVariantIds = Array.from(
    new Set(
      items.map((i) => i.foodVariantId).filter((v): v is string => Boolean(v))
    )
  );
  const productIds = Array.from(
    new Set(items.map((i) => i.productId).filter((v): v is string => Boolean(v)))
  );

  const [validFoodItems, validVariants, validProducts] = await Promise.all([
    foodItemIds.length
      ? prisma.foodItem.findMany({
          where: { id: { in: foodItemIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
    foodVariantIds.length
      ? prisma.foodVariant.findMany({
          where: { id: { in: foodVariantIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
    productIds.length
      ? prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true },
        })
      : Promise.resolve([]),
  ]);

  return {
    foodItems: new Set(validFoodItems.map((r) => r.id)),
    foodVariants: new Set(validVariants.map((r) => r.id)),
    products: new Set(validProducts.map((r) => r.id)),
  };
}

async function handleUpdate(
  req: NextRequest,
  { params }: { params: { id: string } },
  strictPut: boolean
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

    const parsed = (strictPut ? putSavedMealSchema : patchSavedMealSchema).safeParse(
      rawBody
    );
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid saved meal payload",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const existing = await withDbRetry(() =>
      prisma.savedMeal.findFirst({
        where: { id: mealId, userId: authUser.id },
      })
    );
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Saved meal not found" },
        { status: 404 }
      );
    }

    const updated = await withDbRetry(async () => {
      const refs = data.items ? await resolveValidRefs(data.items) : null;
      return prisma.$transaction(async (tx) => {
        if (data.items && refs) {
          await tx.savedMealItem.deleteMany({
            where: { savedMealId: existing.id },
          });
        }
        return tx.savedMeal.update({
          where: { id: existing.id },
          data: {
            ...(data.name !== undefined ? { name: data.name } : {}),
            ...(data.description !== undefined
              ? { description: data.description || null }
              : {}),
            ...(data.items && refs
              ? {
                  items: {
                    create: data.items.map((it) => ({
                      foodName: it.foodName,
                      foodItemId:
                        it.foodItemId && refs.foodItems.has(it.foodItemId)
                          ? it.foodItemId
                          : null,
                      foodVariantId:
                        it.foodVariantId && refs.foodVariants.has(it.foodVariantId)
                          ? it.foodVariantId
                          : null,
                      productId:
                        it.productId && refs.products.has(it.productId)
                          ? it.productId
                          : null,
                      variantNameSnapshot: it.variantNameSnapshot || null,
                      quantity: it.quantity,
                      unit: it.unit,
                      calories: Math.round(it.calories * 10) / 10,
                      protein: Math.round(it.protein * 10) / 10,
                      carbohydrates: Math.round(it.carbohydrates * 10) / 10,
                      fat: Math.round(it.fat * 10) / 10,
                      caloriesPer100g: it.caloriesPer100g ?? 0,
                      servingWeightGrams: it.servingWeightGrams ?? 100,
                    })),
                  },
                }
              : {}),
          },
          include: { items: true },
        });
      });
    });

    return NextResponse.json({
      success: true,
      meal: formatSavedMeal(updated),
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
    return safeErrorResponse(error, "Failed to update saved meal", 500);
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: { id: string } }
) {
  return handleUpdate(req, context, true);
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  return handleUpdate(req, context, false);
}

export async function DELETE(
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

    const existing = await withDbRetry(() =>
      prisma.savedMeal.findFirst({
        where: { id: mealId, userId: authUser.id },
      })
    );
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Saved meal not found" },
        { status: 404 }
      );
    }

    await withDbRetry(() =>
      prisma.savedMeal.delete({
        where: { id: existing.id },
      })
    );

    return NextResponse.json({
      success: true,
      id: existing.id,
      message: "Saved meal deleted",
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
    return safeErrorResponse(error, "Failed to delete saved meal", 500);
  }
}
