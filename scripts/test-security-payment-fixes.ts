import assert from "node:assert/strict";
import crypto from "node:crypto";
import path from "node:path";
import Module from "node:module";

// Resolve @/* aliases to repo root and allow mocking infrastructure modules cleanly
const ROOT = path.resolve(__dirname, "..");
const origResolveFilename = (Module as any)._resolveFilename;
(Module as any)._resolveFilename = function (
  request: string,
  parent: any,
  isMain: boolean,
  options: any
) {
  if (request.startsWith("@/")) {
    const resolved = path.join(ROOT, request.slice(2));
    return origResolveFilename.call(this, resolved, parent, isMain, options);
  }
  return origResolveFilename.call(this, request, parent, isMain, options);
};

// Set non-demo test Razorpay credentials and sign payloads with real HMAC-SHA256
(process.env as any).NODE_ENV = "test";
process.env.RAZORPAY_KEY_ID = "rzp_test_regression_key";
process.env.RAZORPAY_KEY_SECRET = "test_rzp_secret_regression_2026";

function signRazorpay(razorpayOrderId: string, razorpayPaymentId: string): string {
  return crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");
}

// --- In-memory stateful store & atomic mock Prisma ---
interface DbState {
  users: Map<string, any>;
  outlets: Map<string, any>;
  products: Map<string, any>;
  coupons: Map<string, any>;
  orders: Map<string, any>;
  payments: Map<string, any>;
  walletTransactions: Map<string, any>;
  rewardRedemptions: any[];
  subscriptionPlans: Map<string, any>;
  subscriptions: Map<string, any>;
  subscriptionPayments: Map<string, any>;
  subscriptionUsageRecords: any[];
  subscriptionAuditLogs: any[];
  referralCalls: any[];
  fuelPointCalls: string[];
  subReferralCalls: string[];
}

function createInitialState(): DbState {
  const state: DbState = {
    users: new Map(),
    outlets: new Map(),
    products: new Map(),
    coupons: new Map(),
    orders: new Map(),
    payments: new Map(),
    walletTransactions: new Map(),
    rewardRedemptions: [],
    subscriptionPlans: new Map(),
    subscriptions: new Map(),
    subscriptionPayments: new Map(),
    subscriptionUsageRecords: [],
    subscriptionAuditLogs: [],
    referralCalls: [],
    fuelPointCalls: [],
    subReferralCalls: [],
  };

  state.users.set("user-a", {
    id: "user-a",
    name: "User A",
    email: "a@test.local",
    role: "CUSTOMER",
    passBalance: 500,
    isVegetarian: false,
  });
  state.users.set("user-b", {
    id: "user-b",
    name: "User B",
    email: "b@test.local",
    role: "CUSTOMER",
    passBalance: 1000,
    isVegetarian: false,
  });

  state.outlets.set("outlet-1", {
    id: "outlet-1",
    name: "Test Kiosk",
    isAvailable: true,
    isActive: true,
    gym: { id: "gym-1", name: "Test Gym" },
  });

  state.products.set("prod-bowl", {
    id: "prod-bowl",
    name: "Protein Bowl",
    price: 300,
    protein: 35,
    calories: 450,
    imageUrl: "/bowl.png",
    isAvailable: true,
    isVeg: true,
  });

  state.coupons.set("SINGLE50", {
    id: "coup-single",
    code: "SINGLE50",
    userId: null,
    discountType: "PERCENTAGE",
    discountValue: 50,
    minOrderAmount: 100,
    maxDiscount: 60,
    validUntil: new Date(Date.now() + 86400_000),
    usageLimit: 1,
    usageCount: 0,
    isActive: true,
  });

  state.coupons.set("PRIV-USERB", {
    id: "coup-priv-b",
    code: "PRIV-USERB",
    userId: "user-b",
    discountType: "FLAT",
    discountValue: 100,
    minOrderAmount: 50,
    maxDiscount: null,
    validUntil: new Date(Date.now() + 86400_000),
    usageLimit: 1,
    usageCount: 0,
    isActive: true,
  });

  state.subscriptionPlans.set("plan-nutri", {
    id: "plan-nutri",
    name: "Nutrition Pass",
    planType: "NUTRITION_PASS",
    price: 499,
    quarterlyPrice: 1299,
    annualPrice: 3999,
    validityDays: 30,
    creditsCount: 0,
    aiScanAllowance: 5,
    foodDiscountPercent: 0,
    hasFoodBenefits: false,
    hasNutritionBenefits: true,
    hasAiScan: true,
    hasAdvancedInsights: true,
    isActive: true,
  });

  state.subscriptionPlans.set("plan-all", {
    id: "plan-all",
    name: "All Access Pass",
    planType: "ALL_ACCESS_PASS",
    price: 999,
    quarterlyPrice: 2699,
    annualPrice: 8999,
    validityDays: 30,
    creditsCount: 10,
    aiScanAllowance: 30,
    foodDiscountPercent: 15,
    hasFoodBenefits: true,
    hasNutritionBenefits: true,
    hasAiScan: true,
    hasAdvancedInsights: true,
    isActive: true,
  });

  return state;
}

let dbState = createInitialState();
let activeAuthUser: any = null;
let idSeq = 1;
const nextId = (prefix: string) => `${prefix}-${idSeq++}`;

