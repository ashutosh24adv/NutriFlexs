import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { OrderStatus, PaymentStatus } from "@/types/enums";
import { createRazorpayOrder } from "@/lib/razorpay";
import { syncCompletedOrderToNutritionDiary } from "@/services/nutrition.service";
import { calculateFoodOrderPassDiscount } from "@/services/subscription-entitlement.service";

export interface CreateOrderParams {
  userId: string;
  outletId: string;
  items: Array<{ productId: string; quantity: number }>;
  couponCode?: string;
  trainerReferralCode?: string;
  isVegetarian?: boolean;
}

export async function createOrder(params: CreateOrderParams) {
  const { userId, outletId, items, couponCode, trainerReferralCode, isVegetarian } = params;

  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Order must contain at least one item");
  }

  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 50) {
      throw new Error("Invalid item quantity; must be a positive integer (1-50)");
    }
  }

  // 1. Fetch user & outlet validation
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("User not found");

  const outlet = await prisma.outlet.findUnique({ where: { id: outletId } });
  if (!outlet) throw new Error("Outlet not found");
  if (!outlet.isAvailable) throw new Error("Selected kiosk outlet is currently unavailable.");

  // 2. Fetch products and calculate prices & macros server-side
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, isAvailable: true },
  });

  if (products.length !== productIds.length) {
    throw new Error("One or more selected products are unavailable or invalid.");
  }

  // Server-side strict dietary check
  const activeVegetarianMode = isVegetarian !== undefined ? isVegetarian : Boolean(user.isVegetarian);
  if (activeVegetarianMode) {
    const hasNonVegProduct = products.some((p) => !p.isVeg);
    if (hasNonVegProduct) {
      throw new Error("One or more items are not available in Vegetarian Mode.");
    }
  }

  let subtotal = 0;
  let totalProtein = 0;
  let totalCalories = 0;
  const orderItemsData: Array<{
    productId: string;
    quantity: number;
    priceAtPurchase: number;
    productJson: string;
  }> = [];

  for (const item of items) {
    const dbProduct = products.find((p) => p.id === item.productId)!;
    const itemSubtotal = dbProduct.price * item.quantity;

    subtotal += itemSubtotal;
    totalProtein += dbProduct.protein * item.quantity;
    totalCalories += dbProduct.calories * item.quantity;

    orderItemsData.push({
      productId: dbProduct.id,
      quantity: item.quantity,
      priceAtPurchase: dbProduct.price,
      productJson: JSON.stringify({
        name: dbProduct.name,
        price: dbProduct.price,
        protein: dbProduct.protein,
        calories: dbProduct.calories,
        imageUrl: dbProduct.imageUrl,
      }),
    });
  }

  let discount = 0;
  let couponId: string | undefined = undefined;
  let couponUsageLimit: number | null = null;
  let trainerId: string | undefined = undefined;

  // 3. Server-side coupon discount calculation with strict ownership, expiry & single-use checks
  if (couponCode) {
    const coupon = await prisma.coupon.findUnique({
      where: { code: couponCode.toUpperCase().trim(), isActive: true },
    });

    const now = new Date();
    const isOwnerValid = !coupon?.userId || coupon.userId === userId;
    const isNotExpired = !coupon?.validUntil || new Date(coupon.validUntil) >= now;
    const isUnderLimit =
      coupon?.usageLimit === null ||
      coupon?.usageLimit === undefined ||
      coupon.usageCount < coupon.usageLimit;

    if (
      coupon &&
      isOwnerValid &&
      isNotExpired &&
      isUnderLimit &&
      subtotal >= coupon.minOrderAmount
    ) {
      couponId = coupon.id;
      couponUsageLimit = coupon.usageLimit;
      if (coupon.discountType === "PERCENTAGE") {
        const calculatedDiscount = (subtotal * coupon.discountValue) / 100;
        discount = coupon.maxDiscount
          ? Math.min(calculatedDiscount, coupon.maxDiscount)
          : calculatedDiscount;
      } else {
        discount = Math.min(coupon.discountValue, subtotal);
      }
    }
  }

  // 4. Server-side Trainer referral discount (10% off, self-referral blocked)
  if (trainerReferralCode) {
    const trainer = await prisma.trainer.findUnique({
      where: { referralCode: trainerReferralCode.toUpperCase().trim() },
    });

    if (trainer && trainer.userId !== userId) {
      trainerId = trainer.id;
      const referralDiscount = Math.round(((subtotal * 10) / 100) * 100) / 100;
      discount = Math.max(discount, referralDiscount);
    }
  }

  // 4b. Member Pass Exclusive Food Discount (FOOD_PASS or ALL_ACCESS_PASS)
  const passDiscount = await calculateFoodOrderPassDiscount(userId, subtotal);
  if (passDiscount.discountAmount > 0) {
    discount = Math.max(discount, passDiscount.discountAmount);
  }

  const finalAmount = Math.max(0, subtotal - discount);
  const orderId = crypto.randomUUID();
  const orderNumber = `NF-${crypto.randomInt(1000, 10000)}-${crypto
    .randomBytes(2)
    .toString("hex")
    .toUpperCase()}`;

  // 5. Create Razorpay Payment order
  const rzpOrder = await createRazorpayOrder(finalAmount, orderId, {
    purpose: "ORDER",
    orderId,
    userId,
  });

  // 6. Atomically increment coupon usage (enforcing usageLimit), create Order & Payment
  const { order, payment } = await prisma.$transaction(async (tx) => {
    if (couponId) {
      const couponUpdated = await tx.coupon.updateMany({
        where: {
          id: couponId,
          isActive: true,
          OR: [
            { usageLimit: null },
            ...(couponUsageLimit !== null ? [{ usageCount: { lt: couponUsageLimit } }] : []),
          ],
        },
        data: { usageCount: { increment: 1 } },
      });

      if (couponUpdated.count === 0) {
        throw new Error("Coupon usage limit reached or coupon is no longer active.");
      }
    }

    const createdOrder = await tx.order.create({
      data: {
        id: orderId,
        orderNumber,
        userId,
        outletId,
        status: OrderStatus.ORDER_PLACED,
        subtotal,
        discount,
        totalAmount: finalAmount,
        totalProtein,
        totalCalories,
        paymentStatus: PaymentStatus.PENDING,
        trainerId,
        couponId,
        estimatedPrepMinutes: 5,
        items: {
          create: orderItemsData,
        },
      },
      include: {
        items: {
          include: {
            product: true,
          },
        },
        outlet: {
          include: {
            gym: true,
          },
        },
      },
    });

    if (couponId) {
      await tx.rewardRedemption.updateMany({
        where: { couponId, userId, status: "ACTIVE" },
        data: { status: "USED", usedAt: new Date(), orderId: createdOrder.id },
      });
    }

    const createdPayment = await tx.payment.create({
      data: {
        orderId: createdOrder.id,
        razorpayOrderId: rzpOrder.id,
        amount: finalAmount,
        status: PaymentStatus.PENDING,
        method: "RAZORPAY",
      },
    });

    // Clear customer's persistent DB cart atomically upon order creation
    const userCart = await tx.cart.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (userCart) {
      await tx.cartItem.deleteMany({ where: { cartId: userCart.id } });
      await tx.cart.update({
        where: { id: userCart.id },
        data: { couponCode: null, trainerCode: null },
      });
    }

    return { order: createdOrder, payment: createdPayment };
  });

  return {
    order,
    payment,
    razorpay: rzpOrder,
  };
}

