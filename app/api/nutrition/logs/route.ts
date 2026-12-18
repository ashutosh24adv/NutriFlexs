import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/api-security";
import { addFoodLogSchema } from "@/lib/validations/nutrition.schema";
import { addFoodLog } from "@/services/nutrition.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as any)?.id;
    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Authentication required to log food" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const parsed = addFoodLogSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.errors[0]?.message || "Invalid input data" },
        { status: 400 }
      );
    }

    const result = await addFoodLog(userId, parsed.data);
    return NextResponse.json({
      success: true,
      log: result.log,
      possibleDuplicate: result.possibleDuplicate,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to add food log entry", 500);
  }
}