// Simple mutex queue to serialize atomic updates/transactions in tests like DB row locks
let txChain = Promise.resolve();
function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = txChain.then(fn, fn);
  txChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function matchCouponWhere(c: any, where: any): boolean {
  if (!where) return true;
  if (where.id && c.id !== where.id) return false;
  if (where.code && c.code !== where.code) return false;
  if (where.isActive !== undefined && c.isActive !== where.isActive) return false;
  if (where.usageLimit === null && c.usageLimit !== null) return false;
  if (where.usageCount?.lt !== undefined && !(c.usageCount < where.usageCount.lt)) return false;
  if (where.OR) {
    return where.OR.some((sub: any) => matchCouponWhere(c, sub));
  }
  return true;
}

function buildPrismaMock() {
  const client: any = {
    walletTransaction: {
      create: async ({ data }: any) => {
        if (dbState.walletTransactions.has(data.idempotencyKey)) {
          throw Object.assign(new Error("Duplicate wallet entry"), { code: "P2002" });
        }
        dbState.walletTransactions.set(data.idempotencyKey, data);
        return data;
      },
    },
    user: {
      findUnique: async ({ where }: any) => {
        if (where.id) return dbState.users.get(where.id) ?? null;
        if (where.email) {
          for (const u of dbState.users.values()) {
            if (u.email === where.email) return u;
          }
        }
        return null;
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const u = await client.user.findUnique({ where });
        if (!u) throw new Error("User not found");
        return u;
      },
      updateMany: async ({ where, data }: any) => {
        const u = dbState.users.get(where.id);
        if (!u) return { count: 0 };
        if (where.passBalance?.gte !== undefined && !(u.passBalance >= where.passBalance.gte)) {
          return { count: 0 };
        }
        if (data.passBalance?.decrement !== undefined) {
          u.passBalance -= data.passBalance.decrement;
        }
        return { count: 1 };
      },
    },
    outlet: {
      findUnique: async ({ where }: any) => dbState.outlets.get(where.id) ?? null,
      findFirst: async ({ where }: any = {}) => {
        for (const o of dbState.outlets.values()) {
          if (!where || where.isAvailable === undefined || o.isAvailable === where.isAvailable) {
            return o;
          }
        }
        return null;
      },
    },
    product: {
      findMany: async ({ where }: any = {}) => {
        const res: any[] = [];
        for (const p of dbState.products.values()) {
          if (where?.isAvailable !== undefined && p.isAvailable !== where.isAvailable) continue;
          if (where?.id?.in && !where.id.in.includes(p.id)) continue;
          if (where?.OR) {
            const matched = where.OR.some((clause: any) => {
              if (clause.id?.in) return clause.id.in.includes(p.id);
              if (clause.name?.equals) {
                return p.name.toLowerCase() === clause.name.equals.toLowerCase();
              }
              return false;
            });
            if (!matched) continue;
          }
          res.push(p);
        }
        return res;
      },
    },
    coupon: {
      findUnique: async ({ where }: any) => {
        for (const c of dbState.coupons.values()) {
          if (where.id && c.id !== where.id) continue;
          if (where.code && c.code !== where.code) continue;
          if (where.isActive !== undefined && c.isActive !== where.isActive) continue;
          return { ...c };
        }
        return null;
      },
      updateMany: async ({ where, data }: any) => {
        // Yield once so concurrent promises interleave before atomic check
        await Promise.resolve();
        let count = 0;
        for (const c of dbState.coupons.values()) {
          if (matchCouponWhere(c, where)) {
            if (data.usageCount?.increment) c.usageCount += data.usageCount.increment;
            count++;
          }
        }
        return { count };
      },
    },
    order: {
      create: async ({ data }: any) => {
        const id = data.id || nextId("order");
        const order = {
          ...data,
          id,
          items: data.items?.create || [],
          outlet: dbState.outlets.get(data.outletId) || null,
          createdAt: new Date(),
        };
        dbState.orders.set(id, order);
        if (data.payment?.create) {
          const payId = nextId("pay");
          const pay = { ...data.payment.create, id: payId, orderId: id };
          dbState.payments.set(id, pay);
          order.payment = pay;
        }
        return order;
      },
      findUnique: async ({ where }: any) => {
        const o = dbState.orders.get(where.id);
        if (!o) return null;
        return {
          ...o,
          user: dbState.users.get(o.userId) || null,
          payment: dbState.payments.get(o.id) || null,
          trainer: null,
        };
      },
      findMany: async ({ where }: any) => {
        const out: any[] = [];
        for (const o of dbState.orders.values()) {
          if (where?.userId && o.userId !== where.userId) continue;
          out.push(o);
        }
        return out;
      },
      updateMany: async ({ where, data }: any) => {
        await Promise.resolve();
        const o = dbState.orders.get(where.id);
        if (!o) return { count: 0 };
        if (where.paymentStatus?.not !== undefined && o.paymentStatus === where.paymentStatus.not) {
          return { count: 0 };
        }
        Object.assign(o, data);
        return { count: 1 };
      },
    },
    payment: {
      create: async ({ data }: any) => {
        const pay = { ...data, id: nextId("pay") };
        dbState.payments.set(data.orderId, pay);
        return pay;
      },
      findUnique: async ({ where }: any) => dbState.payments.get(where.orderId) ?? null,
      updateMany: async ({ where, data }: any) => {
        await Promise.resolve();
        const p = dbState.payments.get(where.orderId);
        if (!p) return { count: 0 };
        if (where.status?.not !== undefined && p.status === where.status.not) {
          return { count: 0 };
        }
        Object.assign(p, data);
        return { count: 1 };
      },
    },
    rewardRedemption: {
      updateMany: async ({ where, data }: any) => {
        dbState.rewardRedemptions.push({ where, data });
        return { count: 0 };
      },
    },
    cart: {
      findUnique: async () => null,
      update: async () => null,
    },
    cartItem: {
      deleteMany: async () => ({ count: 0 }),
    },
    subscriptionPlan: {
      findUnique: async ({ where }: any) => dbState.subscriptionPlans.get(where.id) ?? null,
    },
    subscription: {
      findFirst: async ({ where }: any) => {
        for (const s of dbState.subscriptions.values()) {
          if (where?.userId && s.userId !== where.userId) continue;
          if (where?.status && s.status !== where.status) continue;
          return { ...s, plan: dbState.subscriptionPlans.get(s.planId) };
        }
        return null;
      },
      findUnique: async ({ where }: any) => {
        const s = dbState.subscriptions.get(where.id);
        if (!s) return null;
        return { ...s, plan: dbState.subscriptionPlans.get(s.planId) };
      },
      findUniqueOrThrow: async ({ where }: any) => {
        const s = await client.subscription.findUnique({ where });
        if (!s) throw new Error("Subscription not found");
        return s;
      },
      create: async ({ data }: any) => {
        const id = nextId("sub");
        const s = { ...data, id, createdAt: new Date() };
        dbState.subscriptions.set(id, s);
        return { ...s, plan: dbState.subscriptionPlans.get(s.planId) };
      },
      update: async ({ where, data }: any) => {
        const s = dbState.subscriptions.get(where.id);
        if (!s) throw new Error("Subscription not found");
        Object.assign(s, data);
        return { ...s, plan: dbState.subscriptionPlans.get(s.planId) };
      },
      updateMany: async ({ where, data }: any) => {
        await Promise.resolve();
        let count = 0;
        for (const s of dbState.subscriptions.values()) {
          if (where.id && s.id !== where.id) continue;
          if (where.userId && s.userId !== where.userId) continue;
          if (where.status && s.status !== where.status) continue;
          if (where.endDate?.gte && !(s.endDate >= where.endDate.gte)) continue;
          if (where.aiScansUsed?.lt !== undefined && !(s.aiScansUsed < where.aiScansUsed.lt)) {
            continue;
          }
          if (data.aiScansUsed?.increment) {
            s.aiScansUsed += data.aiScansUsed.increment;
          }
          count++;
        }
        return { count };
      },
    },
    subscriptionPayment: {
      findUnique: async ({ where }: any) => {
        for (const sp of dbState.subscriptionPayments.values()) {
          if (where.id && sp.id !== where.id) continue;
          if (where.razorpayOrderId && sp.razorpayOrderId !== where.razorpayOrderId) continue;
          if (where.idempotencyKey && sp.idempotencyKey !== where.idempotencyKey) continue;
          return { ...sp, plan: dbState.subscriptionPlans.get(sp.planId) };
        }
        return null;
      },
      create: async ({ data }: any) => {
        if (data.idempotencyKey) {
          for (const sp of dbState.subscriptionPayments.values()) {
            if (sp.idempotencyKey === data.idempotencyKey) {
              const err: any = new Error("Unique constraint failed");
              err.code = "P2002";
              throw err;
            }
          }
        }
        const id = nextId("subpay");
        const sp = { ...data, id };
        dbState.subscriptionPayments.set(id, sp);
        return sp;
      },
      update: async ({ where, data }: any) => {
        const sp = dbState.subscriptionPayments.get(where.id);
        if (!sp) throw new Error("SubscriptionPayment not found");
        Object.assign(sp, data);
        return sp;
      },
      updateMany: async ({ where, data }: any) => {
        await Promise.resolve();
        let count = 0;
        for (const sp of dbState.subscriptionPayments.values()) {
          if (where.id && sp.id !== where.id) continue;
          if (where.status?.not !== undefined && sp.status === where.status.not) continue;
          if (where.status && typeof where.status === "string" && sp.status !== where.status) continue;
          Object.assign(sp, data);
          count++;
        }
        return { count };
      },
    },
    subscriptionUsageRecord: {
      create: async ({ data }: any) => {
        const rec = { ...data, id: nextId("usage") };
        dbState.subscriptionUsageRecords.push(rec);
        return rec;
      },
    },
    subscriptionAuditLog: {
      create: async ({ data }: any) => {
        const log = { ...data, id: nextId("audit") };
        dbState.subscriptionAuditLogs.push(log);
        return log;
      },
    },
    $transaction: async (fn: (tx: any) => Promise<any>) => {
      // Snapshot rollback support on error
      return withLock(async () => {
        const snapshotUsers = new Map(
          Array.from(dbState.users.entries()).map(([k, v]) => [k, { ...v }])
        );
        const snapshotCoupons = new Map(
          Array.from(dbState.coupons.entries()).map(([k, v]) => [k, { ...v }])
        );
        const snapshotOrders = new Map(
          Array.from(dbState.orders.entries()).map(([k, v]) => [k, { ...v }])
        );
        const snapshotLedger = new Map(dbState.walletTransactions);
        const snapshotPayments = new Map(
          Array.from(dbState.payments.entries()).map(([k, v]) => [k, { ...v }])
        );
        const snapshotSubs = new Map(
          Array.from(dbState.subscriptions.entries()).map(([k, v]) => [k, { ...v }])
        );
        const snapshotSubPays = new Map(
          Array.from(dbState.subscriptionPayments.entries()).map(([k, v]) => [k, { ...v }])
        );
        try {
          return await fn(client);
        } catch (err) {
          dbState.users = snapshotUsers;
          dbState.coupons = snapshotCoupons;
          dbState.orders = snapshotOrders;
          dbState.walletTransactions = snapshotLedger;
          dbState.payments = snapshotPayments;
          dbState.subscriptions = snapshotSubs;
          dbState.subscriptionPayments = snapshotSubPays;
          throw err;
        }
      });
    },
  };
  return client;
}

