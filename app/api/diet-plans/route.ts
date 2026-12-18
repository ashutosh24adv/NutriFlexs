import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getActiveDietPlanForCustomer,
  getAllDietPlansForCustomer,
  saveDietPlan,
} from "@/services/dietitian.service";
import { ConsultationStatus, MealType } from "@prisma/client";
import { z } from "zod";

const mealSchema = z.object({
  mealType: z.nativeEnum(MealType),
  foodName: z.string().min(1, "Food name is required"),
  foodItemId: z.string().optional(),
  productId: z.string().optional(),
  servingSize: z.string().default("1 serving"),
  quantity: z.number().default(1),
  unit: z.string().default("serving"),
  calories: z.number().nonnegative(),
  protein: z.number().nonnegative(),
  carbohydrates: z.number().nonnegative(),
  fat: z.number().nonnegative(),
  dietitianTip: z.string().optional(),
});

const dietPlanSchema = z.object({
  consultationId: z.string().optional(),
  customerId: z.string().min(1, "Customer ID is required"),
  title: z.string().min(3, "Plan title is required"),
  dailyCalorieTarget: z.number().positive(),
  proteinTargetGrams: z.number().positive(),
  carbsTargetGrams: z.number().positive(),
  fatsTargetGrams: z.number().positive(),
  notes: z.string().optional(),
  foodsToLimit: z.string().optional(),
  weeklyReviewNotes: z.string().optional(),
  meals: z.array(mealSchema).min(1, "At least one meal must be included in the diet plan"),
});

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: "Authentication required to view diet plans." },
      { status: 401 }
    );
  }

  const sessionEmail = session.user.email?.toLowerCase().trim();
  const sessionUserId = (session.user as any).id as string | undefined;
  const dbUser = (sessionEmail || sessionUserId)
    ? await prisma.user.findUnique({
        where: sessionEmail ? { email: sessionEmail } : { id: sessionUserId },
        select: { id: true, role: true },
      })
    : null;

  if (!dbUser) {
    return NextResponse.json(
      { success: false, error: "User profile not found." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const requestedCustomerId = searchParams.get("customerId")?.trim();
  const targetCustomerId = requestedCustomerId || dbUser.id;

  // Enforce role & ownership authorization
  if (dbUser.role !== "ADMIN" && targetCustomerId !== dbUser.id) {
    if (dbUser.role === "DIETITIAN") {
      const profile = await prisma.dietitianProfile.findUnique({
        where: { userId: dbUser.id },
        select: { id: true },
      });
      const hasConsultation = profile
        ? await prisma.consultation.findFirst({
            where: {
              dietitianId: profile.id,
              customerId: targetCustomerId,
              status: { notIn: [ConsultationStatus.CANCELLED, ConsultationStatus.REJECTED] },
            },
            select: { id: true },
          })
        : null;

      if (!hasConsultation) {
        return NextResponse.json(
          { success: false, error: "Forbidden: You can only view diet plans for your consultation clients." },
          { status: 403 }
        );
      }
    } else {
      return NextResponse.json(
        { success: false, error: "Forbidden: You can only view your own diet plans." },
        { status: 403 }
      );
    }
  }

  try {
    const activePlan = await getActiveDietPlanForCustomer(targetCustomerId);
    const allPlans = await getAllDietPlansForCustomer(targetCustomerId);

    return NextResponse.json({
      success: true,
      activePlan,
      allPlans,
    });
  } catch (error: any) {
    console.error("[API /api/diet-plans GET] Error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load diet plans." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: "Authentication required." },
      { status: 401 }
    );
  }

  const sessionEmail = session.user.email?.toLowerCase().trim();
  const sessionUserId = (session.user as any).id as string | undefined;
  const dbUser = (sessionEmail || sessionUserId)
    ? await prisma.user.findUnique({
        where: sessionEmail ? { email: sessionEmail } : { id: sessionUserId },
        select: { id: true, role: true },
      })
    : null;

  if (!dbUser) {
    return NextResponse.json(
      { success: false, error: "User profile not found." },
      { status: 401 }
    );
  }

  if (dbUser.role !== "DIETITIAN" && dbUser.role !== "ADMIN") {
    return NextResponse.json(
      { success: false, error: "Forbidden: Only registered Dietitians or Admins can author personalized diet plans." },
      { status: 403 }
    );
  }

  try {
    const json = await req.json();
    const parsed = dietPlanSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.errors.map((e) => e.message).join(", "),
        },
        { status: 400 }
      );
    }

    const plan = await saveDietPlan({
      dietitianUserId: dbUser.id,
      userRole: dbUser.role,
      ...parsed.data,
    });

    return NextResponse.json({
      success: true,
      plan,
    });
  } catch (error: any) {
    console.error("[API /api/diet-plans POST] Error:", error);
    const msg = error?.message || "Failed to create diet plan.";
    const status =
      msg.startsWith("Forbidden") || msg.startsWith("Unauthorized") ? 403 : 400;
    return NextResponse.json(
      { success: false, error: msg },
      { status }
    );
  }
}
