import { NextResponse } from "next/server";
import { safeErrorResponse } from "@/lib/api-security";
import { INDIAN_FOOD_CATALOG } from "@/lib/nutrition/indianFoodCatalog";

export const revalidate = 3600;

/**
 * GET /api/mobile/nutrition/bootstrap
 * Returns the bundled nutrition estimates for local SQLite pre-seeding.
 */
export async function GET() {
  try {
    return NextResponse.json({
      success: true,
      version: 2,
      totalCount: INDIAN_FOOD_CATALOG.length,
      foods: INDIAN_FOOD_CATALOG,
    }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" } });
  } catch (err: unknown) {
    return safeErrorResponse(err, "Failed to retrieve food bootstrap catalog", 500);
  }
}
