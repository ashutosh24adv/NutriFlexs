import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { OrderStatus, PaymentStatus } from "@/types/enums";
import { awardPurchaseFuelPoints } from "@/services/rewards.service";
import { calculateFoodOrderPassDiscount } from "@/services/subscription-entitlement.service";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

/**
 * POST /api/mobile/orders/wallet-checkout
 * Authenticated via Bearer JWT.
 * In a Prisma transaction:
 * - Verifies user has sufficient passBalance
 * - Deducts walletUsed from passBalance atomically
 * - Atomically increments coupon usageCount respecting usageLimit
 * - Creates confirmed Order with items and paymentMethod WALLET
 * - Awards FuelPoints safely (non-fatal, idempotent)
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
    const {
      items = [],
      outletId: requestedOutletId,
      couponCode,
    } = body;

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return NextResponse.json(
        { success: false, error: "Order must contain between 1 and 50 items" },
        { status: 400 }
      );
    }

    for (const item of items) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof item.quantity !== "number" ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0 ||
        item.quantity > 50
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid item quantity; must be a positive integer (1-50)",
          },
          { status: 400 }
        );
      }
    }

    // 1. Resolve outlet
    let outlet =
      typeof requestedOutletId === "string" && requestedOutletId.trim()
        ? await prisma.outlet.findUnique({ where: { id: requestedOutletId.trim() } })
        : null;

    if (!outlet) {
      outlet = await prisma.outlet.findFirst({
        where: { isAvailable: true },
      });
    }

    if (!outlet) {
      outlet = await prisma.outlet.findFirst();
    }

    if (!outlet) {
      return NextResponse.json(
        { success: false, error: "No available outlet found" },
        { status: 400 }
      );
    }

    // 2. Resolve products & calculate totals strictly server-side
    const requestedIds = Array.from(
      new Set(
        items
          .map((i: any) => i.productId || i.id)
          .filter((id: any): id is string => typeof id === "string" && id.trim().length > 0)
      )
    );
    const requestedNames = Array.from(
      new Set(
        items
          .map((i: any) => (typeof i.name === "string" ? i.name.trim() : ""))
          .filter(Boolean)
      )
    );

    const dbProducts = await prisma.product.findMany({
      where: {
        isAvailable: true,
        OR: [
          ...(requestedIds.length > 0 ? [{ id: { in: requestedIds } }] : []),
          ...requestedNames.map((name) => ({
            name: { equals: name, mode: "insensitive" as const },
          })),
        ],
      },
    });

    let subtotal = 0;
    let totalProtein = 0;
    let totalCalories = 0;
    const orderItemsCreate: any[] = [];

    for (const item of items) {
      const product = dbProducts.find(
        (p) =>
          (item.productId && p.id === item.productId) ||
          (item.id && p.id === item.id) ||
          (typeof item.name === "string" &&
            p.name.toLowerCase() === item.name.trim().toLowerCase())
      );

      if (!product) {
        return NextResponse.json(
          { success: false, error: "One or more selected products are unavailable" },
          { status: 400 }
        );
      }

      const qty = item.quantity as number;
      // Always use authoritative server-side Product.price
      const itemPrice = product.price;
      subtotal += itemPrice * qty;
      totalProtein += (product.protein || 0) * qty;
      totalCalories += (product.calories || 0) * qty;

      orderItemsCreate.push({
        productId: product.id,
        quantity: qty,
        priceAtPurchase: itemPrice,
        productJson: JSON.stringify({
          name: product.name,
          price: itemPrice,
          protein: product.protein,
          calories: product.calories,
          imageUrl: product.imageUrl,
        }),
      });
    }

    subtotal = Math.round(subtotal * 100) / 100;

    // Validate optional coupon strictly server-side & apply Pass discount (non-stacking max)
    let couponId: string | null = null;
    let couponUsageLimit: number | null = null;
    let couponDiscount = 0;
    if (couponCode !== undefined && couponCode !== null && String(couponCode).trim() !== "") {
      const dbCoupon = await prisma.coupon.findUnique({
        where: { code: String(couponCode).toUpperCase().trim() },
      });
      if (
        !dbCoupon ||
        !dbCoupon.isActive ||
        (dbCoupon.validUntil && new Date() > new Date(dbCoupon.validUntil)) ||
        (dbCoupon.usageLimit !== null && dbCoupon.usageCount >= dbCoupon.usageLimit) ||
        (dbCoupon.userId && dbCoupon.userId !== authUser.id) ||
        subtotal < dbCoupon.minOrderAmount
      ) {
        return NextResponse.json(
          { success: false, error: "Invalid, expired, or ineligible coupon code" },
          { status: 400 }
        );
      }
      couponId = dbCoupon.id;
      couponUsageLimit = dbCoupon.usageLimit;
      if (dbCoupon.discountType === "PERCENTAGE") {
        const calculated = Math.round((subtotal * dbCoupon.discountValue) / 100);
        couponDiscount =
          dbCoupon.maxDiscount !== null && dbCoupon.maxDiscount !== undefined
            ? Math.min(calculated, dbCoupon.maxDiscount)
            : calculated;
      } else {
        couponDiscount = Math.min(dbCoupon.discountValue, subtotal);
      }
    }

    const passRes = await calculateFoodOrderPassDiscount(authUser.id, subtotal);
    const passDiscount = passRes?.discountAmount || 0;
    let discount = Math.max(couponDiscount, passDiscount);
    discount = Math.min(subtotal, Math.max(0, Math.round(discount * 100) / 100));
    const finalAmount = Math.max(0, Math.round((subtotal - discount) * 100) / 100);
    const walletUsed = finalAmount;

    const orderNumber = `NF-${crypto.randomInt(1000, 10000)}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    // 3. In an atomic Prisma transaction: verify & deduct balance conditionally and enforce coupon usage limit
    const { updatedUser, order } = await prisma.$transaction(async (tx) => {
      if (walletUsed > 0) {
        const debit = await tx.user.updateMany({
          where: {
            id: authUser.id,
            passBalance: { gte: walletUsed },
          },
          data: {
            passBalance: { decrement: walletUsed },
          },
        });

        if (debit.count === 0) {
          const freshUser = await tx.user.findUnique({
            where: { id: authUser.id },
            select: { passBalance: true },
          });
          const currentBalance = freshUser?.passBalance || 0;
          const err: any = new Error(
            `Insufficient wallet balance. You have ₹${currentBalance.toFixed(
              2
            )}, but order requires ₹${walletUsed.toFixed(2)}.`
          );
          err.code = "INSUFFICIENT_BALANCE";
          err.currentBalance = currentBalance;
          err.requiredAmount = walletUsed;
          throw err;
        }
      }

      if (couponId) {
        const couponUpdate = await tx.coupon.updateMany({
          where: {
            id: couponId,
            isActive: true,
            ...(couponUsageLimit !== null
              ? { usageCount: { lt: couponUsageLimit } }
              : { usageLimit: null }),
          },
          data: { usageCount: { increment: 1 } },
        });
        if (couponUpdate.count === 0) {
          const err: any = new Error("Coupon usage limit reached or coupon is no longer active");
          err.code = "COUPON_LIMIT_REACHED";
          throw err;
        }
      }

      const updatedUser = await tx.user.findUniqueOrThrow({
        where: { id: authUser.id },
        select: {
          id: true,
          passBalance: true,
        },
      });

      // Create confirmed Order
      const order = await tx.order.create({
        data: {
          orderNumber,
          userId: authUser.id,
          outletId: outlet.id,
          status: OrderStatus.CONFIRMED,
          paymentStatus: PaymentStatus.PAID,
          paymentMethod: "WALLET",
          subtotal: subtotal || finalAmount,
          discount,
          totalAmount: finalAmount,
          totalProtein,
          totalCalories,
          couponId,
          estimatedPrepMinutes: 5,
          items: {
            create: orderItemsCreate,
          },
          payment: {
            create: {
              amount: finalAmount,
              status: PaymentStatus.PAID,
              method: "WALLET",
              razorpayPaymentId: `wallet_pay_${crypto.randomUUID()}`,
              razorpayOrderId: null,
              razorpaySignature: "wallet_verified",
            },
          },
        },
        include: {
          items: true,
          outlet: true,
          payment: true,
        },
      });

      if (couponId) {
        await tx.rewardRedemption.updateMany({
          where: { couponId, userId: authUser.id, status: "ACTIVE" },
          data: { status: "USED", usedAt: new Date(), orderId: order.id },
        });
      }

      return { updatedUser, order };
    });

    // Non-fatal FuelPoints award (idempotent on ORDER_EARN:${order.id})
    try {
      await awardPurchaseFuelPoints(order.id);
    } catch (fpErr) {
      console.error("[FuelPoints] Non-fatal wallet checkout reward error:", fpErr);
    }

    return NextResponse.json({
      success: true,
      order,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentMethod: "WALLET",
      walletBalance: updatedUser.passBalance,
      passBalance: updatedUser.passBalance,
      walletUsed,
      discount,
      couponDiscount,
      passDiscount,
      message: "Order confirmed and paid with wallet balance",
    });
  } catch (error: any) {
    if (error?.code === "INSUFFICIENT_BALANCE") {
      return NextResponse.json(
        {
          success: false,
          error: error.message,
          walletBalance: error.currentBalance,
          passBalance: error.currentBalance,
          requiredAmount: error.requiredAmount,
        },
        { status: 400 }
      );
    }
    if (error?.code === "COUPON_LIMIT_REACHED") {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 }
      );
    }
    return safeErrorResponse(error, "Failed to process wallet checkout", 500);
  }
}