const safeUserSelect = {
  select: {
    id: true,
    name: true,
    email: true,
    phone: true,
    role: true,
  },
};

export async function updateOrderStatus(orderId: string, status: OrderStatus) {
  const updatedOrder = await prisma.order.update({
    where: { id: orderId },
    data: { status },
    include: {
      items: {
        include: { product: true },
      },
      user: safeUserSelect,
      outlet: true,
    },
  });

  // Automatically record nutrition diary entries when order reaches COMPLETED status
  if (status === OrderStatus.COMPLETED) {
    try {
      await syncCompletedOrderToNutritionDiary(orderId);
    } catch (err) {
      console.error("Non-fatal: Failed to sync completed order to customer nutrition diary:", err);
    }
  }

  return updatedOrder;
}

export async function getOrderById(orderId: string) {
  return await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: {
        include: {
          product: true,
        },
      },
      outlet: {
        include: {
          gym: true,
        },
      },
      payment: true,
      user: safeUserSelect,
    },
  });
}

export async function getUserOrders(userId: string) {
  return await prisma.order.findMany({
    where: { userId },
    include: {
      items: {
        include: {
          product: true,
        },
      },
      outlet: {
        include: { gym: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getKitchenOrders(outletId?: string) {
  const where: any = {};
  if (outletId) where.outletId = outletId;

  return await prisma.order.findMany({
    where,
    include: {
      items: {
        include: { product: true },
      },
      user: safeUserSelect,
      outlet: { include: { gym: true } },
      payment: true,
    },
    orderBy: { createdAt: "asc" },
  });
}
