import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma, withDbRetry } from "@/lib/prisma";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

const servingUnitSchema = z.object({
  unit: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(60).optional(),
  grams: z.coerce.number().finite().positive().max(5000),
});

const adminFoodCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  category: z.string().trim().min(1, "Category is required.").max(80),
  subCategory: z.string().trim().max(80).nullable().optional(),
  cuisine: z.string().trim().max(80).nullable().optional(),
  brand: z.string().trim().max(80).nullable().optional(),
  caloriesPer100g: z.coerce.number().finite().min(0).max(1000),
  protein: z.coerce.number().finite().min(0).max(100).optional().default(0),
  carbohydrates: z.coerce.number().finite().min(0).max(100).optional().default(0),
  fat: z.coerce.number().finite().min(0).max(100).optional().default(0),
  fiber: z.coerce.number().finite().min(0).max(100).optional().default(0),
  sugar: z.coerce.number().finite().min(0).max(100).optional().default(0),
  sodium: z.coerce.number().finite().min(0).max(100000).optional().default(0),
  saturatedFat: z.coerce.number().finite().min(0).max(100).optional().default(0),
  defaultServingSize: z.coerce.number().finite().positive().max(2000).optional().default(1),
  defaultServingUnit: z.string().trim().min(1).max(40).optional().default("g"),
  servingWeightGrams: z.coerce.number().finite().positive().max(5000).optional().default(100),
  servingUnits: z.array(servingUnitSchema).max(20).nullable().optional(),
  dataSource: z.string().trim().max(100).optional(),
});

const adminFoodPatchSchema = z.object({
  id: z.string().trim().min(1, "Food item ID is required.").max(100),
  isVerified: z.boolean().optional(),
  isActive: z.boolean().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  subCategory: z.string().trim().max(80).nullable().optional(),
  cuisine: z.string().trim().max(80).nullable().optional(),
  brand: z.string().trim().max(80).nullable().optional(),
  caloriesPer100g: z.coerce.number().finite().min(0).max(1000).optional(),
  protein: z.coerce.number().finite().min(0).max(100).optional(),
  carbohydrates: z.coerce.number().finite().min(0).max(100).optional(),
  fat: z.coerce.number().finite().min(0).max(100).optional(),
  fiber: z.coerce.number().finite().min(0).max(100).optional(),
  sugar: z.coerce.number().finite().min(0).max(100).optional(),
  sodium: z.coerce.number().finite().min(0).max(100000).optional(),
  defaultServingSize: z.coerce.number().finite().positive().max(2000).optional(),
  defaultServingUnit: z.string().trim().min(1).max(40).optional(),
  servingWeightGrams: z.coerce.number().finite().positive().max(5000).optional(),
  servingUnits: z.array(servingUnitSchema).max(20).nullable().optional(),
  dataSource: z.string().trim().max(100).optional(),
});

