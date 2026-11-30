import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedDietitians } from "@/services/dietitian.service";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  search: z.string().trim().max(100).optional(),
  specialization: z.string().trim().max(100).optional(),
  language: z.string().trim().max(50).optional(),
  maxFee: z.coerce.number().positive().max(100000).optional(),
  minExperience: z.coerce.number().int().min(0).max(80).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = querySchema.safeParse({
      search: searchParams.get("search") ?? undefined,
      specialization: searchParams.get("specialization") ?? undefined,
      language: searchParams.get("language") ?? undefined,
      maxFee: searchParams.get("maxFee") ?? undefined,
      minExperience: searchParams.get("minExperience") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid coach filter parameters." },
        { status: 400 }
      );
    }

    const dietitians = await getVerifiedDietitians(parsed.data);

    return NextResponse.json(
      {
        success: true,
        dietitians,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300",
        },
      }
    );
  } catch (error: any) {
    console.error("[API /api/dietitians] Error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load verified dietitians. Please try again." },
      { status: 500 }
    );
  }
}
