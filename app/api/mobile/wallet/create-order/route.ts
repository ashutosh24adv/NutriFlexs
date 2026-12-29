import { NextRequest, NextResponse } from "next/server";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { getRazorpayClient } from "@/lib/razorpay";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

/**
 * POST /api/mobile/wallet/create-order
 * Authenticated via Bearer JWT.
 * Validates top-up amount (₹100 to ₹10,000).
 * Generates Razorpay order (amount * 100 paise, INR).
 * Returns { orderId, amount, currency, keyId }.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const limit = await checkDistributedRateLimit({
      key: "wallet-create:" + authUser.id, maxRequests: 10, windowMs: 60000,
    });
    if (!limit.allowed) return NextResponse.json({ success: false, error: "Try again shortly" }, { status: 429 });

    const body = await req.json().catch(() => ({}));
    let amountInINR = 0;

    if (typeof body.amount === "number") {
      amountInINR = body.amount;
    } else if (typeof body.amountInINR === "number") {
      amountInINR = body.amountInINR;
    } else if (typeof body.amountInPaise === "number") {
      amountInINR = body.amountInPaise / 100;
    } else if (typeof body.amount === "string" && !isNaN(parseFloat(body.amount))) {
      amountInINR = parseFloat(body.amount);
    }

    // Validate amount: strictly finite ₹100 to ₹10,000
    if (
      !Number.isFinite(amountInINR) ||
      amountInINR < 100 ||
      amountInINR > 10000
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Top-up amount must be between ₹100 and ₹10,000",
        },
        { status: 400 }
      );
    }

    let client;
    try {
      client = getRazorpayClient();
    } catch {
      return NextResponse.json(
        { success: false, error: "Payment service is not configured on this server" },
        { status: 503 }
      );
    }

    const amountInPaise = Math.round(amountInINR * 100);
    const receipt = `topup_${authUser.id.slice(0, 8)}_${Date.now()}`;

    const razorpayOrder = await client.orders.create({
      amount: amountInPaise,
      currency: "INR",
      receipt,
      notes: {
        userId: authUser.id,
        purpose: "WALLET_TOPUP",
      },
    });

    const keyId = razorpayOrder.keyId || client.keyId || process.env.RAZORPAY_KEY_ID || "";

    return NextResponse.json({
      success: true,
      orderId: razorpayOrder.id,
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount, // in paise
      amountInINR: amountInPaise / 100,
      currency: "INR",
      keyId,
      key: keyId,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to create wallet top-up order", 500);
  }
}