/**
 * Super Admin Food Management API
 *
 * Restricted to users with Role.ADMIN.
 * - GET: List food library items with filtering (unverified, custom, search, category).
 * - PATCH: Verify food item or update nutritional parameters.
 * - POST: Create new verified food item.
 */

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userRole = (session?.user as any)?.role;

    if (!session || userRole !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Super Admin access required." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const query = (searchParams.get("q") || "").slice(0, 120);
    const category = (searchParams.get("category") || "").slice(0, 80);
    const unverifiedOnly = searchParams.get("unverifiedOnly") === "true";
    const customOnly = searchParams.get("customOnly") === "true";
    const parsedPage = parseInt(searchParams.get("page") || "1", 10);
    const parsedLimit = parseInt(searchParams.get("limit") || "50", 10);
    const page = Number.isFinite(parsedPage) ? Math.max(1, parsedPage) : 1;
    const limit = Number.isFinite(parsedLimit) ? Math.min(100, Math.max(1, parsedLimit)) : 50;
    const skip = (page - 1) * limit;

    const where: any = {};

    if (unverifiedOnly) {
      where.isVerified = false;
    }

    if (customOnly) {
      where.isCustom = true;
    }

    if (category && category !== "All") {
      where.category = category;
    }

    if (query.trim()) {
      where.OR = [
        { name: { contains: query.trim(), mode: "insensitive" } },
        { brand: { contains: query.trim(), mode: "insensitive" } },
        { cuisine: { contains: query.trim(), mode: "insensitive" } },
        { subCategory: { contains: query.trim(), mode: "insensitive" } },
      ];
    }

    const [foods, totalCount] = await Promise.all([
      withDbRetry(() =>
        prisma.foodItem.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { name: "asc" }],
          skip,
          take: limit,
          include: {
            createdBy: {
              select: { id: true, name: true, email: true },
            },
          },
        })
      ),
      withDbRetry(() => prisma.foodItem.count({ where })),
    ]);

    return NextResponse.json({
      success: true,
      foods,
      pagination: {
        total: totalCount,
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit),
      },
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load foods", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userRole = (session?.user as any)?.role;

    if (!session || userRole !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Super Admin access required." },
        { status: 403 }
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

    const parsed = adminFoodPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid food update payload.",
        },
        { status: 400 }
      );
    }

    const { id, ...fields } = parsed.data;
    const updateData: any = {};
    if (fields.isVerified !== undefined) updateData.isVerified = fields.isVerified;
    if (fields.isActive !== undefined) updateData.isActive = fields.isActive;
    if (fields.name !== undefined) updateData.name = fields.name;
    if (fields.category !== undefined) updateData.category = fields.category;
    if (fields.subCategory !== undefined) updateData.subCategory = fields.subCategory;
    if (fields.cuisine !== undefined) updateData.cuisine = fields.cuisine;
    if (fields.brand !== undefined) updateData.brand = fields.brand;
    if (fields.caloriesPer100g !== undefined) updateData.caloriesPer100g = fields.caloriesPer100g;
    if (fields.protein !== undefined) updateData.protein = fields.protein;
    if (fields.carbohydrates !== undefined) updateData.carbohydrates = fields.carbohydrates;
    if (fields.fat !== undefined) updateData.fat = fields.fat;
    if (fields.fiber !== undefined) updateData.fiber = fields.fiber;
    if (fields.sugar !== undefined) updateData.sugar = fields.sugar;
    if (fields.sodium !== undefined) updateData.sodium = fields.sodium;
    if (fields.defaultServingSize !== undefined) updateData.defaultServingSize = fields.defaultServingSize;
    if (fields.defaultServingUnit !== undefined) updateData.defaultServingUnit = fields.defaultServingUnit;
    if (fields.servingWeightGrams !== undefined) updateData.servingWeightGrams = fields.servingWeightGrams;
    if (fields.servingUnits !== undefined) updateData.servingUnits = fields.servingUnits;
    if (fields.dataSource !== undefined) updateData.dataSource = fields.dataSource;

    const updated = await withDbRetry(() =>
      prisma.foodItem.update({
        where: { id },
        data: updateData,
      })
    );

    return NextResponse.json({
      success: true,
      message: "Food item updated successfully.",
      food: updated,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update food item", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userRole = (session?.user as any)?.role;

    if (!session || userRole !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Super Admin access required." },
        { status: 403 }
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

    const parsed = adminFoodCreateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Name, category, and valid nutrition values are required.",
        },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const created = await withDbRetry(() =>
      prisma.foodItem.create({
        data: {
          name: d.name,
          category: d.category,
          subCategory: d.subCategory || null,
          cuisine: d.cuisine || null,
          brand: d.brand || null,
          caloriesPer100g: d.caloriesPer100g,
          protein: d.protein,
          carbohydrates: d.carbohydrates,
          fat: d.fat,
          fiber: d.fiber,
          sugar: d.sugar,
          sodium: d.sodium,
          saturatedFat: d.saturatedFat,
          defaultServingSize: d.defaultServingSize,
          defaultServingUnit: d.defaultServingUnit,
          servingWeightGrams: d.servingWeightGrams,
          servingUnits: (d.servingUnits as any) ?? null,
          dataSource: d.dataSource || "Admin Verified Recipe",
          isVerified: true,
          isCustom: false,
          isActive: true,
        },
      })
    );

    return NextResponse.json({
      success: true,
      message: "Verified food item created successfully.",
      food: created,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to create food item", 500);
  }
}
