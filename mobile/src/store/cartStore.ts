import { useState, useEffect } from 'react';
import { getCandidateApiUrls, PROD_API_URL } from '../config/api';

export interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  proteinGrams: number;
  calories: number;
  prepTimeMinutes: number;
  isVeg: boolean;
  imageUrl: string;
}

export interface CartState {
  items: Record<string, CartItem>;
  autoLogToDiary: boolean;
  couponCode: string;
  couponDiscount: number;
  useWallet: boolean;
  passApplied: boolean;
  trainerCode: string;
  trainerDiscountApplied: boolean;
  outletId: string | null;
  kioskName: string;
  kioskLocation: string;
  activeOrderId: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_KIOSK_NAME = 'Cult.fit HSR Layout';
const DEFAULT_FOOD_IMAGE =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=400&q=80';

function isUuid(val?: string | null): val is string {
  return typeof val === 'string' && UUID_REGEX.test(val.trim());
}

function resolveImageUrl(url?: string | null): string {
  if (!url || typeof url !== 'string' || !url.trim()) return DEFAULT_FOOD_IMAGE;
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/')) {
    const base = getCandidateApiUrls()[0] || PROD_API_URL;
    return `${base.replace(/\/+$/, '')}${trimmed}`;
  }
  return DEFAULT_FOOD_IMAGE;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// Cart starts completely empty (0 items) by default
const INITIAL_ITEMS: Record<string, CartItem> = {};

let state: CartState = {
  items: INITIAL_ITEMS,
  autoLogToDiary: true,
  couponCode: '',
  couponDiscount: 0,
  useWallet: true,
  passApplied: false,
  trainerCode: '',
  trainerDiscountApplied: false,
  outletId: null,
  kioskName: DEFAULT_KIOSK_NAME,
  kioskLocation: DEFAULT_KIOSK_NAME,
  activeOrderId: null,
};

const listeners = new Set<(s: CartState) => void>();
const itemSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();
let metaSyncTimer: ReturnType<typeof setTimeout> | null = null;
let lastSyncedToken: string | null = null;
let syncInFlight = false;

function notify() {
  for (const listener of listeners) {
    listener(state);
  }
}

async function getAuthenticatedSyncToken(): Promise<string | null> {
  try {
    // Lazy require avoids circular dependency with apiClient -> useAuthStore -> cartStore
    const { getAuthToken } = require('../services/apiClient');
    const { useAuthStore } = require('./useAuthStore');
    const authState = useAuthStore?.getState?.();
    if (authState?.user?.isGuest) return null;
    const token = await getAuthToken?.();
    if (!token || typeof token !== 'string' || !token.trim()) return null;
    const clean = token.startsWith('Bearer ') ? token.slice(7).trim() : token.trim();
    return clean || null;
  } catch {
    return null;
  }
}

async function requestCartApi(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  pathSuffix = '',
  body?: Record<string, any>
): Promise<any | null> {
  const token = await getAuthenticatedSyncToken();
  if (!token) return null;

  const urls = getCandidateApiUrls(`/api/cart${pathSuffix}`);
  for (const url of urls) {
    if (!url) continue;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(url, {
        method,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        return await res.json().catch(() => null);
      }
      // On 4xx (e.g. validation or unauthenticated), do not retry other candidates
      if (res.status >= 400 && res.status < 500) {
        return null;
      }
    } catch {
      // Offline or unreachable base URL: try next candidate, preserve local state
    }
  }
  return null;
}

function hydrateItemsFromServerCart(serverCart: any) {
  if (!serverCart || !Array.isArray(serverCart.items)) return;

  const hydrated: Record<string, CartItem> = {};
  for (const entry of serverCart.items) {
    const p = entry?.product;
    if (!p?.id) continue;
    hydrated[p.id] = {
      id: p.id,
      name: p.name || 'Fuel Item',
      price: Number(p.price) || 0,
      quantity: Math.max(1, Number(entry.quantity) || 1),
      proteinGrams: Number(p.protein) || 0,
      calories: Number(p.calories) || 0,
      prepTimeMinutes: Number(p.preparationTimeMinutes) || 5,
      isVeg: Boolean(p.isVeg ?? true),
      imageUrl: resolveImageUrl(p.imageUrl),
    };
  }

  // Merge non-UUID local offline items if any remain
  for (const [id, localItem] of Object.entries(state.items)) {
    if (!isUuid(id) && !hydrated[id]) {
      hydrated[id] = localItem;
    }
  }

  state = {
    ...state,
    items: hydrated,
    ...(isUuid(serverCart.outletId) && !state.outletId ? { outletId: serverCart.outletId } : {}),
    ...(serverCart.appliedCoupon?.code
      ? {
          couponCode: serverCart.appliedCoupon.code,
          couponDiscount: Number(serverCart.appliedCoupon.discount) || 0,
        }
      : {}),
  };
  notify();
}

function scheduleItemSync(productId: string, mode: 'add' | 'update' | 'remove') {
  if (!isUuid(productId)) return;

  const existingTimer = itemSyncTimers.get(productId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  const timer = setTimeout(() => {
    itemSyncTimers.delete(productId);
    const latestItem = state.items[productId];
    const latestQty = latestItem?.quantity || 0;

    if (mode === 'remove' || latestQty <= 0) {
      requestCartApi('DELETE', `?productId=${encodeURIComponent(productId)}`).catch(() => {});
      return;
    }

    if (mode === 'add' && latestQty === 1) {
      requestCartApi('POST', '', {
        productId,
        quantity: 1,
        ...(isUuid(state.outletId) ? { outletId: state.outletId } : {}),
      }).catch(() => {});
      return;
    }

    requestCartApi('PATCH', '', {
      productId,
      quantity: Math.min(20, latestQty),
    }).catch(() => {});
  }, 300);

  itemSyncTimers.set(productId, timer);
}

function scheduleOutletOrPromoSync(payload: {
  outletId?: string | null;
  couponCode?: string | null;
  trainerCode?: string | null;
}) {
  if (metaSyncTimer) {
    clearTimeout(metaSyncTimer);
  }
  metaSyncTimer = setTimeout(() => {
    metaSyncTimer = null;
    const body: Record<string, any> = {};
    if (payload.outletId !== undefined && (payload.outletId === null || isUuid(payload.outletId))) {
      body.outletId = payload.outletId;
    }
    if (payload.couponCode !== undefined) {
      body.couponCode = payload.couponCode || null;
    }
    if (payload.trainerCode !== undefined) {
      body.trainerCode = payload.trainerCode || null;
    }
    if (Object.keys(body).length === 0) return;
    requestCartApi('PATCH', '', body).catch(() => {});
  }, 300);
}

export const cartActions = {
  syncFromServer: async (force = false): Promise<void> => {
    if (syncInFlight) return;
    const token = await getAuthenticatedSyncToken();
    if (!token) {
      lastSyncedToken = null;
      return;
    }
    if (!force && lastSyncedToken === token) return;

    syncInFlight = true;
    try {
      const localUuidItems = Object.values(state.items).filter((it) => isUuid(it.id));
      let data: any = null;

      if (localUuidItems.length > 0) {
        data = await requestCartApi('POST', '', {
          items: localUuidItems.map((it) => ({
            productId: it.id,
            quantity: Math.min(20, Math.max(1, it.quantity)),
          })),
          ...(isUuid(state.outletId) ? { outletId: state.outletId } : {}),
        });
      } else {
        data = await requestCartApi('GET');
      }

      if (data?.success && data?.cart) {
        lastSyncedToken = token;
        if (Array.isArray(data.cart.items) && data.cart.items.length > 0) {
          hydrateItemsFromServerCart(data.cart);
        } else if (isUuid(data.cart.outletId) && !state.outletId) {
          state = { ...state, outletId: data.cart.outletId };
          notify();
        }
      }
    } catch {
      // Preserve local state when offline
    } finally {
      syncInFlight = false;
    }
  },

  addItem: (item: Omit<CartItem, 'quantity'>) => {
    const current = state.items[item.id];
    const wasEmpty = !current;
    state = {
      ...state,
      items: {
        ...state.items,
        [item.id]: {
          ...item,
          imageUrl: resolveImageUrl(item.imageUrl),
          quantity: (current?.quantity || 0) + 1,
        },
      },
    };
    notify();
    scheduleItemSync(item.id, wasEmpty ? 'add' : 'update');
  },

  increment: (id: string) => {
    const current = state.items[id];
    if (current) {
      state = {
        ...state,
        items: {
          ...state.items,
          [id]: {
            ...current,
            quantity: current.quantity + 1,
          },
        },
      };
      notify();
      scheduleItemSync(id, 'update');
    }
  },

  decrement: (id: string) => {
    const current = state.items[id];
    if (!current) return;
    if (current.quantity <= 1) {
      const copy = { ...state.items };
      delete copy[id];
      state = { ...state, items: copy };
      notify();
      scheduleItemSync(id, 'remove');
    } else {
      state = {
        ...state,
        items: {
          ...state.items,
          [id]: {
            ...current,
            quantity: current.quantity - 1,
          },
        },
      };
      notify();
      scheduleItemSync(id, 'update');
    }
  },

  clearCart: () => {
    for (const timer of itemSyncTimers.values()) {
      clearTimeout(timer);
    }
    itemSyncTimers.clear();
    lastSyncedToken = null;
    state = {
      ...state,
      items: {},
      couponCode: '',
      couponDiscount: 0,
      passApplied: false,
      trainerCode: '',
      trainerDiscountApplied: false,
    };
    notify();
    requestCartApi('DELETE').catch(() => {});
  },

  setAutoLogToDiary: (autoLog: boolean) => {
    state = { ...state, autoLogToDiary: autoLog };
    notify();
  },

  setCoupon: (code: string, discount: number) => {
    const cleaned = code.toUpperCase().trim();
    state = {
      ...state,
      couponCode: cleaned,
      couponDiscount: Math.max(0, discount),
      trainerCode: cleaned,
      trainerDiscountApplied: discount > 0,
    };
    notify();
    scheduleOutletOrPromoSync({ couponCode: cleaned || null });
  },

  removeCoupon: () => {
    state = {
      ...state,
      couponCode: '',
      couponDiscount: 0,
      trainerCode: '',
      trainerDiscountApplied: false,
    };
    notify();
    scheduleOutletOrPromoSync({ couponCode: null });
  },

  setUseWallet: (use: boolean) => {
    state = { ...state, useWallet: use };
    notify();
  },

  setPassApplied: (applied: boolean) => {
    state = {
      ...state,
      passApplied: applied,
      trainerDiscountApplied: applied ? false : state.trainerDiscountApplied,
    };
    notify();
  },

  applyTrainerCode: (code: string): { success: boolean; message: string } => {
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      return { success: false, message: 'Please enter a valid coupon code' };
    }
    if (cleaned === 'COACHAMIT' || cleaned === 'FIT10' || cleaned === 'TRAINER10' || cleaned === 'WELCOME10') {
      state = {
        ...state,
        couponCode: cleaned,
        couponDiscount: 0,
        trainerCode: cleaned,
        trainerDiscountApplied: true,
        passApplied: false,
      };
      notify();
      return { success: true, message: `Coupon code ${cleaned} applied` };
    }
    return { success: false, message: 'Invalid coupon code. Try WELCOME10 or FIT50' };
  },

  removeTrainerCode: () => {
    state = {
      ...state,
      couponCode: '',
      couponDiscount: 0,
      trainerCode: '',
      trainerDiscountApplied: false,
    };
    notify();
  },

  setSelectedOutlet: (outletId: string | null, kioskName: string) => {
    const cleanName = (kioskName || '').trim() || DEFAULT_KIOSK_NAME;
    state = {
      ...state,
      outletId: outletId || null,
      kioskName: cleanName,
      kioskLocation: cleanName,
    };
    notify();
    if (isUuid(outletId)) {
      scheduleOutletOrPromoSync({ outletId });
    }
  },

  setKioskLocation: (kiosk: string, outletId?: string | null) => {
    const cleanName = (kiosk || '').trim() || DEFAULT_KIOSK_NAME;
    const nextOutletId = outletId !== undefined ? outletId : state.outletId;
    state = {
      ...state,
      outletId: nextOutletId,
      kioskName: cleanName,
      kioskLocation: cleanName,
    };
    notify();
    if (isUuid(nextOutletId)) {
      scheduleOutletOrPromoSync({ outletId: nextOutletId });
    }
  },

  placeOrder: (customOrderId?: string): string => {
    for (const timer of itemSyncTimers.values()) {
      clearTimeout(timer);
    }
    itemSyncTimers.clear();
    const orderId = customOrderId || `NF-${Math.floor(100 + Math.random() * 900)}`;
    state = {
      ...state,
      activeOrderId: orderId,
      items: {}, // Clear cart upon successful order
      couponCode: '',
      couponDiscount: 0,
      trainerCode: '',
      trainerDiscountApplied: false,
    };
    notify();
    requestCartApi('DELETE').catch(() => {});
    return orderId;
  },
};

export function useCartStore() {
  const [current, setCurrent] = useState<CartState>(state);

  useEffect(() => {
    listeners.add(setCurrent);
    cartActions.syncFromServer().catch(() => {});
    return () => {
      listeners.delete(setCurrent);
    };
  }, []);

  // Derived calculations aligned strictly with backend pricing: subtotal - discount
  const itemsList = Object.values(current.items);
  const totalCount = itemsList.reduce((acc, it) => acc + it.quantity, 0);
  const itemTotal = roundMoney(itemsList.reduce((acc, it) => acc + it.price * it.quantity, 0));
  const totalProtein = Math.round(itemsList.reduce((acc, it) => acc + it.proteinGrams * it.quantity, 0) * 10) / 10;
  const totalCalories = Math.round(itemsList.reduce((acc, it) => acc + it.calories * it.quantity, 0));

  let discount = current.couponDiscount || 0;
  let discountLabel = current.couponCode ? `Coupon (${current.couponCode})` : '';

  if (!discount && current.trainerDiscountApplied && current.trainerCode) {
    discount = Math.round(itemTotal * 0.10);
    discountLabel = `Coupon (${current.trainerCode} 10% OFF)`;
  }

  discount = Math.min(itemTotal, Math.max(0, roundMoney(discount)));
  const netFood = Math.max(0, roundMoney(itemTotal - discount));
  const taxesAndPackaging = 0;
  const toPay = netFood;

  return {
    ...current,
    itemsList,
    totalCount,
    itemTotal,
    totalProtein,
    totalCalories,
    discount,
    discountLabel,
    taxesAndPackaging,
    toPay,
    totalAmount: toPay,
    ...cartActions,
  };
}

// Static methods for zustand-style / non-hook callers:
useCartStore.getState = () => state;
useCartStore.setState = (partial: Partial<CartState>) => {
  state = { ...state, ...partial };
  notify();
};
useCartStore.subscribe = (fn: (s: CartState) => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
useCartStore.syncFromServer = cartActions.syncFromServer;
useCartStore.addItem = cartActions.addItem;
useCartStore.increment = cartActions.increment;
useCartStore.decrement = cartActions.decrement;
useCartStore.clearCart = cartActions.clearCart;
useCartStore.setAutoLogToDiary = cartActions.setAutoLogToDiary;
useCartStore.setCoupon = cartActions.setCoupon;
useCartStore.removeCoupon = cartActions.removeCoupon;
useCartStore.setUseWallet = cartActions.setUseWallet;
useCartStore.setPassApplied = cartActions.setPassApplied;
useCartStore.applyTrainerCode = cartActions.applyTrainerCode;
useCartStore.removeTrainerCode = cartActions.removeTrainerCode;
useCartStore.setSelectedOutlet = cartActions.setSelectedOutlet;
useCartStore.setKioskLocation = cartActions.setKioskLocation;
useCartStore.placeOrder = cartActions.placeOrder;

export default useCartStore;
