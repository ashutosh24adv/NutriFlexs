import { z } from "zod";

export const MAX_CART_ITEM_QUANTITY = 20;

export const cartAddSchema = z.object({
  productId: z.string().uuid("Invalid product ID"),
  quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY).default(1),
  outletId: z.string().uuid().optional().nullable(),
});

export const cartUpdateSchema = z.object({
  productId: z.string().uuid("Invalid product ID"),
  quantity: z.number().int().min(0).max(MAX_CART_ITEM_QUANTITY),
});

export const cartMergeSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().min(1).max(MAX_CART_ITEM_QUANTITY),
      })
    )
    .max(50),
  outletId: z.string().uuid().optional().nullable(),
});

export const cartPromoSchema = z.object({
  couponCode: z.string().trim().max(64).optional().nullable(),
  trainerCode: z.string().trim().max(64).optional().nullable(),
  outletId: z.string().uuid().optional().nullable(),
});

export const validateReferralSchema = z.object({
  code: z.string().trim().min(2, "Referral code is required").max(64),
  orderAmount: z.number().nonnegative().max(1000000).optional(),
});
