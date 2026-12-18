import { NextRequest, NextResponse } from "next/server";
import { safeErrorResponse } from "@/lib/api-security";
import { INDIAN_FOOD_CATALOG } from "@/lib/nutrition/indianFoodCatalog";

export const dynamic = "force-dynamic";

/**
 * GET /api/mobile/nutrition/bootstrap
 * Returns the curated 3,000+ Indian & gym food items for local SQLite pre-seeding.
 */
export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({
      success: true,
      version: 1,
      totalCount: INDIAN_FOOD_CATALOG.length,
      foods: INDIAN_FOOD_CATALOG,
    });
  } catch (err: unknown) {
    return safeErrorResponse(err, "Failed to retrieve food bootstrap catalog", 500);
  }
}
