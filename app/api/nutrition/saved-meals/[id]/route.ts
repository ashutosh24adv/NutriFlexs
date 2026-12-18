import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/api-security";
import { updateSavedMeal, deleteSavedMeal } from "@/services/nutrition.service";

const updateSavedMealItemSchema = z.object({
  foodName: z.string().trim().min(1, "Item foodName is required").max(120),
  foodItemId: z.string().trim().max(100).nullable().optional(),
  foodVariantId: z.string().trim().max(100).nullable().optional(),
  productId: z.string().trim().max(100).nullable().optional(),
  quantity: z.coerce.number().finite().positive().max(100),
  unit: z.string().trim().min(1).max(40).default("serving"),
  calories: z.coerce.number().finite().min(0).max(10000),
  protein: z.coerce.number().finite().min(0).max(1000),
  carbohydrates: z.coerce.number().finite().min(0).max(1500),
  fat: z.coerce.number().finite().min(0).max(1000),
  caloriesPer100g: z.coerce.number().finite().min(0).max(1000).optional(),
  servingWeightGrams: z.coerce.number().finite().positive().max(5000).optional(),
});

const updateSavedMealSchema = z.object({
  name: z.string().trim().min(1, "Meal name is required").max(120),
  description: z.string().trim().max(300).optional(),
  items: z
    .array(updateSavedMealItemSchema)
    .min(1, "A saved meal must contain at least one food item")
    .max(50),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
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

    const parsed = updateSavedMealSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid saved meal payload",
        },
        { status: 400 }
      );
    }

    const updated = await updateSavedMeal(userId, params.id, parsed.data);

    return NextResponse.json({
      success: true,
      meal: updated,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update saved meal", 500);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }

    await deleteSavedMeal(userId, params.id);

    return NextResponse.json({
      success: true,
      message: "Saved meal deleted",
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to delete saved meal", 500);
  }
}

