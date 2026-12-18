import { NextResponse } from "next/server";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorResponse } from "@/lib/api-security";
import { resolveRewardsAuthUser } from "@/lib/rewards-auth";
import { performDailyCheckIn } from "@/services/rewards.service";

export async function POST(request: Request) {
  try {
    const authUser = await resolveRewardsAuthUser(request);
    if (!authUser?.id) {
      return NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
    }

    if (authUser.role !== "CUSTOMER") {
      return NextResponse.json(
        { success: false, error: "FuelPoints check-in is available for customer accounts only." },
        { status: 403 }
      );
    }

    const clientIp = getClientIp(request);
    const rateLimit = await checkDistributedRateLimit({
      key: `rewards_checkin:${authUser.id}:${clientIp}`,
      maxRequests: 10,
      windowMs: 60 * 1000,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many check-in attempts. Please wait a moment." },
        {
          status: 429,
          headers: {
            "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
          },
        }
      );
    }

    const result = await performDailyCheckIn(authUser.id);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to complete daily check-in";
    if (message.includes("disabled")) {
      return NextResponse.json({ success: false, error: message }, { status: 400 });
    }
    return safeErrorResponse(err, "Failed to complete daily check-in", 500);
  }
}
