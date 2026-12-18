import { NextRequest, NextResponse } from "next/server";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { resolveCoupon } from "@/lib/coupons";

export const dynamic = "force-dynamic";

/**
 * POST /api/mobile/coupons/validate
 * Validates coupon against built-in promo codes (WELCOME10, FIT50) or DB table Coupon.
 * Returns { valid: true, code, discountAmount, message, finalTotal } or clean error response.
 */
export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);

  // Rate limiting: Max 20 coupon validations per IP per 5 minutes to prevent brute-force guessing
  const rateLimit = await checkDistributedRateLimit({
    key: `mobile_coupon_validate:${clientIp}`,
    maxRequests: 20,
    windowMs: 5 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { valid: false, error: "Too many coupon validation requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
        },
      }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const rawCode = body.code;
    const cartTotalRaw =
      body.cartTotal !== undefined
        ? body.cartTotal
        : body.subtotal !== undefined
        ? body.subtotal
        : body.total;

    if (!rawCode || typeof rawCode !== "string" || !rawCode.trim()) {
      return NextResponse.json(
        { valid: false, error: "Coupon code is required" },
        { status: 400 }
      );
    }

    const cartTotal =
      typeof cartTotalRaw === "number" && Number.isFinite(cartTotalRaw)
        ? Math.max(0, cartTotalRaw)
        : 0;

    const resolution = await resolveCoupon({
      code: rawCode,
      subtotal: cartTotal,
      resolveUserId: async () => {
        const authUser = await getMobileAuthUser(req);
        return authUser?.id ?? null;
      },
    });

    if (!resolution.valid) {
      return NextResponse.json(
        {
          valid: false,
          ...(resolution.code ? { code: resolution.code } : {}),
          error: resolution.error,
        },
        { status: resolution.status }
      );
    }

    return NextResponse.json({
      valid: true,
      code: resolution.code,
      discountAmount: resolution.discountAmount,
      finalTotal: resolution.finalTotal,
      message: resolution.message,
      coupon: resolution.coupon,
    });
  } catch (error: any) {
    console.error("[Mobile Coupon Validate Error]:", error);
    return NextResponse.json(
      { valid: false, error: "Failed to validate coupon" },
      { status: 500 }
    );
  }
}
