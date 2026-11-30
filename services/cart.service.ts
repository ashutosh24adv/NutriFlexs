import { prisma, withDbRetry } from "@/lib/prisma";
import { MAX_CART_ITEM_QUANTITY } from "@/lib/validations/cart.schema";
import { calculateFoodOrderPassDiscount } from "@/services/subscription-entitlement.service";

export const FALLBACK_PRODUCT_IMAGE = "/images/products/grilled-chicken-quinoa-bowl.webp";

export function resolveSafeProductImage(url?: string | null): string {
  if (!url || typeof url !== "string") return FALLBACK_PRODUCT_IMAGE;
  const trimmed = url.trim();
  if (!trimmed) return FALLBACK_PRODUCT_IMAGE;
  if (trimmed.startsWith("/") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return FALLBACK_PRODUCT_IMAGE;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function roundMacro(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export async function validateCouponServerSide(params: {
  code: string;
  userId?: string | null;
  subtotal: number;
}) {
  const normalizedCode = params.code.trim().toUpperCase();
  if (!normalizedCode) {
    return { valid: false as const, error: "Coupon code is required" };
  }

  const coupon = await withDbRetry(() =>
    prisma.coupon.findUnique({
      where: { code: normalizedCode },
    })
  );

  if (!coupon || !coupon.isActive) {
    return { valid: false as const, error: "Invalid or inactive coupon code" };
  }

  if (coupon.userId && coupon.userId !== params.userId) {
    return { valid: false as const, error: "This reward coupon belongs to another account" };
  }

  if (coupon.validUntil && new Date() > new Date(coupon.validUntil)) {
    return { valid: false as const, error: "This coupon has expired" };
  }

  if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
    return { valid: false as const, error: "Coupon usage limit reached" };
  }

  if (params.subtotal < coupon.minOrderAmount) {
    return {
      valid: false as const,
      error: `Minimum order of ₹${coupon.minOrderAmount} required for this coupon`,
    };
  }

  let discount = 0;
  if (coupon.discountType === "PERCENTAGE") {
    const raw = (params.subtotal * coupon.discountValue) / 100;
    discount = coupon.maxDiscount ? Math.min(raw, coupon.maxDiscount) : raw;
  } else {
    discount = Math.min(coupon.discountValue, params.subtotal);
  }

  discount = roundMoney(Math.max(0, discount));

  return {
    valid: true as const,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      minOrderAmount: coupon.minOrderAmount,
      discount,
    },
  };
}

export async function validateTrainerReferralServerSide(params: {
  code: string;
  userId?: string | null;
  subtotal: number;
}) {
  const normalizedCode = params.code.trim().toUpperCase();
  if (!normalizedCode) {
    return { valid: false as const, error: "Trainer referral code is required" };
  }

  const trainer = await withDbRetry(() =>
    prisma.trainer.findUnique({
      where: { referralCode: normalizedCode },
      include: {
        user: {
          select: { id: true, name: true },
        },
      },
    })
  );

  if (!trainer) {
    return { valid: false as const, error: "Trainer referral code not found" };
  }

  if (params.userId && trainer.userId === params.userId) {
    return { valid: false as const, error: "You cannot apply your own trainer referral code" };
  }

  const discount = roundMoney(Math.max(0, (params.subtotal * 10) / 100));

  return {
    valid: true as const,
    trainer: {
      id: trainer.id,
      code: trainer.referralCode,
      trainerName: trainer.user?.name || "NutriFlexs Partner Trainer",
      discountPercent: 10,
      discount,
    },
  };
}

const EMPTY_CART_RESPONSE = {
  items: [],
  totalQuantity: 0,
  nutrition: { totalProtein: 0, totalCalories: 0, totalCarbs: 0, totalFats: 0 },
  pricing: {
    subtotal: 0,
    couponDiscount: 0,
    referralDiscount: 0,
    passDiscount: 0,
    discount: 0,
    discountSource: null as string | null,
    finalAmount: 0,
  },
  appliedCoupon: null,
  appliedTrainer: null,
  outletId: null as string | null,
};

const CART_INCLUDE = {
  items: {
    orderBy: { createdAt: "asc" as const },
    include: {
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          description: true,
          price: true,
          calories: true,
          protein: true,
          carbs: true,
          fats: true,
          imageUrl: true,
          isVeg: true,
          isAvailable: true,
          preparationTimeMinutes: true,
        },
      },
    },
  },
};

