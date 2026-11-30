import { NextRequest, NextResponse } from "next/server";
import { searchLocalFoods, INDIAN_FOOD_CATALOG } from "@/lib/nutrition/indianFoodCatalog";

export const dynamic = "force-dynamic";

/**
 * GET /api/mobile/nutrition/search?q=paneer&category=SABZI&dietType=VEG&limit=25
 * Searches 3,000+ Indian and gym food database with scoring & ranking.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("q") || searchParams.get("query") || "").trim();
    const category = (searchParams.get("category") || "ALL").toUpperCase().trim();
    const dietType = (searchParams.get("dietType") || searchParams.get("diet") || "ALL").toUpperCase().trim();
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") || "25", 10)));

    const results = searchLocalFoods(query, {
      category: category !== "ALL" ? category : undefined,
      dietType: dietType !== "ALL" ? dietType : undefined,
      limit,
    });

    return NextResponse.json({
      success: true,
      query,
      count: results.length,
      totalCatalogSize: INDIAN_FOOD_CATALOG.length,
      foods: results,
    });
  } catch (err: any) {
    console.error("[Nutrition Search API Error]:", err);
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to search food catalog" },
      { status: 500 }
    );
  }
}
