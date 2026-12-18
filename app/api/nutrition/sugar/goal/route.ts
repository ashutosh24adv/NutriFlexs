import { NextRequest, NextResponse } from "next/server";
import { resolveAuthUser } from "@/lib/rewards-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { updateSugarGoalSchema } from "@/lib/validations/nutrition.schema";
import { getNutritionGoals, updateSugarGoal } from "@/services/nutrition.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const authUser = await resolveAuthUser(req);
    const userId = authUser?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }

    const goals = await getNutritionGoals(userId);
    return NextResponse.json({
      success: true,
      sugarTarget: goals?.sugarTarget ?? 35,
      addedSugarTarget: goals?.addedSugarTarget ?? 25,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to load sugar goals", 500);
  }
}

export async function POST(req: NextRequest) {
  return handleUpdate(req);
}

export async function PUT(req: NextRequest) {
  return handleUpdate(req);
}

async function handleUpdate(req: NextRequest) {
  try {
    const authUser = await resolveAuthUser(req);
    const userId = authUser?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, error: "Invalid request payload" },
        { status: 400 }
      );
    }

    const parsed = updateSugarGoalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.errors[0]?.message || "Invalid sugar goals" },
        { status: 400 }
      );
    }

    const result = await updateSugarGoal(
      userId,
      parsed.data.sugarTarget,
      parsed.data.addedSugarTarget
    );

    return NextResponse.json({
      success: true,
      sugarTarget: result.sugarTarget,
      addedSugarTarget: result.addedSugarTarget,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update sugar goals", 500);
  }
}