function installMocks() {
  const prismaMock = buildPrismaMock();
  const prismaPath = require.resolve(path.join(ROOT, "lib/prisma"));
  require.cache[prismaPath] = {
    id: prismaPath,
    filename: prismaPath,
    loaded: true,
    exports: {
      prisma: prismaMock,
      withDbRetry: async <T>(fn: () => Promise<T>) => fn(),
    },
  } as any;

  const mobileAuthPath = require.resolve(path.join(ROOT, "lib/mobile-auth"));
  require.cache[mobileAuthPath] = {
    id: mobileAuthPath,
    filename: mobileAuthPath,
    loaded: true,
    exports: {
      getMobileAuthUser: async () => activeAuthUser,
    },
  } as any;

  const nextAuthPath = require.resolve("next-auth");
  require.cache[nextAuthPath] = {
    id: nextAuthPath,
    filename: nextAuthPath,
    loaded: true,
    exports: {
      getServerSession: async () => (activeAuthUser ? { user: activeAuthUser } : null),
    },
  } as any;

  const authOptionsPath = require.resolve(path.join(ROOT, "lib/auth"));
  require.cache[authOptionsPath] = {
    id: authOptionsPath,
    filename: authOptionsPath,
    loaded: true,
    exports: { authOptions: {} },
  } as any;

  const referralPath = require.resolve(path.join(ROOT, "services/referral.service"));
  require.cache[referralPath] = {
    id: referralPath,
    filename: referralPath,
    loaded: true,
    exports: {
      processTrainerReferralOnPaymentSuccess: async (...args: any[]) => {
        dbState.referralCalls.push(args);
      },
      activateTrainerReferralOnSubscription: async (uid: string) => {
        dbState.subReferralCalls.push(uid);
      },
    },
  } as any;

  const rewardsPath = require.resolve(path.join(ROOT, "services/rewards.service"));
  require.cache[rewardsPath] = {
    id: rewardsPath,
    filename: rewardsPath,
    loaded: true,
    exports: {
      awardPurchaseFuelPoints: async (orderId: string) => {
        dbState.fuelPointCalls.push(orderId);
        return { awarded: true, points: 10 };
      },
    },
  } as any;

  const nutritionPath = require.resolve(path.join(ROOT, "services/nutrition.service"));
  require.cache[nutritionPath] = {
    id: nutritionPath,
    filename: nutritionPath,
    loaded: true,
    exports: {
      syncCompletedOrderToNutritionDiary: async () => {},
    },
  } as any;

  // Register deterministic offline Razorpay test client (zero network calls)
  const { setRazorpayClientForTest } = require(path.join(ROOT, "lib/razorpay"));
  const mockRzpOrders = new Map<string, any>();
  setRazorpayClientForTest({
    keyId: process.env.RAZORPAY_KEY_ID,
    orders: {
      create: async (params: any) => {
        const order = {
          id: `order_test_${nextId("rzp")}`,
          entity: "order",
          amount: params.amount,
          amount_paid: 0,
          amount_due: params.amount,
          currency: params.currency || "INR",
          receipt: params.receipt,
          status: "created",
          attempts: 0,
          notes: params.notes || {},
          created_at: Math.floor(Date.now() / 1000),
          keyId: process.env.RAZORPAY_KEY_ID,
        };
        mockRzpOrders.set(order.id, order);
        return order;
      },
      fetch: async (orderId: string) => {
        const existing = mockRzpOrders.get(orderId);
        if (!existing) throw new Error(`Mock Razorpay order not found: ${orderId}`);
        return { ...existing, status: "paid", amount_paid: existing.amount, amount_due: 0 };
      },
    },
    payments: {
      fetch: async (paymentId: string) => ({
        id: paymentId,
        entity: "payment",
        amount: 10000,
        currency: "INR",
        status: "captured",
        order_id: null,
        captured: true,
      }),
      refund: async (paymentId: string, params?: any) => ({
        id: `rfnd_test_${nextId("rfnd")}`,
        entity: "refund",
        amount: params?.amount || 10000,
        currency: "INR",
        payment_id: paymentId,
        status: "processed",
        created_at: Math.floor(Date.now() / 1000),
      }),
    },
  });
}

