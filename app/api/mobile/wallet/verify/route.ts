import { recordWalletChange } from "@/lib/wallet-ledger";
import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { getRazorpayClient, verifyRazorpaySignature } from "@/lib/razorpay";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

/**
 * POST /api/mobile/wallet/verify
 * Authenticated via Bearer JWT.
 * Verifies razorpay_order_id, razorpay_payment_id, razorpay_signature using HMAC-SHA256 (RAZORPAY_KEY_SECRET),
 * fetches authoritative Razorpay order & payment records from Razorpay API,
 * atomically prevents replay, and credits user.passBalance in Neon Postgres.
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

    const body = await req.json().catch(() => ({}));

    const razorpayOrderId = body.razorpay_order_id || body.razorpayOrderId;
    const razorpayPaymentId = body.razorpay_payment_id || body.razorpayPaymentId;
    const razorpaySignature = body.razorpay_signature || body.razorpaySignature;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        {
          success: false,
          error: "razorpay_order_id, razorpay_payment_id, and razorpay_signature are required",
        },
        { status: 400 }
      );
    }

    // 1. Verify HMAC-SHA256 payment signature
    const isValid = verifyRazorpaySignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    );

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: "Invalid payment signature" },
        { status: 400 }
      );
    }

    // 2. Fetch authoritative Razorpay order & payment (fail closed if not configured)
    let client;
    try {
      client = getRazorpayClient();
    } catch {
      return NextResponse.json(
        { success: false, error: "Payment verification is not configured on this server" },
        { status: 503 }
      );
    }

    const [rzpOrder, rzpPayment] = await Promise.all([
      client.orders.fetch(razorpayOrderId),
      client.payments.fetch(razorpayPaymentId),
    ]).catch((err) => {
      console.error("[Wallet Verify] Razorpay API fetch failed:", err);
      return [null, null] as const;
    });

    if (!rzpOrder || !rzpPayment) {
      return NextResponse.json(
        { success: false, error: "Unable to verify Razorpay order and payment details" },
        { status: 400 }
      );
    }

    // 3. Validate order ownership, purpose, currency, paid status, and captured payment
    if (!rzpOrder.notes?.userId || rzpOrder.notes.userId !== authUser.id) {
      return NextResponse.json(
        { success: false, error: "Forbidden: Razorpay order does not belong to this user" },
        { status: 403 }
      );
    }

    if (rzpOrder.notes?.purpose && rzpOrder.notes.purpose !== "WALLET_TOPUP") {
      return NextResponse.json(
        { success: false, error: "Invalid Razorpay order purpose for wallet top-up" },
        { status: 400 }
      );
    }

    if (rzpOrder.currency !== "INR" || rzpPayment.currency !== "INR") {
      return NextResponse.json(
        { success: false, error: "Invalid currency; only INR is supported" },
        { status: 400 }
      );
    }

    const expectedPaise = Math.round(Number(rzpOrder.amount) || 0);
    const orderPaidPaise = Math.round(Number(rzpOrder.amount_paid) || 0);
    const paymentPaise = Math.round(Number(rzpPayment.amount) || 0);

    if (
      rzpOrder.status !== "paid" ||
      expectedPaise <= 0 ||
      orderPaidPaise < expectedPaise
    ) {
      return NextResponse.json(
        { success: false, error: "Order has not been paid in full on Razorpay" },
        { status: 400 }
      );
    }

    if (
      rzpPayment.order_id !== razorpayOrderId ||
      rzpPayment.status !== "captured" ||
      paymentPaise < expectedPaise
    ) {
      return NextResponse.json(
        { success: false, error: "Payment has not been captured for this Razorpay order" },
        { status: 400 }
      );
    }

    const topupAmount = expectedPaise / 100;
    if (!Number.isFinite(topupAmount) || topupAmount < 100 || topupAmount > 10000) {
      return NextResponse.json(
        { success: false, error: "Valid top-up amount between ₹100 and ₹10,000 is required" },
        { status: 400 }
      );
    }

    // 4. Atomically prevent replay attacks & credit user passBalance in Neon Postgres
    const runCreditTx = async () =>
      withDbRetry(() =>
        prisma.$transaction(async (tx) => {
          const alreadyProcessed = await tx.subscriptionAuditLog.findFirst({
            where: {
              targetType: "WALLET_TOPUP",
              targetId: razorpayPaymentId,
            },
            select: { id: true },
          });

          if (alreadyProcessed) {
            const existingUser = await tx.user.findUniqueOrThrow({
              where: { id: authUser.id },
              select: { id: true, name: true, email: true, passBalance: true },
            });
            return { user: existingUser, replayed: true };
          }

          await tx.subscriptionAuditLog.create({
            data: {
              id: `wallet_topup:${razorpayPaymentId}`,
              action: "WALLET_TOPUP_VERIFIED",
              performedBy: authUser.id,
              targetType: "WALLET_TOPUP",
              targetId: razorpayPaymentId,
              details: JSON.stringify({ razorpayOrderId, topupAmount }),
            },
          });

          const creditedUser = await tx.user.update({
            where: { id: authUser.id },
            data: {
              passBalance: {
                increment: topupAmount,
              },
            },
            select: {
              id: true,
              name: true,
              email: true,
              passBalance: true,
            },
          });

          await recordWalletChange(tx, {
            userId: authUser.id,
            type: "TOPUP",
            referenceId: razorpayPaymentId,
            amount: topupAmount,
          });
          return { user: creditedUser, replayed: false };
        })
      );

    let txResult: {
      user: { id: string; name: string; email: string; passBalance: number };
      replayed: boolean;
    };

    try {
      txResult = await runCreditTx();
    } catch (txErr: any) {
      if (txErr?.code === "P2002") {
        const existingUser = await prisma.user.findUniqueOrThrow({
          where: { id: authUser.id },
          select: { id: true, name: true, email: true, passBalance: true },
        });
        txResult = { user: existingUser, replayed: true };
      } else {
        throw txErr;
      }
    }

    const updatedUser = txResult.user;

    return NextResponse.json({
      success: true,
      walletBalance: updatedUser.passBalance,
      passBalance: updatedUser.passBalance,
      creditedAmount: txResult.replayed ? 0 : topupAmount,
      message: txResult.replayed
        ? "Payment already processed"
        : `Wallet successfully credited with ₹${topupAmount}`,
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        passBalance: updatedUser.passBalance,
      },
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to verify wallet payment", 500);
  }
}
