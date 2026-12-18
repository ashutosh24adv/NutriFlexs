import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorResponse } from "@/lib/api-security";
import { validateReferralSchema } from "@/lib/validations/cart.schema";
import { validateTrainerReferralServerSide } from "@/services/cart.service";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);

  const rateLimit = await checkDistributedRateLimit({
    key: `referral_validate:${clientIp}`,
    maxRequests: 20,
    windowMs: 5 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many referral validation requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
        },
      }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = validateReferralSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Referral code is required" },
        { status: 400 }
      );
    }

    const session = await getServerSession(authOptions);
    const sessionUserId = (session?.user as { id?: string } | undefined)?.id ?? null;

    const result = await validateTrainerReferralServerSide({
      code: parsed.data.code,
      userId: sessionUserId,
      subtotal: parsed.data.orderAmount ?? 0,
    });

    if (!result.valid) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      trainer: result.trainer,
      discount: result.trainer.discount,
    });
  } catch (err) {
    return safeErrorResponse(err, "Failed to validate trainer referral code", 500);
  }
}
