import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma, withDbRetry } from "@/lib/prisma";
import { OrderStatus, PaymentStatus } from "@/types/enums";
import { createRazorpayOrder } from "@/lib/razorpay";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { getUserOrders } from "@/services/order.service";
import { calculateFoodOrderPassDiscount } from "@/services/subscription-entitlement.service";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

/**
 * GET /api/mobile/orders
 * Returns orders for the authenticated mobile user.
 */
export async function GET(request: Request) {
  try {
    const authUser = await getMobileAuthUser(request);
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const orders = await getUserOrders(authUser.id);
    return NextResponse.json({ success: true, orders });
  } catch (error: any) {
    return safeErrorResponse(error, "Failed to fetch orders", 500);
  }
}

/**
 * POST /api/mobile/orders
 * Creates an order with support for walletUsed (partial wallet payment) and Razorpay.
 * All product prices, coupon discounts, and totals are strictly computed server-side.
 */
export async function POST(request: Request) {
  try {
    const authUser = await getMobileAuthUser(request);
    if (!authUser) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const user = await withDbRetry(() =>
      prisma.user.findUnique({ where: { id: authUser.id } })
    );

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const {
      items = [],
      outletId: requestedOutletId,
      couponCode,
      walletUsed: inputWalletUsed,
      walletAmountUsed,
    } = body;

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return NextResponse.json(
        { success: false, error: "Order must contain between 1 and 50 items" },
        { status: 400 }
      );
    }

    // 1. Validate item quantities before DB lookups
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

    // 2. Validate raw wallet amount
    const rawWalletUsed =
      typeof inputWalletUsed === "number"
        ? inputWalletUsed
        : typeof walletAmountUsed === "number"
        ? walletAmountUsed
        : 0;

    if (!Number.isFinite(rawWalletUsed) || rawWalletUsed < 0) {
      return NextResponse.json(
        { success: false, error: "Invalid wallet amount" },
        { status: 400 }
      );
    }

    // 3. Resolve outlet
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

    // 4. Resolve products strictly from DB (no fallback, no client-supplied pricing)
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
    const orderItemsCreate: Array<{
      productId: string;
      quantity: number;
      priceAtPurchase: number;
      productJson: string;
    }> = [];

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
          {
            success: false,
            error: "One or more selected products are unavailable or invalid",
          },
          { status: 400 }
        );
      }

      const qty = item.quantity as number;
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

    // 5. Validate optional coupon strictly server-side & apply Pass discount (non-stacking max)
    let couponId: string | null = null;
    let couponUsageLimit: number | null = null;
    let couponDiscount = 0;

    if (couponCode !== undefined && couponCode !== null && String(couponCode).trim() !== "") {
      const cleanCode = String(couponCode).toUpperCase().trim();
      const dbCoupon = await prisma.coupon.findUnique({
        where: { code: cleanCode },
      });

      const now = new Date();
      if (
        !dbCoupon ||
        !dbCoupon.isActive ||
        (dbCoupon.validUntil && now > new Date(dbCoupon.validUntil)) ||
        (dbCoupon.usageLimit !== null && dbCoupon.usageCount >= dbCoupon.usageLimit) ||
        (dbCoupon.userId && dbCoupon.userId !== user.id) ||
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

    const passRes = await calculateFoodOrderPassDiscount(user.id, subtotal);
    const passDiscount = passRes?.discountAmount || 0;
    let discount = Math.max(couponDiscount, passDiscount);
    discount = Math.min(subtotal, Math.max(0, Math.round(discount * 100) / 100));
    const totalBill = Math.max(0, Math.round((subtotal - discount) * 100) / 100);

    // Cap partial wallet at totalBill and validate user balance
    const walletUsed = Math.min(totalBill, Math.round(rawWalletUsed * 100) / 100);

    if (walletUsed > 0) {
      const currentBalance = user.passBalance || 0;
      if (walletUsed > currentBalance) {
        return NextResponse.json(
          {
            success: false,
            error: `Insufficient wallet balance. You have ₹${currentBalance.toFixed(
              2
            )}, but selected ₹${walletUsed.toFixed(2)} from wallet.`,
            walletBalance: currentBalance,
          },
          { status: 400 }
        );
      }
    }

    const finalPayable = Math.max(
      0,
      Math.round((totalBill - walletUsed) * 100) / 100
    );

    if (finalPayable <= 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            totalBill > 0
              ? "Full wallet coverage must use wallet checkout"
              : "Zero-payable orders must use wallet checkout",
        },
        { status: 400 }
      );
    }

    const orderId = crypto.randomUUID();
    const orderNumber = `NF-${crypto.randomInt(1000, 10000)}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;
    const paymentMethod =
      walletUsed > 0 ? `PARTIAL_WALLET:${walletUsed}` : "RAZORPAY";

    // 6. Initialize Razorpay order for server-computed finalPayable
    const razorpayOrder = await createRazorpayOrder(finalPayable, orderId, {
      purpose: "ORDER",
      orderId,
      userId: user.id,
      walletUsed,
      finalPayable,
    });
    const keyId = razorpayOrder.keyId || process.env.RAZORPAY_KEY_ID || "";

    // 7. Atomically increment coupon usageCount (if any) and create Order + Payment in transaction
    const { order, payment } = await prisma.$transaction(async (tx) => {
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

      const createdOrder = await tx.order.create({
        data: {
          id: orderId,
          orderNumber,
          userId: user.id,
          outletId: outlet.id,
          status: OrderStatus.ORDER_PLACED,
          subtotal,
          discount,
          totalAmount: finalPayable,
          totalProtein,
          totalCalories,
          paymentStatus: PaymentStatus.PENDING,
          paymentMethod,
          couponId,
          estimatedPrepMinutes: 5,
          items: {
            create: orderItemsCreate,
          },
        },
        include: {
          items: true,
          outlet: true,
        },
      });

      if (couponId) {
        await tx.rewardRedemption.updateMany({
          where: { couponId, userId: user.id, status: "ACTIVE" },
          data: { status: "USED", usedAt: new Date(), orderId: createdOrder.id },
        });
      }

      const createdPayment = await tx.payment.create({
        data: {
          orderId: createdOrder.id,
          razorpayOrderId: razorpayOrder.id,
          amount: finalPayable,
          status: PaymentStatus.PENDING,
          method: walletUsed > 0 ? `RAZORPAY_WALLET:${walletUsed}` : "RAZORPAY",
        },
      });

      return { order: createdOrder, payment: createdPayment };
    });

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      razorpayOrderId: razorpayOrder.id,
      keyId,
      key: keyId,
      amount: razorpayOrder.amount,
      amountInPaise: razorpayOrder.amount,
      currency: "INR",
      finalPayable,
      walletUsed,
      discount,
      couponDiscount,
      passDiscount,
      order,
      payment,
    });
  } catch (error: any) {
    if (error?.code === "COUPON_LIMIT_REACHED") {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 }
      );
    }
    return safeErrorResponse(error, "Failed to create order", 500);
  }
}
