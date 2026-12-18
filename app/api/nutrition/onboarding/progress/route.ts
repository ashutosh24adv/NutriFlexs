import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import {
  saveOnboardingProgress,
  validateOnboardingData,
} from "@/services/nutrition-onboarding.service";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

const onboardingProgressSchema = z.object({
  step: z.coerce.number().int().min(1).max(40).optional().default(1),
  data: z.record(z.unknown()).optional().default({}),
});

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const parsed = onboardingProgressSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid onboarding progress payload" },
        { status: 400 }
      );
    }

    const validation = validateOnboardingData(parsed.data.data as any);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.errors.join("; ") },
        { status: 400 }
      );
    }

    const updatedUser = await saveOnboardingProgress(
      userId,
      parsed.data.step,
      parsed.data.data as any
    );

    return NextResponse.json({
      success: true,
      currentStep: updatedUser.nutritionOnboardingStep,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to save onboarding progress", 500);
  }
}

