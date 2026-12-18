import { prisma, withDbRetry } from "@/lib/prisma";

export interface BuiltInPromoDefinition {
  code: "WELCOME10" | "FIT50";
  discountType: "PERCENTAGE" | "FLAT";
  discountValue: number;
  minOrderAmount: number;
  maxDiscount?: number;
  description: string;
}

export const BUILT_IN_PROMOS: Record<string, BuiltInPromoDefinition> = {
  WELCOME10: {
    code: "WELCOME10",
    discountType: "PERCENTAGE",
    discountValue: 10,
    minOrderAmount: 0,
    maxDiscount: 100,
    description: "10% off up to ₹100",
  },
  FIT50: {
    code: "FIT50",
    discountType: "FLAT",
    discountValue: 50,
    minOrderAmount: 250,
    description: "₹50 flat off on orders of ₹250 or more",
  },
};

export interface CouponSuccessResult {
  valid: true;
  source: "BUILTIN" | "DB";
  couponId: string | null;
  couponUsageLimit: number | null;
  code: string;
  discountAmount: number;
  finalTotal: number;
  message: string;
  coupon: {
    code: string;
    discountType: "PERCENTAGE" | "FLAT" | string;
    discountValue: number;
    maxDiscount?: number;
    minOrderAmount?: number;
    description?: string;
  };
}

export interface CouponErrorResult {
  valid: false;
  status: number;
  code?: string;
  error: string;
}

export type CouponResolutionResult = CouponSuccessResult | CouponErrorResult;

/**
 * Resolves and validates a coupon code against built-in promos (WELCOME10, FIT50)
 * and the Neon Postgres Coupon table so coupon validation and checkout always agree.
 */
export async function resolveCoupon(params: {
  code: string;
  subtotal: number;
  resolveUserId?: () => Promise<string | null>;
  userId?: string | null;
}): Promise<CouponResolutionResult> {
  const cleanCode = params.code.toUpperCase().trim();
  if (!cleanCode) {
    return { valid: false, status: 400, error: "Coupon code is required" };
  }
  if (cleanCode.length > 30) {
    return { valid: false, status: 400, error: "Invalid coupon code format" };
  }

  const safeSubtotal =
    typeof params.subtotal === "number" && Number.isFinite(params.subtotal)
      ? Math.max(0, params.subtotal)
      : 0;

  const builtIn = BUILT_IN_PROMOS[cleanCode];
  if (builtIn) {
    if (safeSubtotal < builtIn.minOrderAmount) {
      return {
        valid: false,
        status: 400,
        code: builtIn.code,
        error: `${builtIn.code} requires a minimum cart total of ₹${builtIn.minOrderAmount}`,
      };
    }

    let discountAmount = 0;
    if (builtIn.discountType === "PERCENTAGE") {
      const calculated = Math.round(safeSubtotal * (builtIn.discountValue / 100) * 100) / 100;
      discountAmount =
        builtIn.maxDiscount !== undefined
          ? Math.min(builtIn.maxDiscount, calculated)
          : calculated;
    } else {
      discountAmount = Math.min(builtIn.discountValue, safeSubtotal);
    }
    discountAmount = Math.round(discountAmount * 100) / 100;
    const finalTotal = Math.max(0, Math.round((safeSubtotal - discountAmount) * 100) / 100);

    return {
      valid: true,
      source: "BUILTIN",
      couponId: null,
      couponUsageLimit: null,
      code: builtIn.code,
      discountAmount,
      finalTotal,
      message:
        builtIn.code === "FIT50"
          ? "Coupon FIT50 applied! Saved ₹50 flat"
          : `Coupon ${builtIn.code} applied! Saved ₹${discountAmount}`,
      coupon: {
        code: builtIn.code,
        discountType: builtIn.discountType,
        discountValue: builtIn.discountValue,
        ...(builtIn.maxDiscount !== undefined ? { maxDiscount: builtIn.maxDiscount } : {}),
        ...(builtIn.minOrderAmount > 0 ? { minOrderAmount: builtIn.minOrderAmount } : {}),
        description: builtIn.description,
      },
    };
  }

  const dbCoupon = await withDbRetry(() =>
    prisma.coupon.findUnique({
      where: { code: cleanCode, isActive: true },
    })
  );

  if (!dbCoupon || !dbCoupon.isActive) {
    return { valid: false, status: 400, error: "Invalid coupon code" };
  }

  if (dbCoupon.userId) {
    const effectiveUserId =
      params.userId !== undefined
        ? params.userId
        : params.resolveUserId
        ? await params.resolveUserId()
        : null;
    if (!effectiveUserId || dbCoupon.userId !== effectiveUserId) {
      return {
        valid: false,
        status: 403,
        error: "This reward coupon belongs to another account.",
      };
    }
  }

  if (dbCoupon.validUntil && new Date(dbCoupon.validUntil).getTime() < Date.now()) {
    return { valid: false, status: 400, error: "Coupon code has expired" };
  }

  if (dbCoupon.usageLimit !== null && dbCoupon.usageCount >= dbCoupon.usageLimit) {
    return { valid: false, status: 400, error: "Coupon usage limit reached" };
  }

  if (safeSubtotal < dbCoupon.minOrderAmount) {
    return {
      valid: false,
      status: 400,
      error: `Minimum order amount for this coupon is ₹${dbCoupon.minOrderAmount}`,
    };
  }

  let discountAmount = 0;
  if (dbCoupon.discountType === "PERCENTAGE") {
    const calculated = Math.round(((safeSubtotal * dbCoupon.discountValue) / 100) * 100) / 100;
    discountAmount =
      dbCoupon.maxDiscount !== null && dbCoupon.maxDiscount !== undefined
        ? Math.min(calculated, dbCoupon.maxDiscount)
        : calculated;
  } else {
    discountAmount = Math.min(dbCoupon.discountValue, safeSubtotal);
  }

  discountAmount = Math.round(discountAmount * 100) / 100;
  const finalTotal = Math.max(0, Math.round((safeSubtotal - discountAmount) * 100) / 100);

  return {
    valid: true,
    source: "DB",
    couponId: dbCoupon.id,
    couponUsageLimit: dbCoupon.usageLimit,
    code: dbCoupon.code,
    discountAmount,
    finalTotal,
    message: `Coupon ${dbCoupon.code} applied! Saved ₹${discountAmount}`,
    coupon: {
      code: dbCoupon.code,
      discountType: dbCoupon.discountType,
      discountValue: dbCoupon.discountValue,
    },
  };
}
