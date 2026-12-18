import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/api-security";
import {
  getFavoriteFoods,
  toggleFavoriteFood,
  removeFavoriteFood,
} from "@/services/nutrition.service";

const favoriteFoodSchema = z.object({
  foodName: z.string().trim().min(1, "Food name is required").max(120),
  foodItemId: z.string().trim().max(100).nullable().optional(),
  foodVariantId: z.string().trim().max(100).nullable().optional(),
  productId: z.string().trim().max(100).nullable().optional(),
  category: z.string().trim().max(80).nullable().optional(),
  caloriesPer100g: z.coerce.number().finite().min(0).max(1000).optional(),
  protein: z.coerce.number().finite().min(0).max(100).optional(),
  carbohydrates: z.coerce.number().finite().min(0).max(100).optional(),
  fat: z.coerce.number().finite().min(0).max(100).optional(),
  defaultServingSize: z.coerce.number().finite().positive().max(2000).optional(),
  defaultServingUnit: z.string().trim().min(1).max(40).optional(),
  servingWeightGrams: z.coerce.number().finite().positive().max(5000).optional(),
});

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json({ success: true, favorites: [] });
    }

    const favorites = await getFavoriteFoods(userId);

    return NextResponse.json({
      success: true,
      favorites,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load favorite foods", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required to manage favorite foods" },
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

    const parsed = favoriteFoodSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid favorite food payload",
        },
        { status: 400 }
      );
    }

    const result = await toggleFavoriteFood(userId, parsed.data);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update favorite food", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id || id.length > 100) {
      return NextResponse.json(
        { success: false, error: "Valid favorite item ID is required" },
        { status: 400 }
      );
    }

    await removeFavoriteFood(userId, id);

    return NextResponse.json({
      success: true,
      message: "Favorite removed",
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to remove favorite food", 500);
  }
}

