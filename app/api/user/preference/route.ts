import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { prisma, withDbRetry } from "@/lib/prisma";
import { safeErrorResponse } from "@/lib/api-security";

const preferenceUpdateSchema = z
  .object({
    isVegetarian: z.boolean().optional(),
    primaryNutritionGoal: z.string().trim().min(1).max(64).nullable().optional(),
  })
  .refine(
    (d) => d.isVegetarian !== undefined || d.primaryNutritionGoal !== undefined,
    { message: "At least one preference field must be provided." }
  );

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({
        success: true,
        isVegetarian: false,
        primaryNutritionGoal: null,
        hasCompletedNutritionOnboarding: false,
      });
    }

    const userEmail = session.user.email.toLowerCase().trim();
    const user = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { email: userEmail },
        select: {
          isVegetarian: true,
          primaryNutritionGoal: true,
          hasCompletedNutritionOnboarding: true,
        },
      })
    );

    return NextResponse.json({
      success: true,
      isVegetarian: Boolean(user?.isVegetarian),
      primaryNutritionGoal: user?.primaryNutritionGoal || null,
      hasCompletedNutritionOnboarding: Boolean(user?.hasCompletedNutritionOnboarding),
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load dietary preferences.", 500);
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json(
      { success: false, error: "Authentication required to update dietary preferences." },
      { status: 401 }
    );
  }

  try {
    const userEmail = session.user.email.toLowerCase().trim();
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const parsed = preferenceUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid preference payload.",
        },
        { status: 400 }
      );
    }

    const updateData: { isVegetarian?: boolean; primaryNutritionGoal?: string | null } = {};
    if (parsed.data.isVegetarian !== undefined) {
      updateData.isVegetarian = parsed.data.isVegetarian;
    }
    if (parsed.data.primaryNutritionGoal !== undefined) {
      updateData.primaryNutritionGoal = parsed.data.primaryNutritionGoal;
    }

    const updatedUser = await withDbRetry(() =>
      prisma.user.update({
        where: { email: userEmail },
        data: updateData,
        select: {
          id: true,
          email: true,
          isVegetarian: true,
          primaryNutritionGoal: true,
          hasCompletedNutritionOnboarding: true,
        },
      })
    );

    return NextResponse.json({
      success: true,
      isVegetarian: updatedUser.isVegetarian,
      primaryNutritionGoal: updatedUser.primaryNutritionGoal,
      hasCompletedNutritionOnboarding: updatedUser.hasCompletedNutritionOnboarding,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update dietary preference.", 500);
  }
}
