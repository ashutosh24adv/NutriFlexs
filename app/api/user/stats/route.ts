import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getCustomerHomeStats } from "@/services/home.service";
import { safeErrorResponse } from "@/lib/api-security";
import {
  isValidTimeZone,
  isValidDateKey,
} from "@/services/nutrition-goal.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user as { id?: string; email?: string } | undefined;
    if (!sessionUser?.email && !sessionUser?.id) {
      return NextResponse.json(
        { success: true, user: null, diarySummary: null },
        { headers: { "Cache-Control": "private, no-store, max-age=0" } }
      );
    }

    const { searchParams } = new URL(req.url);
    const timeZoneParam = searchParams.get("timeZone");
    const timeZone = timeZoneParam || "Asia/Kolkata";
    if (timeZoneParam && !isValidTimeZone(timeZoneParam)) {
      return NextResponse.json(
        { success: false, error: "Invalid timeZone parameter." },
        { status: 400, headers: { "Cache-Control": "private, no-store, max-age=0" } }
      );
    }

    const dateStr = searchParams.get("date") || undefined;
    if (dateStr && !isValidDateKey(dateStr)) {
      return NextResponse.json(
        { success: false, error: "Invalid date parameter. Expected YYYY-MM-DD." },
        { status: 400, headers: { "Cache-Control": "private, no-store, max-age=0" } }
      );
    }

    const payload = await getCustomerHomeStats({
      userId: sessionUser.id,
      email: sessionUser.email,
      timeZone,
      dateStr,
    });

    if (!payload) {
      return NextResponse.json(
        { success: true, user: null, diarySummary: null },
        { headers: { "Cache-Control": "private, no-store, max-age=0" } }
      );
    }

    return NextResponse.json(
      {
        success: true,
        user: payload.user,
        diarySummary: payload.diarySummary,
      },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  } catch (error: unknown) {
    return safeErrorResponse(error, "Unable to load your dashboard stats right now.", 503);
  }
}

