import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkDistributedRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeErrorResponse } from "@/lib/api-security";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);

  // Rate limiting: Max 20 coupon validations per IP per 5 minutes to prevent dictionary attacks
  const rateLimit = await checkDistributedRateLimit({
    key: `coupon_validate:${clientIp}`,
    maxRequests: 20,
    windowMs: 5 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many coupon validation requests. Please wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString(),
        },
      }
    );
  }

  try {
    const { code, subtotal } = await request.json();
    if (!code || typeof code !== "string" || code.trim().length === 0) {
      return NextResponse.json({ success: false, error: "Coupon code required" }, { status: 400 });
    }

    const cleanCode = code.toUpperCase().trim();
    if (cleanCode.length > 30) {
      return NextResponse.json({ success: false, error: "Invalid coupon code format" }, { status: 400 });
    }

    const coupon = await prisma.coupon.findUnique({
      where: { code: cleanCode, isActive: true },
    });

    if (!coupon) {
      return NextResponse.json({ success: false, error: "Invalid or expired coupon code" }, { status: 404 });
    }

    // Security: Enforce user ownership if coupon is user-specific (e.g. FuelPoints redemption)
    if (coupon.userId) {
      const session = await getServerSession(authOptions);
      const sessionUserId = (session?.user as any)?.id;
      if (!sessionUserId || coupon.userId !== sessionUserId) {
        return NextResponse.json(
          { success: false, error: "This reward coupon belongs to another account." },
          { status: 403 }
        );
      }
    }

    // Security: Enforce expiry and single-use / usage limit
    if (coupon.validUntil && new Date(coupon.validUntil) < new Date()) {
      return NextResponse.json(
        { success: false, error: "This coupon code has expired." },
        { status: 400 }
      );
    }

    if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
      return NextResponse.json(
        { success: false, error: "This coupon code has already been redeemed." },
        { status: 400 }
      );
    }

    const validSubtotal = typeof subtotal === "number" && !isNaN(subtotal) ? subtotal : 0;
    if (validSubtotal < coupon.minOrderAmount) {
      return NextResponse.json(
        { success: false, error: `Minimum order amount for this coupon is ₹${coupon.minOrderAmount}` },
        { status: 400 }
      );
    }

    let discount = 0;
    if (coupon.discountType === "PERCENTAGE") {
      const calculated = (validSubtotal * coupon.discountValue) / 100;
      discount = coupon.maxDiscount ? Math.min(calculated, coupon.maxDiscount) : calculated;
    } else {
      discount = Math.min(coupon.discountValue, validSubtotal);
    }

    return NextResponse.json({
      success: true,
      coupon: {
        code: coupon.code,
        discount,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
      },
    });
  } catch (error: any) {
    return safeErrorResponse(error, "Failed to validate coupon", 500);
  }
}
