import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getCustomerHomeStats } from "@/services/home.service";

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
    const timeZone = searchParams.get("timeZone") || "Asia/Kolkata";
    const dateStr = searchParams.get("date") || undefined;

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
  } catch (error) {
    console.error("[API /api/user/stats] Error fetching user stats:", error);
    return NextResponse.json(
      { success: false, error: "Unable to load your dashboard stats right now." },
      { status: 503, headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  }
}

