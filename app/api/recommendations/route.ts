import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorResponse } from "@/lib/api-security";
import { getRecommendations } from "@/services/recommendation.service";
import {
  getPersonalizedFuelRecommendations,
  MealPeriod,
} from "@/services/personalized-fuel.service";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  vegMode: z.enum(["true", "false"]).optional(),
  mealPeriod: z
    .enum(["BREAKFAST", "POST_WORKOUT", "LUNCH", "EVENING_SNACK", "DINNER"])
    .optional(),
  timeZone: z.string().trim().min(1).max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const recommendationSchema = z.object({
  heightCm: z.coerce
    .number()
    .finite("Height must be a valid number.")
    .min(60, "Height must be between 60 and 260 cm.")
    .max(260, "Height must be between 60 and 260 cm."),
  weightKg: z.coerce
    .number()
    .finite("Weight must be a valid number.")
    .min(20, "Weight must be between 20 and 350 kg.")
    .max(350, "Weight must be between 20 and 350 kg."),
  isVeg: z.boolean().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as { id?: string } | undefined)?.id ?? null;

    const clientIp = getClientIp(request);
    const rateLimit = checkRateLimit({
      key: `personalized_fuel:${userId || clientIp}`,
      maxRequests: 60,
      windowMs: 60 * 1000,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many recommendation requests. Please wait a moment." },
        {
          status: 429,
          headers: {
            "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
            "Cache-Control": "private, no-store, max-age=0",
          },
        }
      );
    }

    const { searchParams } = new URL(request.url);
    const parsed = querySchema.safeParse({
      vegMode: searchParams.get("vegMode") ?? undefined,
      mealPeriod: searchParams.get("mealPeriod") ?? undefined,
      timeZone: searchParams.get("timeZone") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid recommendation query parameters",
        },
        { status: 400, headers: { "Cache-Control": "private, no-store, max-age=0" } }
      );
    }

    const vegMode =
      parsed.data.vegMode === "true"
        ? true
        : parsed.data.vegMode === "false"
          ? false
          : undefined;

    const data = await getPersonalizedFuelRecommendations({
      userId,
      vegMode,
      mealPeriod: parsed.data.mealPeriod as MealPeriod | undefined,
      timeZone: parsed.data.timeZone || "Asia/Kolkata",
      limit: parsed.data.limit ?? 12,
    });

    return NextResponse.json(
      { success: true, ...data },
      {
        headers: {
          "Cache-Control": userId
            ? "private, no-store, max-age=0"
            : "public, s-maxage=60, stale-while-revalidate=300",
        },
      }
    );
  } catch (err) {
    return safeErrorResponse(err, "Failed to generate personalized recommendations", 500);
  }
}

export async function POST(request: Request) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const parsed = recommendationSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Please enter a valid height and weight.",
        },
        { status: 400 }
      );
    }

    const { heightCm, weightKg, isVeg } = parsed.data;
    const data = await getRecommendations(heightCm, weightKg, isVeg);
    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to calculate recommendations.", 500);
  }
}
