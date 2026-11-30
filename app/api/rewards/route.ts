import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { safeErrorResponse } from "@/lib/api-security";
import {
  getCustomerFuelPointsBalance,
  getCustomerRewardsDashboard,
  getCustomerRewardTransactionsPage,
} from "@/services/rewards.service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
};

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user as { id?: string; role?: string } | undefined;
    if (!sessionUser?.id) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401, headers: PRIVATE_HEADERS }
      );
    }

    const role = (sessionUser.role || "CUSTOMER").toUpperCase();
    if (role !== "CUSTOMER") {
      return NextResponse.json(
        { success: false, error: "FuelPoints rewards are available for customer accounts only." },
        { status: 403, headers: PRIVATE_HEADERS }
      );
    }

    const { searchParams } = new URL(request.url);
    const summary = searchParams.get("summary");
    const section = searchParams.get("section");

    if (summary === "balance") {
      const account = await getCustomerFuelPointsBalance(sessionUser.id);
      return NextResponse.json(
        { success: true, data: { account } },
        { headers: PRIVATE_HEADERS }
      );
    }

    if (section === "history") {
      const cursor = searchParams.get("cursor") || undefined;
      const rawLimit = Number(searchParams.get("limit") || 15);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 15;
      const page = await getCustomerRewardTransactionsPage(sessionUser.id, cursor, limit);
      return NextResponse.json(
        { success: true, data: page },
        { headers: PRIVATE_HEADERS }
      );
    }

    const dashboard = await getCustomerRewardsDashboard(sessionUser.id);
    return NextResponse.json(
      { success: true, data: dashboard },
      { headers: PRIVATE_HEADERS }
    );
  } catch (err) {
    return safeErrorResponse(err, "Failed to load FuelPoints dashboard", 500);
  }
}
