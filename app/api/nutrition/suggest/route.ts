import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma, withDbRetry } from "@/lib/prisma";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

const suggestFoodSchema = z.object({
  name: z.string().trim().min(1, "Food name is required.").max(120, "Food name is too long."),
  category: z.string().trim().min(1).max(80).optional().default("Custom foods"),
  brand: z.string().trim().max(80).nullable().optional(),
  cuisine: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(300).nullable().optional(),
  caloriesPer100g: z.coerce.number().finite().min(0).max(1000).optional().default(0),
  protein: z.coerce.number().finite().min(0).max(100).optional().default(0),
  carbohydrates: z.coerce.number().finite().min(0).max(100).optional().default(0),
  fat: z.coerce.number().finite().min(0).max(100).optional().default(0),
  fiber: z.coerce.number().finite().min(0).max(100).optional().default(0),
  defaultServingSize: z.coerce.number().finite().positive().max(2000).optional().default(1),
  defaultServingUnit: z.string().trim().min(1).max(40).optional().default("serving"),
  servingWeightGrams: z.coerce.number().finite().positive().max(5000).optional().default(100),
});

/**
 * API for users to suggest a missing food item to the NutriFlexs food database.
 * Submits the item as an unverified food record that admins can review, refine, and verify.
 */

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required to submit a food suggestion." },
        { status: 401 }
      );
    }

    const clientIp = getClientIp(req);
    const rateLimit = await checkDistributedRateLimit({
      key: `nutrition_suggest:${userId}:${clientIp}`,
      maxRequests: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many food suggestions submitted. Please wait a few minutes." },
        {
          status: 429,
          headers: { "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString() },
        }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const parsed = suggestFoodSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid food suggestion data.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      name: trimmedName,
      category,
      brand,
      cuisine,
      description,
      caloriesPer100g,
      protein,
      carbohydrates,
      fat,
      fiber,
      defaultServingSize,
      defaultServingUnit,
      servingWeightGrams,
    } = parsed.data;

    // Check if an identical verified food already exists
    const existing = await withDbRetry(() =>
      prisma.foodItem.findFirst({
        where: {
          name: { equals: trimmedName, mode: "insensitive" },
          isActive: true,
        },
      })
    );

    if (existing && existing.isVerified) {
      return NextResponse.json({
        success: true,
        alreadyExists: true,
        message: "This food item already exists in the NutriFlexs food database.",
        food: existing,
      });
    }

    // Create an unverified user-suggested food item
    const created = await withDbRetry(() =>
      prisma.foodItem.create({
        data: {
          name: trimmedName,
          category,
          subCategory: "User Suggestion",
          brand: brand || null,
          cuisine: cuisine || null,
          description: description || "Submitted by user",
          caloriesPer100g,
          protein,
          carbohydrates,
          fat,
          fiber,
          defaultServingSize,
          defaultServingUnit,
          servingWeightGrams,
          dataSource: "User Community Suggestion",
          isVerified: false,
          isCustom: true,
          createdById: userId,
          isActive: true,
        },
      })
    );

    return NextResponse.json({
      success: true,
      message: "Thank you! Your food suggestion has been submitted for verification.",
      food: created,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to submit food suggestion", 500);
  }
}
