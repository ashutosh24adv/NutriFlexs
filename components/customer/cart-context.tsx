"use client";

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { useSession } from "next-auth/react";
import { CartItemType } from "@/components/customer/cart-drawer";
import { MAX_CART_ITEM_QUANTITY } from "@/lib/validations/cart.schema";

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

export interface CartPricing {
  subtotal: number;
  couponDiscount: number;
  referralDiscount: number;
  passDiscount: number;
  discount: number;
  discountSource: string | null;
  finalAmount: number;
}

export interface CartNutrition {
  totalProtein: number;
  totalCalories: number;
  totalCarbs: number;
  totalFats: number;
}

export interface AppliedCouponInfo {
  code: string;
  discount: number;
}

export interface AppliedTrainerInfo {
  code: string;
  trainerName: string;
  discount: number;
}

interface CartContextType {
  cart: CartItemType[];
  cartItems: CartItemType[];
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  addToCart: (product: any, quantity?: number) => Promise<void>;
  updateQuantity: (productId: string, quantity: number) => Promise<void>;
  removeItem: (productId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  totalItemCount: number;
  getSubtotal: () => number;
  pricing: CartPricing;
  nutrition: CartNutrition;
  appliedCoupon: AppliedCouponInfo | null;
  appliedTrainer: AppliedTrainerInfo | null;
  applyCoupon: (code: string) => Promise<{ success: boolean; error?: string }>;
  removeCoupon: () => Promise<void>;
  applyTrainerCode: (code: string) => Promise<{ success: boolean; error?: string }>;
  removeTrainerCode: () => Promise<void>;
  refreshCart: () => Promise<void>;
  isSyncing: boolean;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const GUEST_CART_KEY = "nutriflexs_guest_cart";

function sanitizeQuantity(qty: number): number {
  if (!Number.isFinite(qty) || qty < 1) return 1;
  return Math.min(MAX_CART_ITEM_QUANTITY, Math.floor(qty));
}

function roundMoney(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function roundMacro(v: number): number {
  return Math.round((v + Number.EPSILON) * 10) / 10;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const isAuthenticated = status === "authenticated" && Boolean(session?.user?.email);

  const [cartItems, setCartItems] = useState<CartItemType[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [serverPricing, setServerPricing] = useState<CartPricing | null>(null);
  const [serverNutrition, setServerNutrition] = useState<CartNutrition | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCouponInfo | null>(null);
  const [appliedTrainer, setAppliedTrainer] = useState<AppliedTrainerInfo | null>(null);

  const prevUserEmailRef = useRef<string | null>(null);
  const guestInitializedRef = useRef(false);

  const applyServerCartPayload = useCallback((cartData: any) => {
    if (!cartData) return;
    if (Array.isArray(cartData.items)) {
      setCartItems(
        cartData.items.map((item: any) => ({
          product: {
            ...item.product,
            imageUrl: resolveSafeProductImage(item.product?.imageUrl),
          },
          quantity: sanitizeQuantity(item.quantity),
        }))
      );
    }
    setServerPricing(cartData.pricing || null);
    setServerNutrition(cartData.nutrition || null);
    setAppliedCoupon(cartData.appliedCoupon || null);
    setAppliedTrainer(cartData.appliedTrainer || null);
  }, []);

  const revalidateGuestWithServer = useCallback(async (items: CartItemType[]): Promise<CartItemType[]> => {
    if (!items || items.length === 0) return [];
    try {
      const res = await fetch("/api/products");
      if (!res.ok) return items;
      const data = await res.json();
      if (data.success && Array.isArray(data.products)) {
        const liveMap = new Map<string, any>(data.products.map((p: any) => [p.id, p]));
        return items
          .filter((item) => item?.product?.id && liveMap.has(item.product.id))
          .map((item) => {
            const live = liveMap.get(item.product.id);
            return {
              quantity: sanitizeQuantity(item.quantity),
              product: {
                ...live,
                imageUrl: resolveSafeProductImage(live.imageUrl),
              },
            };
          });
      }
    } catch (e) {
      console.warn("Could not revalidate guest cart with server:", e);
    }
    return items;
  }, []);

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsSyncing(true);
    try {
      const res = await fetch("/api/cart", { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.cart) {
        applyServerCartPayload(data.cart);
      }
    } catch (e) {
      console.error("Failed to refresh DB cart:", e);
    } finally {
      setIsSyncing(false);
    }
  }, [isAuthenticated, applyServerCartPayload]);

  // 1. Initial load & auth transition handling
  useEffect(() => {
    if (status === "loading") return;

    const currentUserEmail = session?.user?.email ? session.user.email.toLowerCase().trim() : null;

    if (isAuthenticated && currentUserEmail) {
      if (prevUserEmailRef.current !== currentUserEmail) {
        prevUserEmailRef.current = currentUserEmail;

        // Clean up any legacy per-user localStorage cart so stale data never resurfaces
        try {
          localStorage.removeItem(`nutriflexs_user_cart_${currentUserEmail}`);
        } catch {
          // Ignore storage error
        }

        // Merge any guest cart items into PostgreSQL
        let guestItemsToMerge: Array<{ productId: string; quantity: number }> = [];
        try {
          const guestRaw = localStorage.getItem(GUEST_CART_KEY);
          if (guestRaw) {
            const parsed = JSON.parse(guestRaw);
            if (Array.isArray(parsed)) {
              guestItemsToMerge = parsed
                .filter((i: any) => i?.product?.id && Number.isFinite(i?.quantity))
                .map((i: any) => ({
                  productId: String(i.product.id),
                  quantity: sanitizeQuantity(i.quantity),
                }));
            }
          }
        } catch {
          // Ignore malformed guest storage
        }

        setIsSyncing(true);
        (async () => {
          try {
            if (guestItemsToMerge.length > 0) {
              const mergeRes = await fetch("/api/cart", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ items: guestItemsToMerge }),
              });
              const mergeData = await mergeRes.json();
              if (mergeData.success && mergeData.cart) {
                applyServerCartPayload(mergeData.cart);
                try {
                  localStorage.removeItem(GUEST_CART_KEY);
                } catch {}
                return;
              }
            }
            const res = await fetch("/api/cart", { cache: "no-store" });
            const data = await res.json();
            if (data.success && data.cart) {
              applyServerCartPayload(data.cart);
            }
          } catch (e) {
            console.error("Failed to initialize authenticated cart:", e);
          } finally {
            setIsSyncing(false);
          }
        })();
      }
      return;
    }

    // Unauthenticated guest mode
    if (prevUserEmailRef.current !== null) {
      // Logged out: clear authenticated state immediately
      prevUserEmailRef.current = null;
      setCartItems([]);
      setServerPricing(null);
      setServerNutrition(null);
      setAppliedCoupon(null);
      setAppliedTrainer(null);
    }

    if (!guestInitializedRef.current) {
      guestInitializedRef.current = true;
      try {
        const savedGuest = localStorage.getItem(GUEST_CART_KEY);
        if (savedGuest) {
          const parsed = JSON.parse(savedGuest);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const sanitized = parsed
              .filter((i: any) => i?.product?.id)
              .map((i: any) => ({
                product: {
                  ...i.product,
                  imageUrl: resolveSafeProductImage(i.product.imageUrl),
                },
                quantity: sanitizeQuantity(i.quantity),
              }));
            setCartItems(sanitized);
            revalidateGuestWithServer(sanitized).then((validated) => {
              setCartItems(validated);
            });
          }
        }
      } catch (e) {
        console.error("Error reading guest cart:", e);
      }
    }
  }, [status, isAuthenticated, session?.user?.email, applyServerCartPayload, revalidateGuestWithServer]);

  // Persist guest cart only when unauthenticated
  useEffect(() => {
    if (status !== "unauthenticated") return;
    try {
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems, status]);

  const addToCart = useCallback(
    async (product: any, quantity: number = 1) => {
      const qty = sanitizeQuantity(quantity);
      const safeProd = {
        ...product,
        imageUrl: resolveSafeProductImage(product?.imageUrl),
      };

      if (isAuthenticated) {
        setIsCartOpen(true);
        setIsSyncing(true);
        try {
          const res = await fetch("/api/cart", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productId: safeProd.id, quantity: qty }),
          });
          const data = await res.json();
          if (data.success && data.cart) {
            applyServerCartPayload(data.cart);
          }
        } finally {
          setIsSyncing(false);
        }
        return;
      }

      setCartItems((prev) => {
        const existingIdx = prev.findIndex((i) => i.product.id === safeProd.id);
        if (existingIdx > -1) {
          const updated = [...prev];
          updated[existingIdx] = {
            product: safeProd,
            quantity: sanitizeQuantity(updated[existingIdx].quantity + qty),
          };
          return updated;
        }
        return [...prev, { product: safeProd, quantity: qty }];
      });
      setIsCartOpen(true);
    },
    [isAuthenticated, applyServerCartPayload]
  );

  const updateQuantity = useCallback(
    async (productId: string, quantity: number) => {
      const bounded = quantity <= 0 ? 0 : sanitizeQuantity(quantity);

      if (isAuthenticated) {
        setIsSyncing(true);
        try {
          const res = await fetch("/api/cart", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productId, quantity: bounded }),
          });
          const data = await res.json();
          if (data.success && data.cart) {
            applyServerCartPayload(data.cart);
          }
        } finally {
          setIsSyncing(false);
        }
        return;
      }

      if (bounded <= 0) {
        setCartItems((prev) => prev.filter((i) => i.product.id !== productId));
      } else {
        setCartItems((prev) =>
          prev.map((i) => (i.product.id === productId ? { ...i, quantity: bounded } : i))
        );
      }
    },
    [isAuthenticated, applyServerCartPayload]
  );

  const removeItem = useCallback(
    async (productId: string) => {
      if (isAuthenticated) {
        setIsSyncing(true);
        try {
          const res = await fetch(`/api/cart?productId=${encodeURIComponent(productId)}`, {
            method: "DELETE",
          });
          const data = await res.json();
          if (data.success && data.cart) {
            applyServerCartPayload(data.cart);
          }
        } finally {
          setIsSyncing(false);
        }
        return;
      }
      setCartItems((prev) => prev.filter((i) => i.product.id !== productId));
    },
    [isAuthenticated, applyServerCartPayload]
  );

  const clearCart = useCallback(async () => {
    setCartItems([]);
    setAppliedCoupon(null);
    setAppliedTrainer(null);
    setServerPricing(null);
    setServerNutrition(null);
    try {
      localStorage.removeItem(GUEST_CART_KEY);
    } catch {}

    if (isAuthenticated) {
      setIsSyncing(true);
      try {
        await fetch("/api/cart", { method: "DELETE" });
      } finally {
        setIsSyncing(false);
      }
    }
  }, [isAuthenticated]);

  const subtotal = roundMoney(
    cartItems.reduce((sum, item) => sum + (item.product.price || 0) * item.quantity, 0)
  );

  const applyCoupon = useCallback(
    async (code: string): Promise<{ success: boolean; error?: string }> => {
      const trimmed = code.trim().toUpperCase();
      if (!trimmed) return { success: false, error: "Please enter a coupon code" };

      if (isAuthenticated) {
        setIsSyncing(true);
        try {
          const res = await fetch("/api/cart", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ couponCode: trimmed }),
          });
          const data = await res.json();
          if (data.success && data.cart) {
            applyServerCartPayload(data.cart);
            return { success: true };
          }
          return { success: false, error: data.error || "Invalid coupon code" };
        } catch {
          return { success: false, error: "Failed to validate coupon" };
        } finally {
          setIsSyncing(false);
        }
      }

      try {
        const res = await fetch("/api/coupons/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: trimmed, orderAmount: subtotal }),
        });
        const data = await res.json();
        if (data.success && data.coupon) {
          setAppliedCoupon({ code: data.coupon.code, discount: data.discount ?? data.coupon.discount ?? 0 });
          return { success: true };
        }
        return { success: false, error: data.error || "Invalid coupon code" };
      } catch {
        return { success: false, error: "Failed to validate coupon" };
      }
    },
    [isAuthenticated, subtotal, applyServerCartPayload]
  );

  const removeCoupon = useCallback(async () => {
    setAppliedCoupon(null);
    if (isAuthenticated) {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ couponCode: null }),
      });
      const data = await res.json();
      if (data.success && data.cart) applyServerCartPayload(data.cart);
    }
  }, [isAuthenticated, applyServerCartPayload]);

  const applyTrainerCode = useCallback(
    async (code: string): Promise<{ success: boolean; error?: string }> => {
      const trimmed = code.trim().toUpperCase();
      if (!trimmed) return { success: false, error: "Please enter a trainer referral code" };

      if (isAuthenticated) {
        setIsSyncing(true);
        try {
          const res = await fetch("/api/cart", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ trainerCode: trimmed }),
          });
          const data = await res.json();
          if (data.success && data.cart) {
            applyServerCartPayload(data.cart);
            return { success: true };
          }
          return { success: false, error: data.error || "Trainer referral code not found" };
        } catch {
          return { success: false, error: "Failed to validate trainer referral code" };
        } finally {
          setIsSyncing(false);
        }
      }

      try {
        const res = await fetch("/api/referrals/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: trimmed, orderAmount: subtotal }),
        });
        const data = await res.json();
        if (data.success && data.trainer) {
          setAppliedTrainer({
            code: data.trainer.code,
            trainerName: data.trainer.trainerName,
            discount: data.discount ?? data.trainer.discount ?? 0,
          });
          return { success: true };
        }
        return { success: false, error: data.error || "Trainer referral code not found" };
      } catch {
        return { success: false, error: "Failed to validate trainer referral code" };
      }
    },
    [isAuthenticated, subtotal, applyServerCartPayload]
  );

  const removeTrainerCode = useCallback(async () => {
    setAppliedTrainer(null);
    if (isAuthenticated) {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trainerCode: null }),
      });
      const data = await res.json();
      if (data.success && data.cart) applyServerCartPayload(data.cart);
    }
  }, [isAuthenticated, applyServerCartPayload]);

  const computedNutrition: CartNutrition = serverNutrition ?? {
    totalProtein: roundMacro(
      cartItems.reduce((sum, i) => sum + (i.product.protein || 0) * i.quantity, 0)
    ),
    totalCalories: Math.round(
      cartItems.reduce((sum, i) => sum + (i.product.calories || 0) * i.quantity, 0)
    ),
    totalCarbs: roundMacro(
      cartItems.reduce((sum, i) => sum + (i.product.carbs || 0) * i.quantity, 0)
    ),
    totalFats: roundMacro(
      cartItems.reduce((sum, i) => sum + (i.product.fats || 0) * i.quantity, 0)
    ),
  };

  const guestCouponDiscount = appliedCoupon ? roundMoney(appliedCoupon.discount) : 0;
  const guestReferralDiscount = appliedTrainer ? roundMoney((subtotal * 10) / 100) : 0;
  const guestBestDiscount = Math.max(guestCouponDiscount, guestReferralDiscount);
  const computedPricing: CartPricing = serverPricing ?? {
    subtotal,
    couponDiscount: guestCouponDiscount,
    referralDiscount: guestReferralDiscount,
    passDiscount: 0,
    discount: roundMoney(guestBestDiscount),
    discountSource:
      guestBestDiscount > 0
        ? guestBestDiscount === guestCouponDiscount
          ? "COUPON"
          : "TRAINER_REFERRAL"
        : null,
    finalAmount: roundMoney(Math.max(0, subtotal - guestBestDiscount)),
  };

  const getSubtotal = () => computedPricing.subtotal;
  const totalItemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart: cartItems,
        cartItems,
        isCartOpen,
        setIsCartOpen,
        addToCart,
        updateQuantity,
        removeItem,
        clearCart,
        totalItemCount,
        getSubtotal,
        pricing: computedPricing,
        nutrition: computedNutrition,
        appliedCoupon,
        appliedTrainer,
        applyCoupon,
        removeCoupon,
        applyTrainerCode,
        removeTrainerCode,
        refreshCart,
        isSyncing,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
