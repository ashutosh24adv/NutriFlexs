import { recordWalletChange } from "@/lib/wallet-ledger";
import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { verifyRazorpaySignature } from "@/lib/razorpay";
import { OrderStatus, PaymentStatus } from "@/types/enums";
import { processTrainerReferralOnPaymentSuccess } from "@/services/referral.service";
import { awardPurchaseFuelPoints } from "@/services/rewards.service";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

class AlreadyPaidError extends Error {
  constructor() {
    super("Order already verified and paid");
    this.name = "AlreadyPaidError";
  }
}

function resolveServerWalletUsed(
  paymentMethod: string | null | undefined,
  paymentRecordMethod: string | null | undefined
): number {
  if (paymentMethod?.startsWith("PARTIAL_WALLET:")) {
    const parsed = parseFloat(paymentMethod.replace("PARTIAL_WALLET:", ""));
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  if (paymentRecordMethod?.startsWith("RAZORPAY_WALLET:")) {
    const parsed = parseFloat(paymentRecordMethod.replace("RAZORPAY_WALLET:", ""));
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return 0;
}

/**
 * POST /api/mobile/orders/verify
 * Authenticated via Bearer JWT.
 * Verifies Razorpay payment signature and matching razorpayOrderId for an order.
 * In an atomic Prisma transaction:
 * - Transitions payment & order to PAID/CONFIRMED exactly once (TOCTOU-safe)
 * - Atomically deducts server-stored walletUsed from user.passBalance (gte check)
 * - Awards FuelPoints & processes trainer referral on first transition only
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

    const orderId = body.orderId || body.order_id;
    const razorpayOrderId =
      body.razorpayOrderId || body.razorpay_order_id;
    const razorpayPaymentId =
      body.razorpayPaymentId || body.razorpay_payment_id;
    const razorpaySignature =
      body.razorpaySignature || body.razorpay_signature;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        {
          success: false,
          error:
            "orderId, razorpayOrderId, razorpayPaymentId, and razorpaySignature are required",
        },
        { status: 400 }
      );
    }

    // 1. Fetch existing order and payment state
    const existingOrder = await withDbRetry(() =>
      prisma.order.findUnique({
        where: { id: orderId },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              passBalance: true,
            },
          },
          payment: true,
        },
      })
    );

    if (!existingOrder) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    // Ownership check
    if (existingOrder.userId !== authUser.id && authUser.role !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: "Forbidden: You do not own this order" },
        { status: 403 }
      );
    }

    // Derive walletUsed strictly from server-stored order/payment metadata
    const walletUsed = resolveServerWalletUsed(
      existingOrder.paymentMethod,
      existingOrder.payment?.method
    );

    // Idempotency: If already marked PAID, return existing state safely
    if (existingOrder.paymentStatus === PaymentStatus.PAID) {
      const freshUser = await prisma.user.findUnique({
        where: { id: existingOrder.userId },
        select: { passBalance: true },
      });
      return NextResponse.json({
        success: true,
        order: existingOrder,
        payment: existingOrder.payment,
        walletBalance: freshUser?.passBalance || 0,
        passBalance: freshUser?.passBalance || 0,
        walletUsed,
        message: "Order already verified and paid",
      });
    }

    // Cross-order replay protection: razorpayOrderId MUST match stored payment.razorpayOrderId
    const storedRzpOrderId = existingOrder.payment?.razorpayOrderId;
    if (!storedRzpOrderId) {
      return NextResponse.json(
        { success: false, error: "Order has no associated Razorpay order" },
        { status: 400 }
      );
    }
    if (razorpayOrderId !== storedRzpOrderId) {
      return NextResponse.json(
        { success: false, error: "Razorpay order ID mismatch for this order" },
        { status: 400 }
      );
    }

    // Cryptographic signature verification
    const isValid = verifyRazorpaySignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    );

    if (!isValid) {
      await prisma.payment.updateMany({
        where: { orderId, status: { not: PaymentStatus.PAID } },
        data: { status: PaymentStatus.FAILED },
      });
      return NextResponse.json(
        { success: false, error: "Invalid payment signature" },
        { status: 400 }
      );
    }

    // Atomically claim payment & order transition once, then deduct walletUsed conditionally
    let txResult: {
      alreadyPaid: boolean;
      updatedOrder: any;
      updatedPayment: any;
      updatedUser: { id: string; passBalance: number } | null;
    };

    try {
      txResult = await prisma.$transaction(async (tx) => {
        const paymentClaim = await tx.payment.updateMany({
          where: {
            orderId,
            status: { not: PaymentStatus.PAID },
          },
          data: {
            razorpayPaymentId,
            razorpaySignature,
            status: PaymentStatus.PAID,
          },
        });

        if (paymentClaim.count === 0) {
          return {
            alreadyPaid: true,
            updatedOrder: null,
            updatedPayment: null,
            updatedUser: null,
          };
        }

        const orderClaim = await tx.order.updateMany({
          where: {
            id: orderId,
            paymentStatus: { not: PaymentStatus.PAID },
          },
          data: {
            paymentStatus: PaymentStatus.PAID,
            status: OrderStatus.CONFIRMED,
          },
        });

        if (orderClaim.count === 0) {
          throw new AlreadyPaidError();
        }

        if (existingOrder.couponId) {
          const coupon = await tx.coupon.findUnique({
            where: { id: existingOrder.couponId },
          });
          if (!coupon) {
            const err: any = new Error("Coupon is no longer available");
            err.code = "COUPON_LIMIT_REACHED";
            throw err;
          }
          const couponUpdate = await tx.coupon.updateMany({
            where: {
              id: existingOrder.couponId,
              isActive: true,
              ...(coupon.usageLimit !== null && coupon.usageLimit !== undefined
                ? { usageCount: { lt: coupon.usageLimit } }
                : { usageLimit: null }),
            },
            data: { usageCount: { increment: 1 } },
          });

          if (couponUpdate.count === 0) {
            const err: any = new Error("Coupon usage limit reached or coupon is no longer active");
            err.code = "COUPON_LIMIT_REACHED";
            throw err;
          }

          await tx.rewardRedemption.updateMany({
            where: {
              couponId: existingOrder.couponId,
              userId: existingOrder.userId,
              status: "ACTIVE",
            },
            data: {
              status: "USED",
              usedAt: new Date(),
              orderId: existingOrder.id,
            },
          });
        }

        if (walletUsed > 0) {
          const walletDebit = await tx.user.updateMany({
            where: {
              id: existingOrder.userId,
              passBalance: { gte: walletUsed },
            },
            data: {
              passBalance: {
                decrement: walletUsed,
              },
            },
          });

          if (walletDebit.count === 0) {
            const err: any = new Error(
              "Insufficient wallet balance to complete partial wallet payment"
            );
            err.code = "INSUFFICIENT_BALANCE";
            throw err;
          }
          await recordWalletChange(tx, {
            userId: existingOrder.userId,
            type: "ORDER_DEBIT",
            referenceId: existingOrder.id,
            amount: walletUsed,
          });
        }

        const updatedUser = await tx.user.findUnique({
          where: { id: existingOrder.userId },
          select: { id: true, passBalance: true },
        });

        const updatedPayment = await tx.payment.findUnique({
          where: { orderId },
        });

        const updatedOrder = await tx.order.findUnique({
          where: { id: orderId },
          include: {
            items: true,
            outlet: true,
            payment: true,
          },
        });

        return {
          alreadyPaid: false,
          updatedOrder,
          updatedPayment,
          updatedUser,
        };
      });
    } catch (txErr) {
      if (txErr instanceof AlreadyPaidError) {
        txResult = {
          alreadyPaid: true,
          updatedOrder: null,
          updatedPayment: null,
          updatedUser: null,
        };
      } else {
        throw txErr;
      }
    }

    if (txResult.alreadyPaid) {
      const [freshOrder, freshPayment, freshUser] = await Promise.all([
        prisma.order.findUnique({
          where: { id: orderId },
          include: { items: true, outlet: true, payment: true },
        }),
        prisma.payment.findUnique({ where: { orderId } }),
        prisma.user.findUnique({
          where: { id: existingOrder.userId },
          select: { passBalance: true },
        }),
      ]);

      return NextResponse.json({
        success: true,
        order: freshOrder ?? existingOrder,
        payment: freshPayment ?? existingOrder.payment,
        walletBalance: freshUser?.passBalance ?? 0,
        passBalance: freshUser?.passBalance ?? 0,
        walletUsed,
        message: "Order already verified and paid",
      });
    }

    const { updatedOrder, updatedPayment, updatedUser } = txResult;

    // Non-fatal referral processing (first transition only)
    if (updatedOrder?.trainerId) {
      try {
        await processTrainerReferralOnPaymentSuccess(
          updatedOrder.trainerId,
          updatedOrder.userId,
          updatedOrder.discount
        );
      } catch (referralErr) {
        console.error("[Payment Security] Non-fatal referral processing error:", referralErr);
      }
    }

    // Non-fatal FuelPoints award (first transition only)
    try {
      await awardPurchaseFuelPoints(orderId);
    } catch (fpErr) {
      console.error("[FuelPoints] Non-fatal purchase reward error:", fpErr);
    }

    return NextResponse.json({
      success: true,
      order: updatedOrder,
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.orderNumber,
      payment: updatedPayment,
      walletBalance: updatedUser?.passBalance ?? 0,
      passBalance: updatedUser?.passBalance ?? 0,
      walletUsed,
      message: "Order payment verified and confirmed",
    });
  } catch (error: any) {
    if (error?.code === "INSUFFICIENT_BALANCE" || error?.code === "COUPON_LIMIT_REACHED") {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 }
      );
    }
    return safeErrorResponse(error, "Failed to verify order payment", 500);
  }
}
