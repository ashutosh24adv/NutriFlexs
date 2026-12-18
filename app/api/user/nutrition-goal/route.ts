import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { safeErrorResponse } from "@/lib/api-security";
import {
  getUserNutritionGoal,
  updateUserWeight,
  updateUserCustomGoal,
  isValidTimeZone,
  isValidDateKey,
} from "@/services/nutrition-goal.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: true, user: null, data: null },
        { status: 200 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email.toLowerCase().trim() },
      select: { id: true },
    });

    if (!user) {
      return NextResponse.json(
        { success: true, user: null, data: null },
        { status: 200 }
      );
    }

    const { searchParams } = new URL(req.url);
    const timeZoneParam = searchParams.get("timeZone");
    const timeZone = timeZoneParam || "Asia/Kolkata";
    if (timeZoneParam && !isValidTimeZone(timeZoneParam)) {
      return NextResponse.json(
        { success: false, error: "Invalid timeZone parameter." },
        { status: 400 }
      );
    }
    const dateStr = searchParams.get("date") || undefined;
    if (dateStr && !isValidDateKey(dateStr)) {
      return NextResponse.json(
        { success: false, error: "Invalid date parameter. Expected YYYY-MM-DD." },
        { status: 400 }
      );
    }

    const nutritionData = await getUserNutritionGoal(user.id, timeZone, dateStr);

    return NextResponse.json({
      success: true,
      data: nutritionData,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to fetch nutrition goal", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email.toLowerCase().trim() },
      select: { id: true },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 }
      );
    }

    const body = await req.json();
    const { action, weightKg, customDailyProteinGoal, proteinGoal, timeZone } = body;

    if (action === "set_weight" || typeof weightKg === "number" || (typeof weightKg === "string" && !isNaN(Number(weightKg)))) {
      const numWeight = Number(weightKg);
      if (!Number.isFinite(numWeight) || numWeight <= 0 || numWeight > 500) {
        return NextResponse.json(
          { success: false, error: "Please enter a valid positive weight in kg." },
          { status: 400 }
        );
      }
      await updateUserWeight(user.id, numWeight);
    } else if (
      action === "set_goal" ||
      typeof customDailyProteinGoal === "number" ||
      typeof proteinGoal === "number" ||
      (typeof customDailyProteinGoal === "string" && !isNaN(Number(customDailyProteinGoal))) ||
      (typeof proteinGoal === "string" && !isNaN(Number(proteinGoal)))
    ) {
      const targetGoal = Number(customDailyProteinGoal ?? proteinGoal);
      if (!Number.isFinite(targetGoal) || targetGoal <= 0 || targetGoal > 600) {
        return NextResponse.json(
          { success: false, error: "Please enter a valid positive daily protein target in grams." },
          { status: 400 }
        );
      }
      await updateUserCustomGoal(user.id, targetGoal);
    } else {
      return NextResponse.json(
        { success: false, error: "Invalid action or payload. Specify weightKg or customDailyProteinGoal." },
        { status: 400 }
      );
    }

    const safeTz =
      typeof timeZone === "string" && isValidTimeZone(timeZone)
        ? timeZone
        : "Asia/Kolkata";
    const updatedData = await getUserNutritionGoal(user.id, safeTz);

    return NextResponse.json({
      success: true,
      data: updatedData,
      message: "Nutrition goal updated successfully",
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update nutrition goal", 500);
  }
}
