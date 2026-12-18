import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/api-security";
import { getSavedMeals, createSavedMeal } from "@/services/nutrition.service";

const savedMealItemSchema = z.object({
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

const savedMealSchema = z.object({
  name: z.string().trim().min(1, "Meal name is required").max(120),
  description: z.string().trim().max(300).optional(),
  items: z
    .array(savedMealItemSchema)
    .min(1, "A saved meal must contain at least one food item")
    .max(50),
});

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json({ success: true, meals: [] });
    }

    const meals = await getSavedMeals(userId);

    return NextResponse.json({
      success: true,
      meals,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load saved meals", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required to create saved meals" },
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

    const parsed = savedMealSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid saved meal payload",
        },
        { status: 400 }
      );
    }

    const meal = await createSavedMeal(userId, parsed.data);

    return NextResponse.json({
      success: true,
      meal,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to create saved meal", 500);
  }
}

