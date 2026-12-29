import { recordWalletChange } from "@/lib/wallet-ledger";
import { prisma } from "@/lib/prisma";
import { PaymentStatus, OrderStatus } from "@/types/enums";
import { verifyRazorpaySignature } from "@/lib/razorpay";
import { processTrainerReferralOnPaymentSuccess } from "./referral.service";
import { awardPurchaseFuelPoints } from "./rewards.service";

class AlreadyPaidError extends Error {
  constructor() {
    super("Payment already verified and completed");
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

export async function verifyAndCompletePayment(params: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  walletUsed?: number; // Deprecated & ignored: always derived from server-stored order metadata
}) {
  const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = params;

  if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    throw new Error("Missing required payment verification parameters.");
  }

  // 1. Fetch existing order and payment state
  const existingOrder = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          passBalance: true,
        },
      },
      trainer: true,
      payment: true,
    },
  });

  if (!existingOrder) {
    throw new Error("Order not found");
  }

  const walletUsed = resolveServerWalletUsed(
    existingOrder.paymentMethod,
    existingOrder.payment?.method
  );

  // 2. Anti-replay & Idempotency: If already marked PAID, return existing state safely
  if (existingOrder.paymentStatus === PaymentStatus.PAID) {
    const freshUser = await prisma.user.findUnique({
      where: { id: existingOrder.userId },
      select: { passBalance: true },
    });
    return {
      order: existingOrder,
      payment: existingOrder.payment,
      walletBalance: freshUser?.passBalance ?? 0,
      passBalance: freshUser?.passBalance ?? 0,
      walletUsed,
    };
  }

  // 3. Cross-order replay protection: razorpayOrderId MUST match the order's stored payment.razorpayOrderId
  if (
    !existingOrder.payment?.razorpayOrderId ||
    razorpayOrderId !== existingOrder.payment.razorpayOrderId
  ) {
    throw new Error("Razorpay order ID mismatch for this order");
  }

  // 4. Cryptographic signature verification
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
    throw new Error("Invalid payment signature verification");
  }

  // 5. Atomic transaction to transition payment & order ONCE, then deduct walletUsed conditionally
  let txResult: {
    alreadyPaid: boolean;
    updatedPayment: any;
    updatedOrder: any;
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
          updatedPayment: null,
          updatedOrder: null,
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

      if (existingOrder.couponId && existingOrder.payment?.method === "RAZORPAY_DEFERRED_COUPON") {
        const couponId = existingOrder.couponId;
        const coupon = await tx.coupon.findUnique({ where: { id: couponId } });
        if (!coupon) throw new Error("Coupon unavailable during payment reconciliation");
        const claimed = await tx.coupon.updateMany({
          where: {
            id: couponId, isActive: true, usageLimit: coupon.usageLimit,
            ...(coupon.usageLimit === null ? {} : { usageCount: { lt: coupon.usageLimit } }),
          },
          data: { usageCount: { increment: 1 } },
        });
        if (!claimed.count) throw new Error("Coupon unavailable during payment reconciliation");
        await tx.rewardRedemption.updateMany({
          where: { couponId, userId: existingOrder.userId, status: "ACTIVE" },
          data: { status: "USED", usedAt: new Date(), orderId },
        });
      }

      let updatedUser: { id: string; passBalance: number } | null = null;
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
          throw new Error("Insufficient wallet balance to complete partial wallet payment");
        }
        await recordWalletChange(tx, {
          userId: existingOrder.userId,
          type: "ORDER_DEBIT",
          referenceId: existingOrder.id,
          amount: walletUsed,
        });
      }

      updatedUser = await tx.user.findUnique({
        where: { id: existingOrder.userId },
        select: { id: true, passBalance: true },
      });

      const updatedPayment = await tx.payment.findUnique({
        where: { orderId },
      });

      const updatedOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              passBalance: true,
            },
          },
          trainer: true,
        },
      });

      return {
        alreadyPaid: false,
        updatedPayment,
        updatedOrder,
        updatedUser,
      };
    });
  } catch (err) {
    if (err instanceof AlreadyPaidError) {
      txResult = {
        alreadyPaid: true,
        updatedPayment: null,
        updatedOrder: null,
        updatedUser: null,
      };
    } else {
      throw err;
    }
  }

  if (txResult.alreadyPaid) {
    const [freshOrder, freshPayment, freshUser] = await Promise.all([
      prisma.order.findUnique({
        where: { id: orderId },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              passBalance: true,
            },
          },
          trainer: true,
        },
      }),
      prisma.payment.findUnique({ where: { orderId } }),
      prisma.user.findUnique({
        where: { id: existingOrder.userId },
        select: { passBalance: true },
      }),
    ]);

    return {
      order: freshOrder ?? existingOrder,
      payment: freshPayment ?? existingOrder.payment,
      walletBalance: freshUser?.passBalance ?? 0,
      passBalance: freshUser?.passBalance ?? 0,
      walletUsed,
    };
  }

  const { updatedPayment, updatedOrder, updatedUser } = txResult;

  // 6. Process referral reward idempotently (only once upon first payment transition)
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

  // 7. Award FuelPoints for eligible paid order (idempotent, 1 FP per ₹10)
  try {
    await awardPurchaseFuelPoints(orderId);
  } catch (fpErr) {
    console.error("[FuelPoints] Non-fatal purchase reward error:", fpErr);
  }

  return {
    order: updatedOrder,
    payment: updatedPayment,
    walletBalance: updatedUser?.passBalance ?? 0,
    passBalance: updatedUser?.passBalance ?? 0,
    walletUsed,
  };
}