async function formatCartResponse(userId: string, cartId: string, preloadedCart?: any) {
  const cart =
    preloadedCart ??
    (await withDbRetry(() =>
      prisma.cart.findUnique({
        where: { id: cartId },
        include: CART_INCLUDE,
      })
    ));

  if (!cart) {
    return EMPTY_CART_RESPONSE;
  }

  let subtotal = 0;
  let totalProtein = 0;
  let totalCalories = 0;
  let totalCarbs = 0;
  let totalFats = 0;
  let totalQuantity = 0;

  const formattedItems = cart.items.map((ci: any) => {
    const qty = Math.min(MAX_CART_ITEM_QUANTITY, Math.max(1, ci.quantity));
    const p = ci.product;
    subtotal += p.price * qty;
    totalProtein += (p.protein || 0) * qty;
    totalCalories += (p.calories || 0) * qty;
    totalCarbs += (p.carbs || 0) * qty;
    totalFats += (p.fats || 0) * qty;
    totalQuantity += qty;

    return {
      product: {
        ...p,
        imageUrl: resolveSafeProductImage(p.imageUrl),
      },
      quantity: qty,
      lineTotal: roundMoney(p.price * qty),
    };
  });

  subtotal = roundMoney(subtotal);

  let appliedCoupon: { code: string; discount: number } | null = null;
  let couponDiscount = 0;
  let appliedTrainer: { code: string; trainerName: string; discount: number } | null = null;
  let referralDiscount = 0;
  let passDiscount = 0;

  if (subtotal > 0) {
    const [couponCheck, trainerCheck, passRes] = await Promise.all([
      cart.couponCode
        ? validateCouponServerSide({ code: cart.couponCode, userId, subtotal })
        : Promise.resolve(null),
      cart.trainerCode
        ? validateTrainerReferralServerSide({ code: cart.trainerCode, userId, subtotal })
        : Promise.resolve(null),
      calculateFoodOrderPassDiscount(userId, subtotal),
    ]);

    if (couponCheck?.valid) {
      appliedCoupon = {
        code: couponCheck.coupon.code,
        discount: couponCheck.coupon.discount,
      };
      couponDiscount = couponCheck.coupon.discount;
    }

    if (trainerCheck?.valid) {
      appliedTrainer = {
        code: trainerCheck.trainer.code,
        trainerName: trainerCheck.trainer.trainerName,
        discount: trainerCheck.trainer.discount,
      };
      referralDiscount = trainerCheck.trainer.discount;
    }

    passDiscount = roundMoney(passRes.discountAmount || 0);
  }

  // Matches order.service.ts rule: highest single discount applies (no stacking)
  const bestDiscount = Math.max(couponDiscount, referralDiscount, passDiscount);
  let discountSource: string | null = null;
  if (bestDiscount > 0) {
    if (bestDiscount === passDiscount && passDiscount > 0) discountSource = "NUTRIFLEXS_PASS";
    else if (bestDiscount === couponDiscount && couponDiscount > 0) discountSource = "COUPON";
    else if (bestDiscount === referralDiscount && referralDiscount > 0) discountSource = "TRAINER_REFERRAL";
  }

  const finalAmount = roundMoney(Math.max(0, subtotal - bestDiscount));

  return {
    items: formattedItems,
    totalQuantity,
    nutrition: {
      totalProtein: roundMacro(totalProtein),
      totalCalories: Math.round(totalCalories),
      totalCarbs: roundMacro(totalCarbs),
      totalFats: roundMacro(totalFats),
    },
    pricing: {
      subtotal,
      couponDiscount,
      referralDiscount,
      passDiscount,
      discount: roundMoney(bestDiscount),
      discountSource,
      finalAmount,
    },
    appliedCoupon,
    appliedTrainer,
    outletId: cart.outletId,
  };
}

async function getOrCreateCart(userId: string, outletId?: string | null) {
  return await withDbRetry(() =>
    prisma.cart.upsert({
      where: { userId },
      update: outletId ? { outletId } : {},
      create: {
        userId,
        outletId: outletId ?? null,
      },
      select: { id: true },
    })
  );
}

export async function getCustomerCart(userId: string) {
  const cart = await withDbRetry(() =>
    prisma.cart.findUnique({
      where: { userId },
      include: CART_INCLUDE,
    })
  );

  if (!cart) {
    return EMPTY_CART_RESPONSE;
  }

  return await formatCartResponse(userId, cart.id, cart);
}

export async function addCartItem(params: {
  userId: string;
  productId: string;
  quantity: number;
  outletId?: string | null;
}) {
  const product = await withDbRetry(() =>
    prisma.product.findUnique({
      where: { id: params.productId },
      select: { id: true, isAvailable: true },
    })
  );

  if (!product || !product.isAvailable) {
    throw new Error("Selected product is currently unavailable");
  }

  const cart = await getOrCreateCart(params.userId, params.outletId);

  const existing = await prisma.cartItem.findUnique({
    where: {
      cartId_productId: {
        cartId: cart.id,
        productId: product.id,
      },
    },
    select: { id: true, quantity: true },
  });

  const nextQty = Math.min(
    MAX_CART_ITEM_QUANTITY,
    Math.max(1, (existing?.quantity || 0) + params.quantity)
  );

  await prisma.cartItem.upsert({
    where: {
      cartId_productId: {
        cartId: cart.id,
        productId: product.id,
      },
    },
    update: { quantity: nextQty },
    create: {
      cartId: cart.id,
      productId: product.id,
      quantity: nextQty,
    },
  });

  return await formatCartResponse(params.userId, cart.id);
}

