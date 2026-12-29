import { recordWalletChange } from "@/lib/wallet-ledger";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  ConsultationStatus,
  OrderStatus,
  PaymentStatus,
  SubscriptionStatus,
} from "@prisma/client";
import { prisma, withDbRetry } from "@/lib/prisma";
import { verifyRazorpayWebhookSignature } from "@/lib/razorpay";
import { safeErrorResponse } from "@/lib/api-security";
import { processTrainerReferralOnPaymentSuccess, activateTrainerReferralOnSubscription } from "@/services/referral.service";
import { awardPurchaseFuelPoints } from "@/services/rewards.service";

export const dynamic = "force-dynamic";

type WebhookPurpose = "ORDER" | "SUBSCRIPTION" | "WALLET_TOPUP" | "CONSULTATION";

function normalizePurpose(raw: unknown): WebhookPurpose | null {
  if (typeof raw !== "string") return null;
  const upper = raw.trim().toUpperCase();
  if (
    upper === "ORDER" ||
    upper === "SUBSCRIPTION" ||
    upper === "WALLET_TOPUP" ||
    upper === "CONSULTATION"
  ) {
    return upper;
  }
  return null;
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

async function inferPurposeFromOrderId(razorpayOrderId: string): Promise<WebhookPurpose | null> {
  const orderPayment = await prisma.payment.findFirst({
    where: { razorpayOrderId },
    select: { id: true },
  });
  if (orderPayment) return "ORDER";

  const subPayment = await prisma.subscriptionPayment.findFirst({
    where: { razorpayOrderId },
    select: { id: true },
  });
  if (subPayment) return "SUBSCRIPTION";

  return null;
}

async function handleOrderCaptured(payment: any, orderEntity?: any): Promise<void> {
  const razorpayOrderId = typeof payment.order_id === "string" ? payment.order_id : "";
  const razorpayPaymentId = typeof payment.id === "string" ? payment.id : "";
  const capturedPaise = Math.round(Number(payment.amount) || 0);
  if (!razorpayOrderId || !razorpayPaymentId || capturedPaise <= 0) return;

  const existingPayment = await prisma.payment.findFirst({
    where: { razorpayOrderId },
    include: {
      order: {
        select: {
          id: true,
          userId: true,
          paymentStatus: true,
          paymentMethod: true,
          trainerId: true,
          couponId: true,
          discount: true,
        },
      },
    },
  });

  if (!existingPayment || !existingPayment.order) {
    console.warn(`[Webhook] ORDER payment.captured ignored — no local Payment for ${razorpayOrderId}`);
    return;
  }

  if (existingPayment.status === PaymentStatus.PAID) {
    return;
  }

  const expectedPaise = Math.round(existingPayment.amount * 100);
  if (capturedPaise < expectedPaise) {
    console.error(
      `[Webhook] Underpaid ORDER rejected: ${razorpayOrderId} captured=${capturedPaise} < expected=${expectedPaise}`
    );
    return;
  }

  const walletUsed = resolveServerWalletUsed(
    existingPayment.order.paymentMethod,
    existingPayment.method
  );

  const txResult = await withDbRetry(() =>
    prisma.$transaction(async (tx) => {
      const paymentClaim = await tx.payment.updateMany({
        where: {
          id: existingPayment.id,
          status: { not: PaymentStatus.PAID },
        },
        data: {
          razorpayPaymentId,
          status: PaymentStatus.PAID,
        },
      });

      if (paymentClaim.count === 0) {
        return { transitioned: false };
      }

      const orderClaim = await tx.order.updateMany({
        where: {
          id: existingPayment.orderId,
          paymentStatus: { not: PaymentStatus.PAID },
        },
        data: {
          paymentStatus: PaymentStatus.PAID,
          status: OrderStatus.CONFIRMED,
        },
      });

      if (orderClaim.count === 0) {
        return { transitioned: false };
      }

      const deferCouponUsage =
        existingPayment.method === "RAZORPAY_DEFERRED_COUPON" ||
        payment?.notes?.deferCouponUsage === "true" ||
        payment?.notes?.deferCouponUsage === true ||
        orderEntity?.notes?.deferCouponUsage === "true" ||
        orderEntity?.notes?.deferCouponUsage === true;

      if (deferCouponUsage && existingPayment.order.couponId) {
        const coupon = await tx.coupon.findUnique({
          where: { id: existingPayment.order.couponId },
        });
        if (!coupon) {
          throw new Error("Coupon is no longer available during webhook reconciliation");
        }
        const couponUpdate = await tx.coupon.updateMany({
          where: {
            id: existingPayment.order.couponId,
            isActive: true,
            ...(coupon.usageLimit !== null && coupon.usageLimit !== undefined
              ? { usageCount: { lt: coupon.usageLimit } }
              : { usageLimit: null }),
          },
          data: { usageCount: { increment: 1 } },
        });
        if (couponUpdate.count === 0) {
          throw new Error("Coupon usage limit reached during webhook reconciliation");
        }
        await tx.rewardRedemption.updateMany({
          where: {
            couponId: existingPayment.order.couponId,
            userId: existingPayment.order.userId,
            status: "ACTIVE",
          },
          data: {
            status: "USED",
            usedAt: new Date(),
            orderId: existingPayment.orderId,
          },
        });
      }

      if (walletUsed > 0) {
        const walletDebit = await tx.user.updateMany({
          where: {
            id: existingPayment.order.userId,
            passBalance: { gte: walletUsed },
          },
          data: {
            passBalance: { decrement: walletUsed },
          },
        });

        if (walletDebit.count === 0) {
          throw new Error("Insufficient wallet balance during webhook order reconciliation");
        }
        await recordWalletChange(tx, {
          userId: existingPayment.order.userId,
          type: "ORDER_DEBIT",
          referenceId: existingPayment.orderId,
          amount: walletUsed,
        });
      }

      return { transitioned: true };
    })
  );

  if (!txResult.transitioned) return;

  if (existingPayment.order.trainerId) {
    try {
      await processTrainerReferralOnPaymentSuccess(
        existingPayment.order.trainerId,
        existingPayment.order.userId,
        existingPayment.order.discount
      );
    } catch (refErr) {
      console.error("[Webhook] Non-fatal referral error:", refErr);
    }
  }

  try {
    await awardPurchaseFuelPoints(existingPayment.orderId);
  } catch (fpErr) {
    console.error("[Webhook] Non-fatal FuelPoints error:", fpErr);
  }
}

async function handleSubscriptionCaptured(payment: any): Promise<void> {
  const razorpayOrderId = typeof payment.order_id === "string" ? payment.order_id : "";
  const razorpayPaymentId = typeof payment.id === "string" ? payment.id : "";
  const capturedPaise = Math.round(Number(payment.amount) || 0);
  if (!razorpayOrderId || !razorpayPaymentId || capturedPaise <= 0) return;

  const subPayment = await prisma.subscriptionPayment.findFirst({
    where: { razorpayOrderId },
    include: { plan: true },
  });

  if (!subPayment) {
    console.warn(`[Webhook] SUBSCRIPTION payment.captured ignored — no local record for ${razorpayOrderId}`);
    return;
  }

  if (subPayment.status === PaymentStatus.PAID) {
    return;
  }

  const expectedPaise = Math.round(subPayment.amount * 100);
  if (capturedPaise < expectedPaise) {
    console.error(
      `[Webhook] Underpaid SUBSCRIPTION rejected: ${razorpayOrderId} captured=${capturedPaise} < expected=${expectedPaise}`
    );
    return;
  }

  let durationDays = subPayment.plan.validityDays || 30;
  try {
    if (subPayment.metadata) {
      const meta = JSON.parse(subPayment.metadata);
      if (typeof meta.durationDays === "number" && meta.durationDays > 0) {
        durationDays = meta.durationDays;
      }
    }
  } catch {}

  const startDate = new Date();
  const endDate = new Date(startDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

  const txResult = await withDbRetry(() =>
    prisma.$transaction(async (tx) => {
      const claimed = await tx.subscriptionPayment.updateMany({
        where: {
          id: subPayment.id,
          status: { not: PaymentStatus.PAID },
        },
        data: {
          status: PaymentStatus.PAID,
          razorpayPaymentId,
        },
      });

      if (claimed.count === 0) {
        return { transitioned: false };
      }

      const existingActiveSub = await tx.subscription.findFirst({
        where: {
          userId: subPayment.userId,
          status: SubscriptionStatus.ACTIVE,
        },
      });

      const newSubscription = await tx.subscription.create({
        data: {
          userId: subPayment.userId,
          planId: subPayment.planId,
          billingPeriod: subPayment.billingPeriod,
          startDate,
          endDate,
          status: SubscriptionStatus.ACTIVE,
          remainingCredits: subPayment.plan.creditsCount || 0,
          aiScansUsed: 0,
          autoRenew: true,
        },
      });

      if (existingActiveSub) {
        const isSwitch = existingActiveSub.planId !== subPayment.planId;
        await tx.subscription.update({
          where: { id: existingActiveSub.id },
          data: {
            status: isSwitch ? SubscriptionStatus.UPGRADED : SubscriptionStatus.EXPIRED,
            upgradedToId: newSubscription.id,
          },
        });

        await tx.subscriptionAuditLog.create({
          data: {
            action: isSwitch ? "SUBSCRIPTION_UPGRADED" : "SUBSCRIPTION_RENEWED",
            performedBy: subPayment.userId,
            targetType: "SUBSCRIPTION",
            targetId: newSubscription.id,
            details: JSON.stringify({
              source: "webhook",
              previousSubId: existingActiveSub.id,
              previousPlanId: existingActiveSub.planId,
              newSubId: newSubscription.id,
              newPlanId: newSubscription.planId,
              billingPeriod: subPayment.billingPeriod,
              amount: subPayment.amount,
            }),
          },
        });
      } else {
        await tx.subscriptionAuditLog.create({
          data: {
            action: "SUBSCRIPTION_CREATED",
            performedBy: subPayment.userId,
            targetType: "SUBSCRIPTION",
            targetId: newSubscription.id,
            details: JSON.stringify({
              source: "webhook",
              newSubId: newSubscription.id,
              planId: newSubscription.planId,
              planName: subPayment.plan.name,
              amount: subPayment.amount,
              billingPeriod: subPayment.billingPeriod,
            }),
          },
        });
      }

      await tx.subscriptionPayment.update({
        where: { id: subPayment.id },
        data: { subscriptionId: newSubscription.id },
      });

      return { transitioned: true };
    })
  );

  if (txResult.transitioned) {
    try {
      await activateTrainerReferralOnSubscription(subPayment.userId);
    } catch (refErr) {
      console.error("[Webhook] Non-fatal subscription referral error:", refErr);
    }
  }
}

async function handleWalletTopupCaptured(payment: any): Promise<void> {
  const notes = payment.notes || {};
  const userId = typeof notes.userId === "string" ? notes.userId.trim() : "";
  const razorpayOrderId = typeof payment.order_id === "string" ? payment.order_id : "";
  const razorpayPaymentId = typeof payment.id === "string" ? payment.id : "";
  const capturedPaise = Math.round(Number(payment.amount) || 0);

  if (!userId || !razorpayPaymentId || capturedPaise <= 0) return;

  const topupAmount = capturedPaise / 100;
  if (!Number.isFinite(topupAmount) || topupAmount < 100 || topupAmount > 10000) {
    console.error(`[Webhook] WALLET_TOPUP amount out of bounds: ₹${topupAmount}`);
    return;
  }

  try {
    await withDbRetry(() =>
      prisma.$transaction(async (tx) => {
        const existing = await tx.subscriptionAuditLog.findFirst({
          where: {
            targetType: "WALLET_TOPUP",
            targetId: razorpayPaymentId,
          },
          select: { id: true },
        });
        if (existing) return;

        await tx.subscriptionAuditLog.create({
          data: {
            id: `wallet_topup:${razorpayPaymentId}`,
            action: "WALLET_TOPUP_VERIFIED",
            performedBy: userId,
            targetType: "WALLET_TOPUP",
            targetId: razorpayPaymentId,
            details: JSON.stringify({
              source: "webhook",
              razorpayOrderId,
              topupAmount,
            }),
          },
        });

        await tx.user.update({
          where: { id: userId },
          data: { passBalance: { increment: topupAmount } },
        });
        await recordWalletChange(tx, {
          userId: userId,
          type: "TOPUP",
          referenceId: razorpayPaymentId,
          amount: topupAmount,
        });
      })
    );
  } catch (err: any) {
    if (err?.code === "P2002") {
      return; // Idempotent replay
    }
    throw err;
  }
}

async function handleConsultationCaptured(payment: any): Promise<void> {
  const notes = payment.notes || {};
  const consultationId =
    typeof notes.consultationId === "string" ? notes.consultationId.trim() : "";
  const userId = typeof notes.userId === "string" ? notes.userId.trim() : "";
  const capturedPaise = Math.round(Number(payment.amount) || 0);

  if (!consultationId || capturedPaise <= 0) return;

  const consultation = await prisma.consultation.findUnique({
    where: { id: consultationId },
    select: { id: true, customerId: true, fee: true, paymentStatus: true },
  });

  if (!consultation) {
    console.warn(`[Webhook] CONSULTATION not found: ${consultationId}`);
    return;
  }
  if (userId && consultation.customerId !== userId) {
    console.error(`[Webhook] CONSULTATION userId mismatch for ${consultationId}`);
    return;
  }
  if (consultation.paymentStatus === PaymentStatus.PAID) {
    return;
  }

  const expectedPaise = Math.round(consultation.fee * 100);
  if (capturedPaise < expectedPaise) {
    console.error(
      `[Webhook] Underpaid CONSULTATION rejected: ${consultationId} captured=${capturedPaise} < expected=${expectedPaise}`
    );
    return;
  }

  await prisma.consultation.updateMany({
    where: {
      id: consultation.id,
      status: ConsultationStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
      OR: [{ razorpayOrderId: null }, { razorpayOrderId: payment.order_id }],
    },
    data: {
      razorpayOrderId: payment.order_id,
      razorpayPaymentId: payment.id,
      paymentStatus: PaymentStatus.PAID,
      status: ConsultationStatus.CONFIRMED,
    },
  });
}

async function handlePaymentCaptured(event: any): Promise<void> {
  const payment = event?.payload?.payment?.entity;
  if (!payment) return;
  if (payment.currency && payment.currency !== "INR") return;
  if (payment.status && payment.status !== "captured") return;

  const orderEntity = event?.payload?.order?.entity;
  const razorpayOrderId = typeof payment.order_id === "string" ? payment.order_id : "";

  let purpose =
    normalizePurpose(payment.notes?.purpose) ||
    normalizePurpose(orderEntity?.notes?.purpose);

  if (!purpose && razorpayOrderId) {
    purpose = await inferPurposeFromOrderId(razorpayOrderId);
  }

  switch (purpose) {
    case "ORDER":
      await handleOrderCaptured(payment, orderEntity);
      break;
    case "SUBSCRIPTION":
      await handleSubscriptionCaptured(payment);
      break;
    case "WALLET_TOPUP":
      await handleWalletTopupCaptured(payment);
      break;
    case "CONSULTATION":
      await handleConsultationCaptured(payment);
      break;
    default:
      console.warn(
        `[Webhook] payment.captured unhandled purpose (${payment.notes?.purpose || "none"}) for order ${razorpayOrderId}`
      );
  }
}

async function handlePaymentFailed(event: any): Promise<void> {
  const payment = event?.payload?.payment?.entity;
  if (!payment) return;

  const razorpayOrderId = typeof payment.order_id === "string" ? payment.order_id : "";
  const orderEntity = event?.payload?.order?.entity;

  let purpose =
    normalizePurpose(payment.notes?.purpose) ||
    normalizePurpose(orderEntity?.notes?.purpose);

  if (!purpose && razorpayOrderId) {
    purpose = await inferPurposeFromOrderId(razorpayOrderId);
  }

  // Never downgrade PAID or REFUNDED records on out-of-order late payment.failed events
  switch (purpose) {
    case "ORDER": {
      if (!razorpayOrderId) return;
      const existing = await prisma.payment.findFirst({
        where: { razorpayOrderId },
        select: { id: true, orderId: true },
      });
      if (!existing) return;

      await prisma.$transaction(async (tx) => {
        await tx.payment.updateMany({
          where: {
            id: existing.id,
            status: { notIn: [PaymentStatus.PAID, PaymentStatus.REFUNDED] },
          },
          data: { status: PaymentStatus.FAILED },
        });
        await tx.order.updateMany({
          where: {
            id: existing.orderId,
            paymentStatus: { notIn: [PaymentStatus.PAID, PaymentStatus.REFUNDED] },
          },
          data: { paymentStatus: PaymentStatus.FAILED },
        });
      });
      break;
    }
    case "SUBSCRIPTION": {
      if (!razorpayOrderId) return;
      await prisma.subscriptionPayment.updateMany({
        where: {
          razorpayOrderId,
          status: { notIn: [PaymentStatus.PAID, PaymentStatus.REFUNDED] },
        },
        data: { status: PaymentStatus.FAILED },
      });
      break;
    }
    case "CONSULTATION": {
      const consultationId =
        typeof payment.notes?.consultationId === "string"
          ? payment.notes.consultationId.trim()
          : "";
      if (!consultationId) return;
      await prisma.consultation.updateMany({
        where: {
          id: consultationId,
          paymentStatus: { notIn: [PaymentStatus.PAID, PaymentStatus.REFUNDED] },
        },
        data: { paymentStatus: PaymentStatus.FAILED },
      });
      break;
    }
    case "WALLET_TOPUP":
      // No pre-created DB wallet ledger row to fail
      break;
    default:
      break;
  }
}

async function handleRefundProcessed(event: any): Promise<void> {
  const refund = event?.payload?.refund?.entity;
  if (!refund || !refund.id || !Number.isSafeInteger(refund.amount) || refund.amount <= 0) return;

  const razorpayPaymentId = typeof refund.payment_id === "string" ? refund.payment_id : "";
  if (!razorpayPaymentId) return;

  const existingOrderPayment = await prisma.payment.findFirst({
    where: { razorpayPaymentId },
    select: { id: true, orderId: true, status: true, amount: true },
  });

  if (existingOrderPayment && existingOrderPayment.status === PaymentStatus.PAID && refund.amount === Math.round(existingOrderPayment.amount * 100)) {
    await prisma.$transaction(async (tx) => {
      const pClaim = await tx.payment.updateMany({
        where: { id: existingOrderPayment.id, status: PaymentStatus.PAID },
        data: { status: PaymentStatus.REFUNDED },
      });
      if (pClaim.count > 0) {
        await tx.order.updateMany({
          where: { id: existingOrderPayment.orderId, paymentStatus: PaymentStatus.PAID },
          data: { paymentStatus: PaymentStatus.REFUNDED },
        });
      }
    });
  }

  const subPayment = await prisma.subscriptionPayment.findFirst({
    where: { razorpayPaymentId },
    select: { id: true, subscriptionId: true, status: true, amount: true },
  });

  if (subPayment && subPayment.status === PaymentStatus.PAID && refund.amount === Math.round(subPayment.amount * 100)) {
    await prisma.$transaction(async (tx) => {
      const sClaim = await tx.subscriptionPayment.updateMany({
        where: { id: subPayment.id, status: PaymentStatus.PAID },
        data: { status: PaymentStatus.REFUNDED },
      });
      if (sClaim.count > 0 && subPayment.subscriptionId) {
        await tx.subscription.updateMany({
          where: {
            id: subPayment.subscriptionId,
            status: SubscriptionStatus.ACTIVE,
          },
          data: {
            status: SubscriptionStatus.CANCELLED,
            autoRenew: false,
            cancelledAt: new Date(),
            cancellationReason: "Payment refunded via Razorpay",
          },
        });
      }
    });
  }

  const topup = await prisma.walletTransaction.findUnique({
    where: { idempotencyKey: "TOPUP:" + razorpayPaymentId },
  });
  if (topup) {
    if (refund.amount > Math.round(topup.amount * 100)) throw new Error("Invalid reversal amount");
    const amount = refund.amount / 100;
    await prisma.$transaction(async tx => {
      const previous = await tx.walletTransaction.findUnique({
        where: { idempotencyKey: "REVERSAL:" + refund.id },
      });
      if (previous) return;
      const debit = await tx.user.updateMany({
        where: { id: topup.userId, passBalance: { gte: amount } },
        data: { passBalance: { decrement: amount } },
      });
      if (!debit.count) throw new Error("Wallet refund requires reconciliation");
      await recordWalletChange(tx, { type: "REVERSAL", referenceId: refund.id, userId: topup.userId, amount });
    });
  }

  const consultationId =
    typeof refund.notes?.consultationId === "string"
      ? refund.notes.consultationId.trim()
      : "";
  if (consultationId) {
    await prisma.consultation.updateMany({
      where: { id: consultationId, razorpayPaymentId, fee: Number(refund.amount) / 100, paymentStatus: PaymentStatus.PAID },
      data: { paymentStatus: PaymentStatus.REFUNDED },
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-razorpay-signature") || "";

    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return NextResponse.json(
        { success: false, error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    let event: any;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    if (!event || typeof event.event !== "string") {
      return NextResponse.json(
        { success: false, error: "Missing webhook event type" },
        { status: 400 }
      );
    }

    const payloadHash = crypto.createHash("sha256").update(rawBody).digest("hex");
    const entityId =
      event.payload?.payment?.entity?.id ||
      event.payload?.refund?.entity?.id ||
      event.payload?.order?.entity?.id ||
      "unknown";
    const headerEventId = request.headers.get("x-razorpay-event-id");
    const eventId =
      (typeof headerEventId === "string" && headerEventId.trim()) ||
      (typeof event.id === "string" && event.id.trim()) ||
      `${event.event}:${entityId}:${payloadHash.slice(0, 16)}`;

    // The unique insert elects a single handler. Reclaim abandoned work after five minutes.
    const started = new Date();
    try {
      await prisma.webhookEvent.create({
        data: { eventId, eventType: event.event, payloadHash, status: "PROCESSING", createdAt: started },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002") throw err;
      const existing = await prisma.webhookEvent.findUnique({ where: { eventId } });
      if (existing?.status === "PROCESSED") {
      return NextResponse.json(
        { success: true, deduplicated: true, message: "Webhook event already processed" },
        { status: 200 }
      );
      }
      const claimed = await prisma.webhookEvent.updateMany({
        where: { eventId, payloadHash, status: "PROCESSING", createdAt: { lt: new Date(started.getTime() - 300000) } },
        data: { createdAt: started },
      });
      if (!claimed.count) return NextResponse.json({ success: false }, { status: 503 });
    }

    switch (event.event) {
      case "payment.captured":
        await handlePaymentCaptured(event);
        break;
      case "payment.failed":
        await handlePaymentFailed(event);
        break;
      case "refund.processed":
        await handleRefundProcessed(event);
        break;
      default:
        break;
  }

    await prisma.webhookEvent.upsert({
      where: { eventId },
      create: { eventId, eventType: event.event, payloadHash, processedAt: new Date() },
      update: { status: "PROCESSED", processedAt: new Date() },
    });

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Webhook processing failed", 500);
  }
}