function jsonReq(url: string, method: string, body?: any, ip = "10.0.0.1"): Request {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

async function runTests() {
  installMocks();

  const mobileOrdersRoute = require(path.join(ROOT, "app/api/mobile/orders/route.ts"));
  const mobileOrdersVerifyRoute = require(path.join(ROOT, "app/api/mobile/orders/verify/route.ts"));
  const walletCheckoutRoute = require(path.join(ROOT, "app/api/mobile/orders/wallet-checkout/route.ts"));
  const mobileCouponsRoute = require(path.join(ROOT, "app/api/mobile/coupons/validate/route.ts"));
  const webVerifyRoute = require(path.join(ROOT, "app/api/payments/verify/route.ts"));
  const paymentService = require(path.join(ROOT, "services/payment.service.ts"));
  const orderService = require(path.join(ROOT, "services/order.service.ts"));
  const subService = require(path.join(ROOT, "services/subscription.service.ts"));
  const entitlementService = require(path.join(ROOT, "services/subscription-entitlement.service.ts"));

  // =========================================================================
  // 1. Mobile Orders GET/POST Auth, IDOR, Pricing & Coupon Atomic Limit
  // =========================================================================
  console.log("1. Testing /api/mobile/orders auth, IDOR, pricing & coupon limits...");
  dbState = createInitialState();
  activeAuthUser = null;

  const getUnauth = await mobileOrdersRoute.GET(
    new Request("http://localhost/api/mobile/orders?userId=user-b&email=b@test.local")
  );
  assert.equal(getUnauth.status, 401, "Unauthenticated GET /api/mobile/orders must return 401");

  const postUnauth = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "prod-bowl", quantity: 1 }],
      user: { email: "b@test.local" },
    })
  );
  assert.equal(postUnauth.status, 401, "Unauthenticated POST /api/mobile/orders with body.user.email must return 401");

  activeAuthUser = { id: "user-a", email: "a@test.local", role: "CUSTOMER" };

  // Reject invalid quantities
  for (const badQty of [0, -2, 1.5, 51, "2"]) {
    const r = await mobileOrdersRoute.POST(
      jsonReq("http://localhost/api/mobile/orders", "POST", {
        items: [{ productId: "prod-bowl", quantity: badQty }],
      })
    );
    assert.equal(r.status, 400, `Invalid quantity ${badQty} must return 400`);
  }

  // Reject unknown product (no dbProducts[0] fallback)
  const badProdRes = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "non-existent-id", quantity: 1 }],
    })
  );
  assert.equal(badProdRes.status, 400, "Unknown product must return 400 instead of falling back");

  // Reject another user's private coupon
  const privCouponOrderRes = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "prod-bowl", quantity: 1 }],
      couponCode: "PRIV-USERB",
    })
  );
  assert.equal(privCouponOrderRes.status, 400, "Using another user's coupon must return 400");

  // Tampered client price/discount/totalAmount must be ignored; maxDiscount (60) enforced
  // prod-bowl = 300 * 1 = 300; SINGLE50 = 50% capped at maxDiscount 60 => totalBill = 240; walletUsed = 100 => finalPayable = 140
  const validOrderRes = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "prod-bowl", quantity: 1, price: 1 }],
      discount: 299,
      totalAmount: 1,
      couponCode: "SINGLE50",
      walletUsed: 100,
    })
  );
  assert.equal(validOrderRes.status, 200);
  const validOrderJson = await validOrderRes.json();
  assert.equal(validOrderJson.finalPayable, 140, "Server must compute 300 - 60 - 100 = 140");
  assert.equal(validOrderJson.order.subtotal, 300);
  assert.equal(validOrderJson.order.discount, 60);
  assert.equal(
    dbState.coupons.get("SINGLE50").usageCount,
    0,
    "Unpaid PENDING Razorpay order must NOT increment coupon.usageCount before payment verification"
  );

  // Built-in promos (WELCOME10, FIT50) must work at order checkout even without DB rows
  const builtInPromoOrderRes = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "prod-bowl", quantity: 1 }],
      couponCode: "FIT50",
    })
  );
  assert.equal(builtInPromoOrderRes.status, 200, "Built-in FIT50 promo must resolve at checkout without DB row");
  const builtInPromoOrderJson = await builtInPromoOrderRes.json();
  assert.equal(builtInPromoOrderJson.discount, 50);
  assert.equal(builtInPromoOrderJson.finalPayable, 250);

  // Second PENDING Razorpay attempt using SINGLE50 while first is still unpaid (to test atomic verify lock)
  const pendingReuseOrderRes = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "prod-bowl", quantity: 1 }],
      couponCode: "SINGLE50",
    })
  );
  assert.equal(pendingReuseOrderRes.status, 200);
  const pendingReuseOrderJson = await pendingReuseOrderRes.json();

  // =========================================================================
  // 2. Cross-Order Signature Replay, Client walletUsed Override, TOCTOU & Negative Balance
  // =========================================================================
  console.log("2. Testing cross-order replay, walletUsed override, negative balance & verify TOCTOU...");
  const orderId1 = validOrderJson.orderId;
  const rzpOrderId1 = validOrderJson.razorpayOrderId;

  // Create a second order for user-a with a different razorpayOrderId
  const order2Res = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "prod-bowl", quantity: 2 }],
    })
  );
  const order2Json = await order2Res.json();

  // Cross-order replay: pass order2's razorpayOrderId when verifying order1
  const replayMobileRes = await mobileOrdersVerifyRoute.POST(
    jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
      orderId: orderId1,
      razorpayOrderId: order2Json.razorpayOrderId,
      razorpayPaymentId: "pay_replay",
      razorpaySignature: signRazorpay(order2Json.razorpayOrderId, "pay_replay"),
    })
  );
  assert.equal(replayMobileRes.status, 400, "Mismatched razorpayOrderId must return 400 in mobile verify");

  const replayWebRes = await webVerifyRoute.POST(
    jsonReq("http://localhost/api/payments/verify", "POST", {
      orderId: orderId1,
      razorpayOrderId: order2Json.razorpayOrderId,
      razorpayPaymentId: "pay_replay",
      razorpaySignature: signRazorpay(order2Json.razorpayOrderId, "pay_replay"),
    })
  );
  assert.equal(replayWebRes.status, 400, "Mismatched razorpayOrderId must return 400 in web verify");

  // Concurrent verify calls on orderId1 WITH malicious client walletUsed: 0.01 override
  const sigOrder1 = signRazorpay(rzpOrderId1, "pay_ok_1");
  const [v1, v2] = await Promise.all([
    mobileOrdersVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
        orderId: orderId1,
        razorpayOrderId: rzpOrderId1,
        razorpayPaymentId: "pay_ok_1",
        razorpaySignature: sigOrder1,
        walletUsed: 0.01,
      })
    ),
    mobileOrdersVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
        orderId: orderId1,
        razorpayOrderId: rzpOrderId1,
        razorpayPaymentId: "pay_ok_1",
        razorpaySignature: sigOrder1,
        walletUsed: 0.01,
      })
    ),
  ]);
  assert.equal(v1.status, 200);
  assert.equal(v2.status, 200);
  assert.deepEqual([...dbState.walletTransactions.values()], [{
    userId: "user-a",
    type: "ORDER_DEBIT",
    referenceType: "ORDER",
    referenceId: orderId1,
    amount: -100,
    balanceBefore: 500,
    balanceAfter: 400,
    idempotencyKey: `ORDER_DEBIT:${orderId1}`,
  }], "Concurrent verification must post exactly one debit");
  assert.equal(
    dbState.users.get("user-a").passBalance,
    400,
    "Server-stored PARTIAL_WALLET:100 must be deducted ONCE (500 -> 400), ignoring client walletUsed=0.01"
  );
  assert.equal(
    dbState.fuelPointCalls.filter((id) => id === orderId1).length,
    1,
    "FuelPoints must be awarded only once on concurrent verify"
  );
  assert.equal(
    dbState.coupons.get("SINGLE50").usageCount,
    1,
    "Verify must atomically increment single-use coupon usageCount ONCE"
  );

  // Verifying the competing pending order with exhausted SINGLE50 must be rejected with 400
  const pendingReuseSig = signRazorpay(pendingReuseOrderJson.razorpayOrderId, "pay_reuse_fail");
  const pendingReuseVerifyRes = await mobileOrdersVerifyRoute.POST(
    jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
      orderId: pendingReuseOrderJson.orderId,
      razorpayOrderId: pendingReuseOrderJson.razorpayOrderId,
      razorpayPaymentId: "pay_reuse_fail",
      razorpaySignature: pendingReuseSig,
    })
  );
  assert.equal(pendingReuseVerifyRes.status, 400, "Second pending order with exhausted single-use coupon must fail verify");

  // New order attempt using exhausted SINGLE50 (usageLimit: 1) must be rejected
  const reusedCouponRes = await mobileOrdersRoute.POST(
    jsonReq("http://localhost/api/mobile/orders", "POST", {
      items: [{ productId: "prod-bowl", quantity: 1 }],
      couponCode: "SINGLE50",
    })
  );
  assert.equal(reusedCouponRes.status, 400, "Exhausted coupon must be rejected");

  // GET /api/mobile/orders must hide abandoned/unpaid Razorpay PENDING attempts and return only paid orders
  const getOrdersRes = await mobileOrdersRoute.GET(
    new Request("http://localhost/api/mobile/orders")
  );
  assert.equal(getOrdersRes.status, 200);
  const getOrdersJson = await getOrdersRes.json();
  assert.equal(
    getOrdersJson.orders.length,
    1,
    "GET /api/mobile/orders must hide unpaid PENDING Razorpay orders"
  );
  assert.equal(getOrdersJson.orders[0].id, orderId1);

  // Negative balance guard in services/payment.service.ts
  dbState.orders.set("ord-overdraft", {
    id: "ord-overdraft",
    orderNumber: "NF-OVD",
    userId: "user-a",
    outletId: "outlet-1",
    status: "ORDER_PLACED",
    subtotal: 1000,
    discount: 0,
    totalAmount: 100,
    paymentStatus: "PENDING",
    paymentMethod: "PARTIAL_WALLET:900", // user-a only has 400
    trainerId: null,
  });
  dbState.payments.set("ord-overdraft", {
    id: "pay-overdraft",
    orderId: "ord-overdraft",
    razorpayOrderId: "rzp_ovd_1",
    amount: 100,
    status: "PENDING",
    method: "RAZORPAY_WALLET:900",
  });

  await assert.rejects(
    () =>
      paymentService.verifyAndCompletePayment({
        orderId: "ord-overdraft",
        razorpayOrderId: "rzp_ovd_1",
        razorpayPaymentId: "pay_ovd",
        razorpaySignature: signRazorpay("rzp_ovd_1", "pay_ovd"),
        walletUsed: 1, // ignored
      }),
    /Insufficient wallet balance/i
  );
  assert.equal(dbState.users.get("user-a").passBalance, 400, "Balance must never go negative");
  assert.equal(dbState.walletTransactions.size, 1, "Rejected payments must not post debits");
  assert.equal(dbState.orders.get("ord-overdraft").paymentStatus, "PENDING", "Order must roll back to PENDING");

  // =========================================================================
  // 3. Wallet Checkout: Quantity, maxDiscount, Concurrent Coupon & FuelPoints
  // =========================================================================
  console.log("3. Testing wallet-checkout & order.service coupon atomic limits...");
  dbState = createInitialState();
  activeAuthUser = { id: "user-b", email: "b@test.local", role: "CUSTOMER" };

  // Invalid quantity must return 400 (no silent default to 1)
  const badWalletQty = await walletCheckoutRoute.POST(
    jsonReq("http://localhost/api/mobile/orders/wallet-checkout", "POST", {
      items: [{ productId: "prod-bowl", quantity: 0 }],
    })
  );
  assert.equal(badWalletQty.status, 400, "wallet-checkout must reject quantity 0");

  // Concurrent wallet-checkout with SINGLE50 (usageLimit: 1) -> only 1 succeeds
  const [wc1, wc2] = await Promise.all([
    walletCheckoutRoute.POST(
      jsonReq("http://localhost/api/mobile/orders/wallet-checkout", "POST", {
        items: [{ productId: "prod-bowl", quantity: 1 }],
        couponCode: "SINGLE50",
      })
    ),
    walletCheckoutRoute.POST(
      jsonReq("http://localhost/api/mobile/orders/wallet-checkout", "POST", {
        items: [{ productId: "prod-bowl", quantity: 1 }],
        couponCode: "SINGLE50",
      })
    ),
  ]);
  const wcStatuses = [wc1.status, wc2.status].sort();
  assert.deepEqual(wcStatuses, [200, 400], "Concurrent wallet-checkout must allow only 1 coupon redemption");
  const wcSuccess = wc1.status === 200 ? await wc1.json() : await wc2.json();
  assert.equal(wcSuccess.order.discount, 60, "wallet-checkout must enforce maxDiscount=60");
  assert.equal(wcSuccess.walletUsed, 240);
  assert.deepEqual([...dbState.walletTransactions.values()], [{
    userId: "user-b",
    type: "ORDER_DEBIT",
    referenceType: "ORDER",
    referenceId: wcSuccess.orderId,
    amount: -240,
    balanceBefore: 1000,
    balanceAfter: 760,
    idempotencyKey: `ORDER_DEBIT:${wcSuccess.orderId}`,
  }], "Only the successful checkout posts a debit");
  assert.equal(dbState.users.get("user-b").passBalance, 760);
  assert.equal(dbState.fuelPointCalls.includes(wcSuccess.orderId), true, "wallet-checkout must award FuelPoints");

  // order.service.createOrder concurrent coupon limit check
  dbState.coupons.get("SINGLE50").usageCount = 0;
  const osResults = await Promise.allSettled([
    orderService.createOrder({
      userId: "user-b",
      outletId: "outlet-1",
      items: [{ productId: "prod-bowl", quantity: 1 }],
      couponCode: "SINGLE50",
    }),
    orderService.createOrder({
      userId: "user-b",
      outletId: "outlet-1",
      items: [{ productId: "prod-bowl", quantity: 1 }],
      couponCode: "SINGLE50",
    }),
  ]);
  const osFulfilled = osResults.filter((r) => r.status === "fulfilled");
  const osRejected = osResults.filter((r) => r.status === "rejected");
  assert.equal(osFulfilled.length, 2);
  assert.equal(osRejected.length, 0);
  assert.equal(dbState.coupons.get("SINGLE50").usageCount, 0, "Unpaid orders do not burn coupons");
  const captures = await Promise.allSettled(osFulfilled.map(async result => {
    const { order, payment } = result.value;
    const paymentId = "pay_" + order.id;
    return paymentService.verifyAndCompletePayment({
      orderId: order.id,
      razorpayOrderId: payment.razorpayOrderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signRazorpay(payment.razorpayOrderId, paymentId),
    });
  }));
  assert.equal(captures.filter(r => r.status === "fulfilled").length, 1);
  assert.equal(dbState.coupons.get("SINGLE50").usageCount, 1);

  // =========================================================================
  // 4. Mobile Coupon Validation: Ownership & Rate Limit
  // =========================================================================
  console.log("4. Testing /api/mobile/coupons/validate ownership & rate limiting...");
  activeAuthUser = { id: "user-a", email: "a@test.local", role: "CUSTOMER" };
  const wrongUserCoupon = await mobileCouponsRoute.POST(
    jsonReq(
      "http://localhost/api/mobile/coupons/validate",
      "POST",
      { code: "PRIV-USERB", cartTotal: 300 },
      "192.168.10.1"
    )
  );
  assert.equal(wrongUserCoupon.status, 403, "User A cannot validate User B's private coupon");

  activeAuthUser = { id: "user-b", email: "b@test.local", role: "CUSTOMER" };
  const ownerCoupon = await mobileCouponsRoute.POST(
    jsonReq(
      "http://localhost/api/mobile/coupons/validate",
      "POST",
      { code: "PRIV-USERB", cartTotal: 300 },
      "192.168.10.2"
    )
  );
  assert.equal(ownerCoupon.status, 200, "Owner User B can validate their own private coupon");

  let got429 = false;
  for (let i = 0; i < 25; i++) {
    const rlRes = await mobileCouponsRoute.POST(
      jsonReq(
        "http://localhost/api/mobile/coupons/validate",
        "POST",
        { code: "WELCOME10", cartTotal: 300 },
        "192.168.10.99"
      )
    );
    if (rlRes.status === 429) {
      got429 = true;
      break;
    }
  }
  assert.equal(got429, true, "Mobile coupon validate must rate-limit with 429");

  // =========================================================================
  // 5. Subscription Upgrade Credit, Idempotency Key & Verify TOCTOU
  // =========================================================================
  console.log("5. Testing subscription upgrade credit, idempotencyKey & verify TOCTOU...");
  dbState = createInitialState();
  const now = new Date();
  const annualStart = new Date(now.getTime() - 5 * 86400_000);
  const annualEnd = new Date(now.getTime() + 360 * 86400_000); // 365-day ANNUAL plan
  dbState.subscriptions.set("sub-annual-1", {
    id: "sub-annual-1",
    userId: "user-a",
    planId: "plan-nutri",
    billingPeriod: "ANNUAL",
    startDate: annualStart,
    endDate: annualEnd,
    status: "ACTIVE",
    aiScansUsed: 0,
    autoRenew: true,
    createdAt: annualStart,
  });

  // Upgrade to plan-all MONTHLY (999).
  // Old buggy formula: 360 * (499 / 30) * 0.5 = 2994 -> clamped to 899!
  // Fixed formula: 360 * (3999 / 365) * 0.5 = 1972 -> wait: wait, for MONTHLY target (999) 1972 clamps to 899,
  // so test upgrading to plan-all ANNUAL (8999)!
  // Old buggy: 360 * (499 / 30) * 0.5 = 2994. Fixed: 360 * (3999 / 365) * 0.5 = 1972 (actual 50% of unused 3999!).
  const checkout1 = await subService.createSubscriptionCheckout({
    userId: "user-a",
    planId: "plan-all",
    billingPeriod: "ANNUAL",
    idempotencyKey: "sub-idem-123",
  });
  assert.equal(checkout1.upgradeCredit, 1972, "Upgrade credit must use actual ANNUAL duration & price");

  // Reusing same idempotencyKey returns existing checkout without creating a 2nd record
  const checkoutDup = await subService.createSubscriptionCheckout({
    userId: "user-a",
    planId: "plan-all",
    billingPeriod: "ANNUAL",
    idempotencyKey: "sub-idem-123",
  });
  assert.equal(checkoutDup.paymentRecordId, checkout1.paymentRecordId);
  assert.equal(dbState.subscriptionPayments.size, 1);

  // Concurrent verifyAndActivateSubscription must only create ONE Subscription & trigger referral ONCE
  const sigSub1 = signRazorpay(checkout1.razorpayOrderId, "pay_sub_1");
  const [sv1, sv2] = await Promise.all([
    subService.verifyAndActivateSubscription({
      userId: "user-a",
      razorpayOrderId: checkout1.razorpayOrderId,
      razorpayPaymentId: "pay_sub_1",
      razorpaySignature: sigSub1,
    }),
    subService.verifyAndActivateSubscription({
      userId: "user-a",
      razorpayOrderId: checkout1.razorpayOrderId,
      razorpayPaymentId: "pay_sub_1",
      razorpaySignature: sigSub1,
    }),
  ]);
  assert.equal(sv1.success, true);
  assert.equal(sv2.success, true);
  assert.equal(dbState.subscriptions.size, 2, "Only 1 new Subscription row may be created (1 old + 1 new)");
  assert.equal(dbState.subReferralCalls.length, 1, "Trainer referral must activate only once");

  // =========================================================================
  // 6. Subscription Entitlement Atomic AI Scan Quota Cap
  // =========================================================================
  console.log("6. Testing recordAiScanUsage atomic quota cap under concurrency...");
  dbState = createInitialState();
  dbState.subscriptions.set("sub-quota", {
    id: "sub-quota",
    userId: "user-a",
    planId: "plan-nutri", // aiScanAllowance = 5
    billingPeriod: "MONTHLY",
    startDate: new Date(Date.now() - 86400_000),
    endDate: new Date(Date.now() + 29 * 86400_000),
    status: "ACTIVE",
    aiScansUsed: 4, // Only 1 scan left!
    autoRenew: true,
    createdAt: new Date(),
  });

  const scanResults = await Promise.allSettled([
    entitlementService.recordAiScanUsage("user-a", "sub-quota", { meal: "A" }),
    entitlementService.recordAiScanUsage("user-a", "sub-quota", { meal: "B" }),
  ]);
  const scanOk = scanResults.filter((r) => r.status === "fulfilled");
  const scanFail = scanResults.filter((r) => r.status === "rejected");
  assert.equal(scanOk.length, 1, "Only 1 concurrent scan may succeed when 1 quota remains");
  assert.equal(scanFail.length, 1, "2nd concurrent scan must fail with EntitlementError");
  assert.equal(dbState.subscriptions.get("sub-quota").aiScansUsed, 5, "aiScansUsed must never exceed allowance");
  assert.equal(dbState.subscriptionUsageRecords.length, 1);

  console.log("ALL PAYMENT/SECURITY REGRESSION TESTS PASSED!");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