export async function updateCartItemQuantity(params: {
  userId: string;
  productId: string;
  quantity: number;
}) {
  const cart = await getOrCreateCart(params.userId);

  if (params.quantity <= 0) {
    await prisma.cartItem.deleteMany({
      where: { cartId: cart.id, productId: params.productId },
    });
  } else {
    const boundedQty = Math.min(MAX_CART_ITEM_QUANTITY, Math.max(1, params.quantity));
    const product = await prisma.product.findUnique({
      where: { id: params.productId },
      select: { id: true, isAvailable: true },
    });
    if (!product || !product.isAvailable) {
      throw new Error("Selected product is unavailable");
    }

    await prisma.cartItem.upsert({
      where: {
        cartId_productId: {
          cartId: cart.id,
          productId: params.productId,
        },
      },
      update: { quantity: boundedQty },
      create: {
        cartId: cart.id,
        productId: params.productId,
        quantity: boundedQty,
      },
    });
  }

  return await formatCartResponse(params.userId, cart.id);
}

export async function removeCartItem(userId: string, productId: string) {
  const cart = await getOrCreateCart(userId);
  await prisma.cartItem.deleteMany({
    where: { cartId: cart.id, productId },
  });
  return await formatCartResponse(userId, cart.id);
}

export async function clearCustomerCart(userId: string) {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    select: { id: true },
  });
  if (cart) {
    await prisma.$transaction([
      prisma.cartItem.deleteMany({ where: { cartId: cart.id } }),
      prisma.cart.update({
        where: { id: cart.id },
        data: { couponCode: null, trainerCode: null },
      }),
    ]);
    return await formatCartResponse(userId, cart.id);
  }
  return await getCustomerCart(userId);
}

export async function mergeGuestCartItems(params: {
  userId: string;
  items: Array<{ productId: string; quantity: number }>;
  outletId?: string | null;
}) {
  const cart = await getOrCreateCart(params.userId, params.outletId);
  if (params.items.length === 0) {
    return await formatCartResponse(params.userId, cart.id);
  }

  const productIds = Array.from(new Set(params.items.map((i) => i.productId)));
  const availableProducts = await prisma.product.findMany({
    where: { id: { in: productIds }, isAvailable: true },
    select: { id: true },
  });
  const validIds = new Set(availableProducts.map((p) => p.id));

  for (const item of params.items) {
    if (!validIds.has(item.productId)) continue;
    const existing = await prisma.cartItem.findUnique({
      where: {
        cartId_productId: { cartId: cart.id, productId: item.productId },
      },
      select: { quantity: true },
    });
    const nextQty = Math.min(
      MAX_CART_ITEM_QUANTITY,
      Math.max(1, (existing?.quantity || 0) + item.quantity)
    );
    await prisma.cartItem.upsert({
      where: {
        cartId_productId: { cartId: cart.id, productId: item.productId },
      },
      update: { quantity: nextQty },
      create: {
        cartId: cart.id,
        productId: item.productId,
        quantity: nextQty,
      },
    });
  }

  return await formatCartResponse(params.userId, cart.id);
}

export async function updateCartPromoCodes(params: {
  userId: string;
  couponCode?: string | null;
  trainerCode?: string | null;
  outletId?: string | null;
}) {
  const cart = await getOrCreateCart(params.userId, params.outletId);
  const current = await formatCartResponse(params.userId, cart.id);

  const data: {
    couponCode?: string | null;
    trainerCode?: string | null;
    outletId?: string | null;
  } = {};

  if (params.outletId !== undefined) {
    data.outletId = params.outletId;
  }

  if (params.couponCode !== undefined) {
    if (!params.couponCode) {
      data.couponCode = null;
    } else {
      const check = await validateCouponServerSide({
        code: params.couponCode,
        userId: params.userId,
        subtotal: current.pricing.subtotal,
      });
      if (!check.valid) {
        throw new Error(check.error);
      }
      data.couponCode = check.coupon.code;
    }
  }

  if (params.trainerCode !== undefined) {
    if (!params.trainerCode) {
      data.trainerCode = null;
    } else {
      const check = await validateTrainerReferralServerSide({
        code: params.trainerCode,
        userId: params.userId,
        subtotal: current.pricing.subtotal,
      });
      if (!check.valid) {
        throw new Error(check.error);
      }
      data.trainerCode = check.trainer.code;
    }
  }

  if (Object.keys(data).length > 0) {
    await prisma.cart.update({
      where: { id: cart.id },
      data,
    });
  }

  return await formatCartResponse(params.userId, cart.id);
}
