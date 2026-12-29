/**
 * Priority 6 Adversarial & Readiness Security Test Suite (100% Offline / Isolated Mocks)
 *
 * Tests all 13 required adversarial scenarios against real route handlers, services,
 * and security helpers with in-memory stateful Prisma + Razorpay + Upstash + fetch mocks.
 * NEVER connects to live Neon DB, live Razorpay, live Upstash, or live Resend.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import Module from "node:module";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");

// Non-demo test credentials (never production, never demo_* placeholders)
(process.env as any).NODE_ENV = "test";
process.env.TRUST_PROXY = "1"; // Test fixture simulates a trusted reverse proxy.
process.env.RAZORPAY_KEY_ID = "rzp_test_adv_suite_2026";
process.env.RAZORPAY_KEY_SECRET = "adv_rzp_key_secret_987654321";
process.env.RAZORPAY_WEBHOOK_SECRET = "adv_rzp_webhook_secret_123456789";
process.env.NEXTAUTH_SECRET = "adv_nextauth_secret_for_offline_tests_2026";
process.env.AUTH_SECRET = process.env.NEXTAUTH_SECRET;
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;
delete process.env.RESEND_API_KEY;

// ---------------------------------------------------------------------------
// 1. Module alias resolution (@/*) & deterministic offline mocks
// ---------------------------------------------------------------------------

const originalResolveFilename = (Module as any)._resolveFilename;
const MOCK_MODULES: Record<string, any> = {};

(Module as any)._resolveFilename = function (
  request: string,
  parent: any,
  isMain: boolean,
  options: any
) {
  if (request in MOCK_MODULES) {
    return request;
  }
  if (request.startsWith("@/")) {
    const mapped = path.join(ROOT, request.slice(2));
    return originalResolveFilename.call(this, mapped, parent, isMain, options);
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

function registerMock(id: string, exportsObj: any) {
  MOCK_MODULES[id] = exportsObj;
  require.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports: exportsObj,
  } as any;
  if (id.startsWith("@/")) {
    const resolved = originalResolveFilename.call(Module, path.join(ROOT, id.slice(2)), null, false, undefined);
    require.cache[resolved] = {
      id: resolved,
      filename: resolved,
      loaded: true,
      exports: exportsObj,
    } as any;
  }
}

// ---------------------------------------------------------------------------
// 2. Stateful In-Memory DB & External Service Mocks
// ---------------------------------------------------------------------------

interface MockState {
  users: Map<string, any>;
  gyms: Map<string, any>;
  outlets: Map<string, any>;
  products: Map<string, any>;
  coupons: Map<string, any>;
  orders: Map<string, any>;
  payments: Map<string, any>;
  webhookEvents: Map<string, any>;
  walletTransactions: Map<string, any>;
  subscriptionPlans: Map<string, any>;
  subscriptions: Map<string, any>;
  subscriptionPayments: Map<string, any>;
  subscriptionAuditLogs: any[];
  dietitianProfiles: Map<string, any>;
  consultations: Map<string, any>;
  consultationMessages: any[];
  dietPlans: any[];
  trainers: Map<string, any>;
  trainerReferrals: Map<string, any>;
  passwordResetTokens: Map<string, any>;
  fuelPointCalls: string[];
  referralCalls: any[];
  subReferralCalls: string[];
  rzpOrders: Map<string, any>;
  rzpPayments: Map<string, any>;
  activeSessionUser: any;
  activeMobileUser: any;
  failNextUserUpdateError: Error | null;
  includePasswordResetDelegate: boolean;
}

let idCounter = 1;
const nextId = (prefix: string) => `${prefix}-${idCounter++}`;

function createInitialState(): MockState {
  const s: MockState = {
    users: new Map(),
    gyms: new Map(),
    outlets: new Map(),
    products: new Map(),
    coupons: new Map(),
    orders: new Map(),
    payments: new Map(),
    webhookEvents: new Map(),
    walletTransactions: new Map(),
    subscriptionPlans: new Map(),
    subscriptions: new Map(),
    subscriptionPayments: new Map(),
    subscriptionAuditLogs: [],
    dietitianProfiles: new Map(),
    consultations: new Map(),
    consultationMessages: [],
    dietPlans: [],
    trainers: new Map(),
    trainerReferrals: new Map(),
    passwordResetTokens: new Map(),
    fuelPointCalls: [],
    referralCalls: [],
    subReferralCalls: [],
    rzpOrders: new Map(),
    rzpPayments: new Map(),
    activeSessionUser: null,
    activeMobileUser: null,
    failNextUserUpdateError: null,
    includePasswordResetDelegate: true,
  };

  s.gyms.set("gym-1", { id: "gym-1", name: "Gym One", isActive: true });
  s.outlets.set("outlet-A", {
    id: "outlet-A",
    name: "Outlet A",
    gymId: "gym-1",
    isActive: true,
    isAvailable: true,
    gym: { id: "gym-1", name: "Gym One" },
  });
  s.outlets.set("outlet-B", {
    id: "outlet-B",
    name: "Outlet B",
    gymId: "gym-1",
    isActive: true,
    isAvailable: true,
    gym: { id: "gym-1", name: "Gym One" },
  });

  s.products.set("prod-bowl", {
    id: "prod-bowl",
    name: "High Protein Bowl",
    price: 300,
    protein: 36,
    calories: 480,
    imageUrl: "/bowl.png",
    isAvailable: true,
    isVeg: true,
  });

  s.users.set("cust-1", {
    id: "cust-1",
    name: "Customer One",
    email: "cust1@nutriflexs.com",
    role: "CUSTOMER",
    passBalance: 500,
    selectedGymId: "gym-1",
    selectedOutletId: "outlet-A",
    tokenVersion: 0,
    isActive: true,
    passwordHash: "scrypt:dummy:dummy",
  });
  s.users.set("cust-2", {
    id: "cust-2",
    name: "Customer Two",
    email: "cust2@nutriflexs.com",
    role: "CUSTOMER",
    passBalance: 300,
    selectedGymId: "gym-1",
    selectedOutletId: "outlet-A",
    tokenVersion: 0,
    isActive: true,
    passwordHash: "scrypt:dummy:dummy",
  });
  s.users.set("admin-1", {
    id: "admin-1",
    name: "Admin User",
    email: "admin@nutriflexs.com",
    role: "ADMIN",
    passBalance: 0,
    selectedGymId: "gym-1",
    selectedOutletId: "outlet-A",
    tokenVersion: 0,
    isActive: true,
  });
  s.users.set("kitchen-a", {
    id: "kitchen-a",
    name: "Kitchen A",
    email: "kitchen-a@nutriflexs.com",
    role: "KITCHEN",
    passBalance: 0,
    selectedGymId: "gym-1",
    selectedOutletId: "outlet-A",
    tokenVersion: 0,
    isActive: true,
  });
  s.users.set("trainer-1", {
    id: "trainer-1",
    name: "Trainer One",
    email: "trainer1@nutriflexs.com",
    role: "TRAINER",
    passBalance: 0,
    selectedGymId: null,
    selectedOutletId: null,
    tokenVersion: 0,
    isActive: true,
  });
  s.users.set("trainer-2", {
    id: "trainer-2",
    name: "Trainer Two",
    email: "trainer2@nutriflexs.com",
    role: "TRAINER",
    passBalance: 0,
    selectedGymId: null,
    selectedOutletId: null,
    tokenVersion: 0,
    isActive: true,
  });
  s.users.set("diet-approved", {
    id: "diet-approved",
    name: "Dr. Approved",
    email: "diet-approved@nutriflexs.com",
    role: "DIETITIAN",
    passBalance: 0,
    selectedGymId: null,
    selectedOutletId: null,
    tokenVersion: 0,
    isActive: true,
  });
  s.users.set("diet-pending", {
    id: "diet-pending",
    name: "Dr. Pending",
    email: "diet-pending@nutriflexs.com",
    role: "DIETITIAN",
    passBalance: 0,
    selectedGymId: null,
    selectedOutletId: null,
    tokenVersion: 0,
    isActive: true,
  });

  s.dietitianProfiles.set("prof-approved", {
    id: "prof-approved",
    userId: "diet-approved",
    fullName: "Dr. Approved",
    consultationFee: 599,
    isVerified: true,
    verificationStatus: "APPROVED",
  });
  s.dietitianProfiles.set("prof-pending", {
    id: "prof-pending",
    userId: "diet-pending",
    fullName: "Dr. Pending",
    consultationFee: 499,
    isVerified: false,
    verificationStatus: "PENDING",
  });

  s.trainers.set("tr-1", { id: "tr-1", userId: "trainer-1" });
  s.trainers.set("tr-2", { id: "tr-2", userId: "trainer-2" });
  s.trainerReferrals.set("ref-2", { id: "ref-2", trainerId: "tr-2", userId: "cust-2" });

  s.subscriptionPlans.set("plan-pro", {
    id: "plan-pro",
    name: "Pro Pass",
    planType: "ALL_ACCESS_PASS",
    price: 999,
    quarterlyPrice: 2699,
    annualPrice: 8999,
    validityDays: 30,
    creditsCount: 10,
    aiScanAllowance: 30,
    isActive: true,
  });

  return s;
}

let db = createInitialState();

// Mutex queue to serialize Prisma transactions like DB row locks, plus snapshot rollback
let txQueue = Promise.resolve();
function withTxLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = txQueue.then(fn, fn);
  txQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function findUserByWhere(where: any): any | null {
  if (!where) return null;
  if (where.id) return db.users.get(where.id) ?? null;
  if (where.email) {
    const target = String(where.email).toLowerCase().trim();
    for (const u of db.users.values()) {
      if (String(u.email).toLowerCase().trim() === target) return u;
    }
  }
  return null;
}

function matchesGenericWhere(item: any, where: any): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (k === "OR" && Array.isArray(v)) {
      if (!v.some((sub) => matchesGenericWhere(item, sub))) return false;
      continue;
    }
    if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
      const cond = v as Record<string, any>;
      if ("not" in cond && item[k] === cond.not) return false;
      if ("notIn" in cond && Array.isArray(cond.notIn) && cond.notIn.includes(item[k])) return false;
      if ("in" in cond && Array.isArray(cond.in) && !cond.in.includes(item[k])) return false;
      if ("gte" in cond && !(item[k] >= cond.gte)) return false;
      if ("lte" in cond && !(item[k] <= cond.lte)) return false;
      if ("gt" in cond && !(item[k] > cond.gt)) return false;
      if ("lt" in cond && !(item[k] < cond.lt)) return false;
      if ("equals" in cond) {
        if (cond.mode === "insensitive") {
          if (String(item[k] || "").toLowerCase() !== String(cond.equals).toLowerCase()) return false;
        } else if (item[k] !== cond.equals) {
          return false;
        }
      }
      continue;
    }
    if (item[k] !== v) return false;
  }
  return true;
}

const mockPrisma: any = {
  // withTxLock serializes transactions in place of the account row lock.
  $queryRaw: async (sql: TemplateStringsArray, userId: string) => {
    assert.match(sql.join("?"), /SELECT "id" FROM "User" WHERE "id" = \? FOR UPDATE/);
    return db.users.has(userId) ? [{ id: userId }] : [];
  },
  $transaction: async (fn: (tx: any) => Promise<any>) => {
    return withTxLock(async () => {
      const snap = {
        users: new Map(Array.from(db.users.entries()).map(([k, v]) => [k, { ...v }])),
        orders: new Map(Array.from(db.orders.entries()).map(([k, v]) => [k, { ...v }])),
        payments: new Map(Array.from(db.payments.entries()).map(([k, v]) => [k, { ...v }])),
        coupons: new Map(Array.from(db.coupons.entries()).map(([k, v]) => [k, { ...v }])),
        subscriptions: new Map(Array.from(db.subscriptions.entries()).map(([k, v]) => [k, { ...v }])),
        subscriptionPayments: new Map(
          Array.from(db.subscriptionPayments.entries()).map(([k, v]) => [k, { ...v }])
        ),
        subscriptionAuditLogs: db.subscriptionAuditLogs.map((x) => ({ ...x })),
        walletTransactions: new Map(db.walletTransactions),
        consultations: new Map(Array.from(db.consultations.entries()).map(([k, v]) => [k, { ...v }])),
        consultationMessages: db.consultationMessages.map((x) => ({ ...x })),
        passwordResetTokens: new Map(
          Array.from(db.passwordResetTokens.entries()).map(([k, v]) => [k, { ...v }])
        ),
      };
      try {
        return await fn(mockPrisma);
      } catch (err) {
        db.users = snap.users;
        db.orders = snap.orders;
        db.payments = snap.payments;
        db.coupons = snap.coupons;
        db.subscriptions = snap.subscriptions;
        db.subscriptionPayments = snap.subscriptionPayments;
        db.subscriptionAuditLogs = snap.subscriptionAuditLogs;
        db.walletTransactions = snap.walletTransactions;
        db.consultations = snap.consultations;
        db.consultationMessages = snap.consultationMessages;
        db.passwordResetTokens = snap.passwordResetTokens;
        throw err;
      }
    });
  },
  user: {
    findUnique: async ({ where }: any) => findUserByWhere(where),
    findUniqueOrThrow: async ({ where }: any) => {
      const u = findUserByWhere(where);
      if (!u) throw new Error("User not found");
      return u;
    },
    findFirst: async ({ where }: any) => {
      for (const u of db.users.values()) {
        if (matchesGenericWhere(u, where)) return u;
      }
      return null;
    },
    count: async ({ where }: any = {}) => {
      let c = 0;
      for (const u of db.users.values()) {
        if (matchesGenericWhere(u, where)) c++;
      }
      return c;
    },
    update: async ({ where, data }: any) => {
      if (db.failNextUserUpdateError) {
        const err = db.failNextUserUpdateError;
        db.failNextUserUpdateError = null;
        throw err;
      }
      const u = findUserByWhere(where);
      if (!u) throw new Error("User not found");
      if (data.passBalance?.increment !== undefined) {
        u.passBalance = (u.passBalance || 0) + data.passBalance.increment;
      }
      if (data.passBalance?.decrement !== undefined) {
        u.passBalance = (u.passBalance || 0) - data.passBalance.decrement;
      }
      if (data.tokenVersion?.increment !== undefined) {
        u.tokenVersion = (u.tokenVersion || 0) + data.tokenVersion.increment;
      }
      for (const [k, v] of Object.entries(data)) {
        if (k !== "passBalance" && k !== "tokenVersion") {
          u[k] = v;
        } else if (typeof v === "number") {
          u[k] = v;
        }
      }
      return { ...u };
    },
    updateMany: async ({ where, data }: any) => {
      await Promise.resolve();
      const u = findUserByWhere(where);
      if (!u) return { count: 0 };
      if (where.passBalance?.gte !== undefined && !(u.passBalance >= where.passBalance.gte)) {
        return { count: 0 };
      }
      if (data.passBalance?.decrement !== undefined) {
        u.passBalance -= data.passBalance.decrement;
      }
      if (data.passBalance?.increment !== undefined) {
        u.passBalance += data.passBalance.increment;
      }
      return { count: 1 };
    },
  },
  gym: {
    findFirst: async ({ where }: any) => {
      for (const g of db.gyms.values()) {
        if (matchesGenericWhere(g, where)) return g;
      }
      return null;
    },
  },
  outlet: {
    findUnique: async ({ where }: any) => db.outlets.get(where.id) ?? null,
    findFirst: async ({ where }: any = {}) => {
      for (const o of db.outlets.values()) {
        if (matchesGenericWhere(o, where)) return o;
      }
      return null;
    },
  },
  product: {
    findMany: async ({ where }: any = {}) => {
      const out: any[] = [];
      for (const p of db.products.values()) {
        if (where?.isAvailable !== undefined && p.isAvailable !== where.isAvailable) continue;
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
        out.push(p);
      }
      return out;
    },
  },
  coupon: {
    findUnique: async ({ where }: any) => {
      for (const c of db.coupons.values()) {
        if (matchesGenericWhere(c, where)) return { ...c };
      }
      return null;
    },
    findMany: async () => Array.from(db.coupons.values()),
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const c of db.coupons.values()) {
        if (matchesGenericWhere(c, where)) {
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
        outlet: db.outlets.get(data.outletId) || null,
        createdAt: new Date(),
      };
      db.orders.set(id, order);
      if (data.payment?.create) {
        const pay = { ...data.payment.create, id: nextId("pay"), orderId: id };
        db.payments.set(id, pay);
        order.payment = pay;
      }
      return order;
    },
    findUnique: async ({ where }: any) => {
      const o = db.orders.get(where.id);
      if (!o) return null;
      return {
        ...o,
        user: db.users.get(o.userId) || null,
        payment: db.payments.get(o.id) || null,
        outlet: db.outlets.get(o.outletId) || null,
        trainer: null,
      };
    },
    findMany: async () => [],
    aggregate: async () => ({ _count: { _all: db.orders.size }, _sum: { totalAmount: 0 } }),
    updateMany: async ({ where, data }: any) => {
      await Promise.resolve();
      let count = 0;
      for (const o of db.orders.values()) {
        if (matchesGenericWhere(o, where)) {
          Object.assign(o, data);
          count++;
        }
      }
      return { count };
    },
  },
  payment: {
    create: async ({ data }: any) => {
      const pay = { ...data, id: nextId("pay") };
      db.payments.set(data.orderId, pay);
      return pay;
    },
    findUnique: async ({ where }: any) => {
      if (where.orderId) return db.payments.get(where.orderId) ?? null;
      for (const p of db.payments.values()) {
        if (p.id === where.id) return p;
      }
      return null;
    },
    findFirst: async ({ where }: any) => {
      for (const p of db.payments.values()) {
        if (matchesGenericWhere(p, where)) {
          return {
            ...p,
            order: db.orders.get(p.orderId) || null,
          };
        }
      }
      return null;
    },
    updateMany: async ({ where, data }: any) => {
      await Promise.resolve();
      let count = 0;
      for (const p of db.payments.values()) {
        if (matchesGenericWhere(p, where)) {
          Object.assign(p, data);
          count++;
        }
      }
      return { count };
    },
  },
  walletTransaction: {
    create: async ({ data }: any) => {
      if (db.walletTransactions.has(data.idempotencyKey)) {
        throw Object.assign(new Error("Duplicate wallet entry"), { code: "P2002" });
      }
      const entry = { id: nextId("wallet"), createdAt: new Date(), ...data };
      db.walletTransactions.set(data.idempotencyKey, entry);
      return entry;
    },
  },
  webhookEvent: {
    updateMany: async ({ where, data }: any) => {
      const row = db.webhookEvents.get(where.eventId);
      if (!row || row.status !== where.status || row.payloadHash !== where.payloadHash ||
          row.createdAt >= where.createdAt.lt) return { count: 0 };
      Object.assign(row, data);
      return { count: 1 };
    },
    upsert: async ({ where, create, update }: any) => {
      const existing = db.webhookEvents.get(where.eventId);
      const event = existing
        ? { ...existing, ...update }
        : { id: nextId("webhook"), status: "PROCESSED", ...create };
      db.webhookEvents.set(where.eventId, event);
      return event;
    },
    findUnique: async ({ where }: any) => {
      return db.webhookEvents.get(where.eventId) ?? null;
    },
    create: async ({ data }: any) => {
      if (db.webhookEvents.has(data.eventId)) {
        const err: any = new Error("Duplicate webhookEvent");
        err.code = "P2002";
        throw err;
      }
      db.webhookEvents.set(data.eventId, data);
      return data;
    },
  },
  rewardRedemption: {
    updateMany: async () => ({ count: 0 }),
  },
  subscriptionPlan: {
    findUnique: async ({ where }: any) => db.subscriptionPlans.get(where.id) ?? null,
  },
  subscription: {
    count: async () => 0,
    findFirst: async ({ where }: any) => {
      for (const sub of db.subscriptions.values()) {
        if (matchesGenericWhere(sub, where)) {
          return { ...sub, plan: db.subscriptionPlans.get(sub.planId) };
        }
      }
      return null;
    },
    findUnique: async ({ where }: any) => {
      const sub = db.subscriptions.get(where.id);
      return sub ? { ...sub, plan: db.subscriptionPlans.get(sub.planId) } : null;
    },
    findUniqueOrThrow: async ({ where }: any) => {
      const sub = db.subscriptions.get(where.id);
      if (!sub) throw new Error("Subscription not found");
      return { ...sub, plan: db.subscriptionPlans.get(sub.planId) };
    },
    create: async ({ data }: any) => {
      const id = nextId("sub");
      const sub = { ...data, id, createdAt: new Date() };
      db.subscriptions.set(id, sub);
      return { ...sub, plan: db.subscriptionPlans.get(sub.planId) };
    },
    update: async ({ where, data }: any) => {
      const sub = db.subscriptions.get(where.id);
      if (!sub) throw new Error("Subscription not found");
      Object.assign(sub, data);
      return { ...sub, plan: db.subscriptionPlans.get(sub.planId) };
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const sub of db.subscriptions.values()) {
        if (matchesGenericWhere(sub, where)) {
          Object.assign(sub, data);
          count++;
        }
      }
      return { count };
    },
  },
  subscriptionPayment: {
    findUnique: async ({ where }: any) => {
      for (const sp of db.subscriptionPayments.values()) {
        if (where.id && sp.id !== where.id) continue;
        if (where.razorpayOrderId && sp.razorpayOrderId !== where.razorpayOrderId) continue;
        if (where.idempotencyKey && sp.idempotencyKey !== where.idempotencyKey) continue;
        return { ...sp, plan: db.subscriptionPlans.get(sp.planId) };
      }
      return null;
    },
    findFirst: async ({ where }: any) => {
      for (const sp of db.subscriptionPayments.values()) {
        if (matchesGenericWhere(sp, where)) {
          return { ...sp, plan: db.subscriptionPlans.get(sp.planId) };
        }
      }
      return null;
    },
    create: async ({ data }: any) => {
      const id = nextId("subpay");
      const sp = { ...data, id };
      db.subscriptionPayments.set(id, sp);
      return sp;
    },
    update: async ({ where, data }: any) => {
      const sp = db.subscriptionPayments.get(where.id);
      if (!sp) throw new Error("SubscriptionPayment not found");
      Object.assign(sp, data);
      return sp;
    },
    updateMany: async ({ where, data }: any) => {
      await Promise.resolve();
      let count = 0;
      for (const sp of db.subscriptionPayments.values()) {
        if (matchesGenericWhere(sp, where)) {
          Object.assign(sp, data);
          count++;
        }
      }
      return { count };
    },
  },
  subscriptionAuditLog: {
    findFirst: async ({ where }: any) => {
      return db.subscriptionAuditLogs.find((l) => matchesGenericWhere(l, where)) || null;
    },
    create: async ({ data }: any) => {
      if (data.id && db.subscriptionAuditLogs.some((l) => l.id === data.id)) {
        const err: any = new Error("Unique constraint failed on SubscriptionAuditLog.id");
        err.code = "P2002";
        throw err;
      }
      const log = { id: data.id || nextId("audit"), ...data };
      db.subscriptionAuditLogs.push(log);
      return log;
    },
  },
  dietitianProfile: {
    findUnique: async ({ where }: any) => {
      for (const p of db.dietitianProfiles.values()) {
        if (where.id && p.id === where.id) return p;
        if (where.userId && p.userId === where.userId) return p;
      }
      return null;
    },
  },
  dietitianAvailability: {
    findMany: async () => [{ startTime: "09:00", endTime: "17:00", slotDurationMinutes: 30 }],
  },
  consultation: {
    findMany: async () => [],
    findFirst: async ({ where }: any) => {
      for (const c of db.consultations.values()) {
        if (matchesGenericWhere(c, where)) {
          return {
            ...c,
            dietitian: db.dietitianProfiles.get(c.dietitianId) || null,
            customer: db.users.get(c.customerId) || null,
          };
        }
      }
      return null;
    },
    findUnique: async ({ where }: any) => {
      const c = db.consultations.get(where.id);
      if (!c) return null;
      return {
        ...c,
        dietitian: db.dietitianProfiles.get(c.dietitianId) || null,
        customer: db.users.get(c.customerId) || null,
        dietPlan: db.dietPlans.find((dp) => dp.consultationId === c.id) || null,
      };
    },
    create: async ({ data }: any) => {
      const id = data.id || nextId("cons");
      const rec = { id, createdAt: new Date(), ...data };
      db.consultations.set(id, rec);
      return {
        ...rec,
        dietitian: db.dietitianProfiles.get(rec.dietitianId) || null,
        customer: db.users.get(rec.customerId) || null,
      };
    },
    update: async ({ where, data }: any) => {
      const c = db.consultations.get(where.id);
      if (!c) throw new Error("Consultation not found");
      Object.assign(c, data);
      return {
        ...c,
        dietitian: db.dietitianProfiles.get(c.dietitianId) || null,
        customer: db.users.get(c.customerId) || null,
      };
    },
    updateMany: async ({ where, data }: any) => {
      await Promise.resolve();
      let count = 0;
      for (const c of db.consultations.values()) {
        if (matchesGenericWhere(c, where)) {
          Object.assign(c, data);
          count++;
        }
      }
      return { count };
    },
  },
  consultationMessage: {
    findFirst: async ({ where }: any) => {
      return db.consultationMessages.find((m) => matchesGenericWhere(m, where)) || null;
    },
    create: async ({ data }: any) => {
      const msg = { id: nextId("cmsg"), createdAt: new Date(), ...data };
      db.consultationMessages.push(msg);
      return msg;
    },
  },
  dietPlan: {
    findFirst: async ({ where }: any) =>
      db.dietPlans.find((p) => matchesGenericWhere(p, where)) || null,
    findMany: async ({ where }: any) =>
      db.dietPlans.filter((p) => matchesGenericWhere(p, where)),
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const p of db.dietPlans) {
        if (matchesGenericWhere(p, where)) {
          Object.assign(p, data);
          count++;
        }
      }
      return { count };
    },
    create: async ({ data }: any) => {
      const { meals, ...rest } = data;
      const plan = {
        id: nextId("plan"),
        createdAt: new Date(),
        ...rest,
        meals: (meals?.create || []).map((m: any) => ({ id: nextId("meal"), ...m })),
      };
      db.dietPlans.push(plan);
      return plan;
    },
  },
  trainer: {
    findUnique: async ({ where }: any) => {
      for (const t of db.trainers.values()) {
        if (where.userId && t.userId === where.userId) return t;
        if (where.id && t.id === where.id) return t;
      }
      return null;
    },
    findFirst: async () => db.trainers.values().next().value || null,
  },
  inventoryItem: {
    findMany: async () => [],
  },
  passwordResetToken: {
    updateMany: async ({ where, data }: any) => {
      if (!db.includePasswordResetDelegate) {
        const err: any = new Error("Table PasswordResetToken does not exist");
        err.code = "P2021";
        throw err;
      }
      let count = 0;
      for (const tok of db.passwordResetTokens.values()) {
        if (matchesGenericWhere(tok, where)) {
          Object.assign(tok, data);
          count++;
        }
      }
      return { count };
    },
    create: async ({ data }: any) => {
      if (!db.includePasswordResetDelegate) {
        const err: any = new Error("Table PasswordResetToken does not exist");
        err.code = "P2021";
        throw err;
      }
      const rec = { id: nextId("prt"), usedAt: null, createdAt: new Date(), ...data };
      db.passwordResetTokens.set(data.tokenHash, rec);
      return rec;
    },
    findUnique: async ({ where }: any) => {
      if (!db.includePasswordResetDelegate) {
        const err: any = new Error("Table PasswordResetToken does not exist");
        err.code = "P2021";
        throw err;
      }
      return db.passwordResetTokens.get(where.tokenHash) ?? null;
    },
  },
};

registerMock("@/lib/prisma", {
  prisma: mockPrisma,
  withDbRetry: async <T>(fn: () => Promise<T>) => fn(),
});

registerMock("next-auth", {
  getServerSession: async () =>
    db.activeSessionUser ? { user: db.activeSessionUser } : null,
});

registerMock("next-auth/providers/credentials", {
  __esModule: true,
  default: (cfg: any) => cfg,
});

registerMock("@/lib/cache", {
  getCached: () => null,
  setCached: () => {},
  invalidateCacheByTag: () => {},
});

registerMock("@/lib/email", {
  isEmailTransportConfigured: () => false,
  sendPasswordResetEmail: async () => ({ sent: false, reason: "test_mode" }),
});

registerMock("@/services/rewards.service", {
  awardPurchaseFuelPoints: async (orderId: string) => {
    db.fuelPointCalls.push(orderId);
    return { awarded: true, points: 10 };
  },
  reversePurchaseFuelPoints: async () => ({ reversed: false, points: 0 }),
});

registerMock("@/services/referral.service", {
  processTrainerReferralOnPaymentSuccess: async (...args: any[]) => {
    db.referralCalls.push(args);
  },
  activateTrainerReferralOnSubscription: async (uid: string) => {
    db.subReferralCalls.push(uid);
  },
  getTrainerPortalData: async (trainerUserId: string) => {
    const tr = Array.from(db.trainers.values()).find((t) => t.userId === trainerUserId);
    if (!tr) return null;
    return { trainer: tr, referrals: [], stats: { totalReferrals: 0 } };
  },
  getTrainerReferralDetail: async (trainerUserId: string, referralId: string) => {
    const tr = Array.from(db.trainers.values()).find((t) => t.userId === trainerUserId);
    const ref = db.trainerReferrals.get(referralId);
    if (!tr || !ref || ref.trainerId !== tr.id) {
      return { error: "Forbidden: Referral does not belong to you", status: 403 };
    }
    return { detail: ref };
  },
});

registerMock("@/services/kitchen-orders.service", {
  getKitchenKdsOrders: async (outletId: string) => ({
    orders: Array.from(db.orders.values()).filter((o) => o.outletId === outletId),
  }),
  updateKitchenOrderStatusWithInventory: async () => ({}),
});

registerMock("@/services/nutrition.service", {
  syncCompletedOrderToNutritionDiary: async () => ({ synced: 0, skipped: 0 }),
});

// ---------------------------------------------------------------------------
// 3. Real Application Modules & Signature Helpers
// ---------------------------------------------------------------------------

const { encode } = require("next-auth/jwt");
const razorpayLib = require(path.join(ROOT, "lib/razorpay"));
const rateLimitLib = require(path.join(ROOT, "lib/rate-limit"));
const authLib = require(path.join(ROOT, "lib/auth"));
const mobileAuthLib = require(path.join(ROOT, "lib/mobile-auth"));
const passwordResetLib = require(path.join(ROOT, "lib/password-reset"));
const paymentService = require(path.join(ROOT, "services/payment.service"));
const subService = require(path.join(ROOT, "services/subscription.service"));
const dietitianService = require(path.join(ROOT, "services/dietitian.service"));

const mobileOrdersRoute = require(path.join(ROOT, "app/api/mobile/orders/route"));
const mobileOrdersVerifyRoute = require(path.join(ROOT, "app/api/mobile/orders/verify/route"));
const walletCheckoutRoute = require(path.join(ROOT, "app/api/mobile/orders/wallet-checkout/route"));
const walletCreateOrderRoute = require(path.join(ROOT, "app/api/mobile/wallet/create-order/route"));
const walletVerifyRoute = require(path.join(ROOT, "app/api/mobile/wallet/verify/route"));
const webVerifyRoute = require(path.join(ROOT, "app/api/payments/verify/route"));
const webhookRoute = require(path.join(ROOT, "app/api/webhooks/razorpay/route"));
const consultationsRoute = require(path.join(ROOT, "app/api/consultations/route"));
const consultationByIdRoute = require(path.join(ROOT, "app/api/consultations/[id]/route"));
const consultationVerifyRoute = require(path.join(ROOT, "app/api/consultations/verify/route"));
const forgotPasswordRoute = require(path.join(ROOT, "app/api/auth/forgot-password/route"));
const resetPasswordRoute = require(path.join(ROOT, "app/api/auth/reset-password/route"));
const adminStatsRoute = require(path.join(ROOT, "app/api/admin/stats/route"));
const kitchenOrdersRoute = require(path.join(ROOT, "app/api/kitchen/orders/route"));
const trainerRoute = require(path.join(ROOT, "app/api/trainer/route"));
const trainerReferralByIdRoute = require(path.join(ROOT, "app/api/trainer/referrals/[id]/route"));
const dietPlansRoute = require(path.join(ROOT, "app/api/diet-plans/route"));
const orderStatusRoute = require(path.join(ROOT, "app/api/orders/[id]/status/route"));

function signPayment(rzpOrderId: string, rzpPaymentId: string, secret = process.env.RAZORPAY_KEY_SECRET!): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${rzpOrderId}|${rzpPaymentId}`)
    .digest("hex");
}

function signWebhook(rawBody: string, secret = process.env.RAZORPAY_WEBHOOK_SECRET!): string {
  return crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
}

function jsonReq(url: string, method: string, body?: any, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// Install offline Razorpay test client & offline fetch router (for consultation verify & Upstash)
const upstashCounters = new Map<string, number>();
let upstashForceError = false;

function installOfflineTransportMocks() {
  razorpayLib.setRazorpayClientForTest({
    keyId: process.env.RAZORPAY_KEY_ID,
    orders: {
      create: async (params: any) => {
        const order = {
          id: `order_adv_${nextId("rzp")}`,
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
        db.rzpOrders.set(order.id, order);
        return order;
      },
      fetch: async (orderId: string) => {
        const ord = db.rzpOrders.get(orderId);
        if (!ord) throw new Error(`Mock Razorpay order not found: ${orderId}`);
        return { ...ord };
      },
    },
    payments: {
      fetch: async (paymentId: string) => {
        const pay = db.rzpPayments.get(paymentId);
        if (!pay) throw new Error(`Mock Razorpay payment not found: ${paymentId}`);
        return { ...pay };
      },
      refund: async (paymentId: string, params?: any) => ({
        id: `rfnd_adv_${nextId("r")}`,
        entity: "refund",
        amount: params?.amount || 10000,
        currency: "INR",
        payment_id: paymentId,
        status: "processed",
        created_at: Math.floor(Date.now() / 1000),
      }),
    },
  });

  // Intercept globalThis.fetch so ZERO real network calls can ever occur
  (globalThis as any).fetch = async (input: any, init?: any) => {
    const url = typeof input === "string" ? input : input?.url || "";

    // Mock Razorpay REST API used by services/dietitian.service.ts verifyConsultationPayment
    if (url.startsWith("https://api.razorpay.com/v1/orders/")) {
      const orderId = decodeURIComponent(url.split("/v1/orders/")[1].split("?")[0]);
      const ord = db.rzpOrders.get(orderId);
      if (!ord) {
        return new Response(JSON.stringify({ error: { description: "Order not found" } }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(ord), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Mock Upstash Redis REST pipeline & /del/
    if (url.startsWith("https://mock-upstash.local/pipeline")) {
      if (upstashForceError) {
        return new Response(JSON.stringify({ error: "Redis unavailable" }), { status: 500 });
      }
      const commands = JSON.parse(init?.body || "[]");
      const incrKey = commands?.[0]?.[1];
      const nextCount = (upstashCounters.get(incrKey) || 0) + 1;
      upstashCounters.set(incrKey, nextCount);
      return new Response(JSON.stringify([{ result: nextCount }, { result: 1 }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.startsWith("https://mock-upstash.local/del/")) {
      const key = decodeURIComponent(url.split("/del/")[1]);
      upstashCounters.delete(key);
      return new Response(JSON.stringify({ result: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error(`Blocked unexpected outbound fetch in offline adversarial suite: ${url}`);
  };
}

// Also hook mobile-auth bearer resolution cleanly so route handlers that read Bearer JWT
// work via REAL NextAuth JWE tokens (tested in Scenario 9) AND mock helper when needed.
// Wait: we use the REAL lib/mobile-auth.ts directly with Authorization: Bearer <real-jwe>
// so every mobile endpoint tests real JWT verification too!
async function makeBearerHeaders(userId: string, overrides: Record<string, any> = {}): Promise<Record<string, string>> {
  const user = db.users.get(userId);
  const jwt = await encode({
    token: {
      id: user.id,
      sub: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion ?? 0,
      ...overrides,
    },
    secret: process.env.NEXTAUTH_SECRET!,
  });
  return { Authorization: `Bearer ${jwt}` };
}

// ---------------------------------------------------------------------------
// 4. Test Runner & 13 Adversarial Scenarios
// ---------------------------------------------------------------------------

let passed = 0;

async function scenario(name: string, fn: () => Promise<void>) {
  db = createInitialState();
  upstashCounters.clear();
  upstashForceError = false;
  await fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

async function run() {
  console.log("Running Priority 6 Adversarial & Readiness Security Suite (13 Scenarios)...\n");
  installOfflineTransportMocks();

  await scenario("Guest AI requests require sign-in before inference", async () => {
    const coach = require("../app/api/ai-coach/chat/route");
    const scanner = require("../app/api/nutrition/analyze-image/route");
    const chat = jsonReq("http://localhost/api/ai-coach/chat", "POST", { message: "Hello" });
    const scan = jsonReq("http://localhost/api/nutrition/analyze-image", "POST", {});
    assert.equal((await coach.POST(chat)).status, 401);
    assert.equal((await scanner.POST(scan)).status, 401);
  });

  // =========================================================================
  // (1) Razorpay signature mismatch (orders, wallet, consultations, webhooks)
  // =========================================================================
  await scenario("1. Razorpay signature mismatch across orders, wallet, consultations & webhooks", async () => {
    // Signature helper must reject demo_sig_valid and wrong secrets
    assert.equal(razorpayLib.verifyRazorpaySignature("order_1", "pay_1", "demo_sig_valid"), false);
    assert.equal(razorpayLib.verifyRazorpayWebhookSignature('{"event":"payment.captured"}', "demo_sig_valid"), false);

    // 1a. Mobile order verify + Web order verify
    const authHeaders = await makeBearerHeaders("cust-1");
    const createOrdRes = await mobileOrdersRoute.POST(
      jsonReq("http://localhost/api/mobile/orders", "POST", {
        items: [{ productId: "prod-bowl", quantity: 1 }],
        walletUsed: 100,
      }, authHeaders)
    );
    assert.equal(createOrdRes.status, 200);
    const createdOrd = await createOrdRes.json();

    const badSig = signPayment(createdOrd.razorpayOrderId, "pay_bad_1", "wrong_secret");
    const mobVerifyBad = await mobileOrdersVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
        orderId: createdOrd.orderId,
        razorpayOrderId: createdOrd.razorpayOrderId,
        razorpayPaymentId: "pay_bad_1",
        razorpaySignature: badSig,
      }, authHeaders)
    );
    assert.equal(mobVerifyBad.status, 400);
    assert.equal(db.payments.get(createdOrd.orderId).status, "FAILED");
    assert.equal(db.orders.get(createdOrd.orderId).paymentStatus, "PENDING");
    assert.equal(db.users.get("cust-1").passBalance, 500);

    db.activeSessionUser = db.users.get("cust-1");
    const webVerifyBad = await webVerifyRoute.POST(
      jsonReq("http://localhost/api/payments/verify", "POST", {
        orderId: createdOrd.orderId,
        razorpayOrderId: createdOrd.razorpayOrderId,
        razorpayPaymentId: "pay_bad_2",
        razorpaySignature: "0".repeat(64),
      })
    );
    assert.equal(webVerifyBad.status, 400);
    assert.equal(db.orders.get(createdOrd.orderId).paymentStatus, "PENDING");

    // 1b. Wallet verify signature mismatch
    const walletOrdRes = await walletCreateOrderRoute.POST(
      jsonReq("http://localhost/api/mobile/wallet/create-order", "POST", { amount: 500 }, authHeaders)
    );
    assert.equal(walletOrdRes.status, 200);
    const walletOrd = await walletOrdRes.json();
    const walletVerifyBad = await walletVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/wallet/verify", "POST", {
        razorpay_order_id: walletOrd.orderId,
        razorpay_payment_id: "pay_w_bad",
        razorpay_signature: "deadbeef".repeat(8),
      }, authHeaders)
    );
    assert.equal(walletVerifyBad.status, 400);
    assert.equal(db.users.get("cust-1").passBalance, 500);

    // 1c. Consultation verify signature mismatch -> marks CANCELLED/FAILED
    const consBookRes = await consultationsRoute.POST(
      jsonReq("http://localhost/api/consultations", "POST", {
        dietitianId: "prof-approved",
        scheduledDate: "2099-12-10T00:00:00.000Z",
        timeSlot: "10:00 AM - 10:30 AM",
        consultationType: "ONLINE",
        primaryConcern: "Fat loss nutrition plan",
        paymentMethod: "RAZORPAY",
      })
    );
    assert.equal(consBookRes.status, 200);
    const consBook = await consBookRes.json();
    const consVerifyBad = await consultationVerifyRoute.POST(
      jsonReq("http://localhost/api/consultations/verify", "POST", {
        consultationId: consBook.consultation.id,
        razorpayOrderId: consBook.razorpay.orderId,
        razorpayPaymentId: "pay_cons_bad",
        razorpaySignature: "invalid_sig_hex",
      })
    );
    assert.equal(consVerifyBad.status, 400);
    assert.equal(db.consultations.get(consBook.consultation.id).status, "CANCELLED");
    assert.equal(db.consultations.get(consBook.consultation.id).paymentStatus, "FAILED");

    // 1d. Webhook signature mismatch -> 401
    const whBody = JSON.stringify({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_wh_1", order_id: createdOrd.razorpayOrderId, amount: 20000, currency: "INR", status: "captured" } } },
    });
    const whRes = await webhookRoute.POST(
      new Request("http://localhost/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-razorpay-signature": signWebhook(whBody, "wrong_webhook_secret"),
        },
        body: whBody,
      })
    );
    assert.equal(whRes.status, 401);
    assert.equal(db.orders.get(createdOrd.orderId).paymentStatus, "PENDING");
  });

  // =========================================================================
  // (2) Incorrect Razorpay order ID (cross-order signature replay)
  // =========================================================================
  await scenario("2. Cross-order signature replay blocked across orders, consultations & wallet", async () => {
    const auth1 = await makeBearerHeaders("cust-1");
    const auth2 = await makeBearerHeaders("cust-2");

    // Create Order 1 (300) and Order 2 (300)
    const o1 = await (
      await mobileOrdersRoute.POST(
        jsonReq("http://localhost/api/mobile/orders", "POST", { items: [{ productId: "prod-bowl", quantity: 1 }] }, auth1)
      )
    ).json();
    const o2 = await (
      await mobileOrdersRoute.POST(
        jsonReq("http://localhost/api/mobile/orders", "POST", { items: [{ productId: "prod-bowl", quantity: 1 }] }, auth1)
      )
    ).json();

    // Attacker holds legitimately signed payment for Order 2 and tries to verify Order 1
    const sigForO2 = signPayment(o2.razorpayOrderId, "pay_legit_o2");
    const replayMob = await mobileOrdersVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
        orderId: o1.orderId,
        razorpayOrderId: o2.razorpayOrderId,
        razorpayPaymentId: "pay_legit_o2",
        razorpaySignature: sigForO2,
      }, auth1)
    );
    assert.equal(replayMob.status, 400);
    assert.equal(db.orders.get(o1.orderId).paymentStatus, "PENDING");

    db.activeSessionUser = db.users.get("cust-1");
    const replayWeb = await webVerifyRoute.POST(
      jsonReq("http://localhost/api/payments/verify", "POST", {
        orderId: o1.orderId,
        razorpayOrderId: o2.razorpayOrderId,
        razorpayPaymentId: "pay_legit_o2",
        razorpaySignature: sigForO2,
      })
    );
    assert.equal(replayWeb.status, 400);

    // Consultation cross-order replay: Razorpay order belongs to Consultation 2, replayed on Consultation 1
    const c1 = await (
      await consultationsRoute.POST(
        jsonReq("http://localhost/api/consultations", "POST", {
          dietitianId: "prof-approved",
          scheduledDate: "2099-12-11T00:00:00.000Z",
          timeSlot: "10:00 AM - 10:30 AM",
          consultationType: "ONLINE",
          primaryConcern: "Meal plan one",
          paymentMethod: "RAZORPAY",
        })
      )
    ).json();
    const c2 = await (
      await consultationsRoute.POST(
        jsonReq("http://localhost/api/consultations", "POST", {
          dietitianId: "prof-approved",
          scheduledDate: "2099-12-12T00:00:00.000Z",
          timeSlot: "11:00 AM - 11:30 AM",
          consultationType: "ONLINE",
          primaryConcern: "Meal plan two",
          paymentMethod: "RAZORPAY",
        })
      )
    ).json();

    const rzpOrdC2 = db.rzpOrders.get(c2.razorpay.orderId);
    rzpOrdC2.status = "paid";
    rzpOrdC2.amount_paid = rzpOrdC2.amount;

    const consReplayRes = await consultationVerifyRoute.POST(
      jsonReq("http://localhost/api/consultations/verify", "POST", {
        consultationId: c1.consultation.id,
        razorpayOrderId: c2.razorpay.orderId,
        razorpayPaymentId: "pay_c2",
        razorpaySignature: signPayment(c2.razorpay.orderId, "pay_c2"),
      })
    );
    assert.equal(consReplayRes.status, 403);
    assert.equal(db.consultations.get(c1.consultation.id).status, "PENDING");

    // Wallet top-up cross-user order replay: cust-2 tries to verify cust-1's Razorpay wallet order
    const wOrd = await (
      await walletCreateOrderRoute.POST(
        jsonReq("http://localhost/api/mobile/wallet/create-order", "POST", { amount: 500 }, auth1)
      )
    ).json();
    db.rzpOrders.set(wOrd.orderId, {
      ...db.rzpOrders.get(wOrd.orderId),
      status: "paid",
      amount_paid: 50000,
    });
    db.rzpPayments.set("pay_w_cross", {
      id: "pay_w_cross",
      amount: 50000,
      currency: "INR",
      status: "captured",
      order_id: wOrd.orderId,
    });
    const walletReplay = await walletVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/wallet/verify", "POST", {
        razorpay_order_id: wOrd.orderId,
        razorpay_payment_id: "pay_w_cross",
        razorpay_signature: signPayment(wOrd.orderId, "pay_w_cross"),
      }, auth2)
    );
    assert.equal(walletReplay.status, 403);
    assert.equal(db.users.get("cust-2").passBalance, 300);
  });

  // =========================================================================
  // (3) Incorrect amount (underpayment / tampered amount in verify & webhook)
  // =========================================================================
  await scenario("3. Underpayment & tampered amount rejected in verify & webhooks", async () => {
    const auth1 = await makeBearerHeaders("cust-1");

    // 3a. Wallet verify: payment captured for ₹100 while Razorpay order expects ₹500
    const wOrd = await (
      await walletCreateOrderRoute.POST(
        jsonReq("http://localhost/api/mobile/wallet/create-order", "POST", { amount: 500 }, auth1)
      )
    ).json();
    db.rzpOrders.set(wOrd.orderId, {
      ...db.rzpOrders.get(wOrd.orderId),
      status: "paid",
      amount: 50000,
      amount_paid: 50000,
    });
    db.rzpPayments.set("pay_underpaid_w", {
      id: "pay_underpaid_w",
      amount: 10000, // Only ₹100 captured!
      currency: "INR",
      status: "captured",
      order_id: wOrd.orderId,
    });
    const wUnderRes = await walletVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/wallet/verify", "POST", {
        razorpay_order_id: wOrd.orderId,
        razorpay_payment_id: "pay_underpaid_w",
        razorpay_signature: signPayment(wOrd.orderId, "pay_underpaid_w"),
      }, auth1)
    );
    assert.equal(wUnderRes.status, 400);
    assert.equal(db.users.get("cust-1").passBalance, 500);

    // 3b. Consultation verify: Razorpay order amount tampered to 10000 paise (₹100) vs fee ₹599
    db.activeSessionUser = db.users.get("cust-1");
    const cons = await (
      await consultationsRoute.POST(
        jsonReq("http://localhost/api/consultations", "POST", {
          dietitianId: "prof-approved",
          scheduledDate: "2099-12-13T00:00:00.000Z",
          timeSlot: "10:00 AM - 10:30 AM",
          consultationType: "ONLINE",
          primaryConcern: "Macros check",
          paymentMethod: "RAZORPAY",
        })
      )
    ).json();
    db.rzpOrders.set(cons.razorpay.orderId, {
      ...db.rzpOrders.get(cons.razorpay.orderId),
      amount: 10000,
      amount_paid: 10000,
      status: "paid",
    });
    const consUnderRes = await consultationVerifyRoute.POST(
      jsonReq("http://localhost/api/consultations/verify", "POST", {
        consultationId: cons.consultation.id,
        razorpayOrderId: cons.razorpay.orderId,
        razorpayPaymentId: "pay_cons_under",
        razorpaySignature: signPayment(cons.razorpay.orderId, "pay_cons_under"),
      })
    );
    assert.equal(consUnderRes.status, 400);
    assert.equal(db.consultations.get(cons.consultation.id).status, "PENDING");

    // 3c. Webhook underpaid ORDER, SUBSCRIPTION, CONSULTATION, and out-of-bounds WALLET_TOPUP
    const ord = await (
      await mobileOrdersRoute.POST(
        jsonReq("http://localhost/api/mobile/orders", "POST", { items: [{ productId: "prod-bowl", quantity: 1 }] }, auth1)
      )
    ).json();
    const sub = await subService.createSubscriptionCheckout({
      userId: "cust-1",
      planId: "plan-pro",
      billingPeriod: "MONTHLY",
    });

    const sendWh = async (eventId: string, paymentEntity: any) => {
      const body = JSON.stringify({
        id: eventId,
        event: "payment.captured",
        payload: { payment: { entity: paymentEntity } },
      });
      return webhookRoute.POST(
        new Request("http://localhost/api/webhooks/razorpay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-razorpay-event-id": eventId,
            "x-razorpay-signature": signWebhook(body),
          },
          body,
        })
      );
    };

    const whOrdUnder = await sendWh("evt_under_ord", {
      id: "pay_wh_under_ord",
      order_id: ord.razorpayOrderId,
      amount: 100, // ₹1 instead of ₹300
      currency: "INR",
      status: "captured",
      notes: { purpose: "ORDER" },
    });
    assert.equal(whOrdUnder.status, 200);
    assert.equal(db.orders.get(ord.orderId).paymentStatus, "PENDING");

    const whSubUnder = await sendWh("evt_under_sub", {
      id: "pay_wh_under_sub",
      order_id: sub.razorpayOrderId,
      amount: 1000, // ₹10 instead of ₹999
      currency: "INR",
      status: "captured",
      notes: { purpose: "SUBSCRIPTION" },
    });
    assert.equal(whSubUnder.status, 200);
    assert.equal(db.subscriptions.size, 0);

    const whConsUnder = await sendWh("evt_under_cons", {
      id: "pay_wh_under_cons",
      order_id: cons.razorpay.orderId,
      amount: 10000, // ₹100 instead of ₹599
      currency: "INR",
      status: "captured",
      notes: { purpose: "CONSULTATION", consultationId: cons.consultation.id, userId: "cust-1" },
    });
    assert.equal(whConsUnder.status, 200);
    assert.equal(db.consultations.get(cons.consultation.id).paymentStatus, "PENDING");

    const whWalletBounds = await sendWh("evt_under_wallet", {
      id: "pay_wh_bounds_w",
      order_id: "rzp_w_bounds",
      amount: 5000, // ₹50 (< ₹100 min)
      currency: "INR",
      status: "captured",
      notes: { purpose: "WALLET_TOPUP", userId: "cust-1" },
    });
    assert.equal(whWalletBounds.status, 200);
    assert.equal(db.users.get("cust-1").passBalance, 500);
  });

  // =========================================================================
  // (4) Duplicate payment verification (concurrent Promise.all calls)
  // =========================================================================
  await scenario("4. Concurrent duplicate payment verification (orders, consultations, subscriptions)", async () => {
    const auth1 = await makeBearerHeaders("cust-1");

    // 4a. Concurrent mobile order verify with PARTIAL_WALLET:100
    const ord = await (
      await mobileOrdersRoute.POST(
        jsonReq("http://localhost/api/mobile/orders", "POST", {
          items: [{ productId: "prod-bowl", quantity: 1 }],
          walletUsed: 100,
        }, auth1)
      )
    ).json();
    const ordSig = signPayment(ord.razorpayOrderId, "pay_conc_ord");
    const [ov1, ov2, ov3] = await Promise.all([
      mobileOrdersVerifyRoute.POST(
        jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
          orderId: ord.orderId,
          razorpayOrderId: ord.razorpayOrderId,
          razorpayPaymentId: "pay_conc_ord",
          razorpaySignature: ordSig,
        }, auth1)
      ),
      mobileOrdersVerifyRoute.POST(
        jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
          orderId: ord.orderId,
          razorpayOrderId: ord.razorpayOrderId,
          razorpayPaymentId: "pay_conc_ord",
          razorpaySignature: ordSig,
        }, auth1)
      ),
      paymentService.verifyAndCompletePayment({
        orderId: ord.orderId,
        razorpayOrderId: ord.razorpayOrderId,
        razorpayPaymentId: "pay_conc_ord",
        razorpaySignature: ordSig,
      }),
    ]);
    assert.equal(ov1.status, 200);
    assert.equal(ov2.status, 200);
    assert.equal(ov3.order.paymentStatus, "PAID");
    assert.equal(db.users.get("cust-1").passBalance, 400, "Wallet must be debited ONCE (500 -> 400)");
    assert.equal(db.fuelPointCalls.filter((id) => id === ord.orderId).length, 1);

    // 4b. Concurrent consultation verify
    db.activeSessionUser = db.users.get("cust-1");
    const cons = await (
      await consultationsRoute.POST(
        jsonReq("http://localhost/api/consultations", "POST", {
          dietitianId: "prof-approved",
          scheduledDate: "2099-12-14T00:00:00.000Z",
          timeSlot: "10:00 AM - 10:30 AM",
          consultationType: "ONLINE",
          primaryConcern: "Concurrent verify check",
          paymentMethod: "RAZORPAY",
        })
      )
    ).json();
    db.rzpOrders.set(cons.razorpay.orderId, {
      ...db.rzpOrders.get(cons.razorpay.orderId),
      status: "paid",
      amount_paid: 59900,
    });
    const consSig = signPayment(cons.razorpay.orderId, "pay_conc_cons");
    const [cv1, cv2] = await Promise.all([
      consultationVerifyRoute.POST(
        jsonReq("http://localhost/api/consultations/verify", "POST", {
          consultationId: cons.consultation.id,
          razorpayOrderId: cons.razorpay.orderId,
          razorpayPaymentId: "pay_conc_cons",
          razorpaySignature: consSig,
        })
      ),
      consultationVerifyRoute.POST(
        jsonReq("http://localhost/api/consultations/verify", "POST", {
          consultationId: cons.consultation.id,
          razorpayOrderId: cons.razorpay.orderId,
          razorpayPaymentId: "pay_conc_cons",
          razorpaySignature: consSig,
        })
      ),
    ]);
    assert.equal(cv1.status, 200);
    assert.equal(cv2.status, 200);
    assert.equal(db.consultations.get(cons.consultation.id).status, "CONFIRMED");
    assert.equal(
      db.consultationMessages.filter((m) => m.consultationId === cons.consultation.id).length,
      1,
      "Welcome message must be created ONCE"
    );

    // 4c. Concurrent subscription verify
    const sub = await subService.createSubscriptionCheckout({
      userId: "cust-1",
      planId: "plan-pro",
      billingPeriod: "MONTHLY",
    });
    const subSig = signPayment(sub.razorpayOrderId, "pay_conc_sub");
    const [sv1, sv2] = await Promise.all([
      subService.verifyAndActivateSubscription({
        userId: "cust-1",
        razorpayOrderId: sub.razorpayOrderId,
        razorpayPaymentId: "pay_conc_sub",
        razorpaySignature: subSig,
      }),
      subService.verifyAndActivateSubscription({
        userId: "cust-1",
        razorpayOrderId: sub.razorpayOrderId,
        razorpayPaymentId: "pay_conc_sub",
        razorpaySignature: subSig,
      }),
    ]);
    assert.equal(sv1.success, true);
    assert.equal(sv2.success, true);
    assert.equal(db.subscriptions.size, 1);
    assert.equal(db.subReferralCalls.length, 1);
  });

  // =========================================================================
  // (5) Duplicate & out-of-order webhook events
  // =========================================================================
  await scenario("5. Duplicate payment.captured replay & late payment.failed never downgrade PAID", async () => {
    const auth1 = await makeBearerHeaders("cust-1");
    const ord = await (
      await mobileOrdersRoute.POST(
        jsonReq("http://localhost/api/mobile/orders", "POST", {
          items: [{ productId: "prod-bowl", quantity: 1 }],
          walletUsed: 100,
        }, auth1)
      )
    ).json();

    const sub = await subService.createSubscriptionCheckout({
      userId: "cust-1",
      planId: "plan-pro",
      billingPeriod: "MONTHLY",
    });

    db.activeSessionUser = db.users.get("cust-1");
    const cons = await (
      await consultationsRoute.POST(
        jsonReq("http://localhost/api/consultations", "POST", {
          dietitianId: "prof-approved",
          scheduledDate: "2099-12-15T00:00:00.000Z",
          timeSlot: "10:00 AM - 10:30 AM",
          consultationType: "ONLINE",
          primaryConcern: "Webhook ordering test",
          paymentMethod: "RAZORPAY",
        })
      )
    ).json();

    const postWebhook = (eventId: string, payloadObj: any) => {
      const raw = JSON.stringify({ id: eventId, ...payloadObj });
      return webhookRoute.POST(
        new Request("http://localhost/api/webhooks/razorpay", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-razorpay-event-id": eventId,
            "x-razorpay-signature": signWebhook(raw),
          },
          body: raw,
        })
      );
    };

    const parallel = await Promise.all([
      postWebhook("evt_parallel", { event: "test.noop" }),
      postWebhook("evt_parallel", { event: "test.noop" }),
    ]);
    const outcomes = await Promise.all(parallel.map(async response => ({
      status: response.status, ...(await response.json()),
    })));
    assert.equal(outcomes.filter(o => o.status === 200 && !o.deduplicated).length, 1);
    assert.equal(outcomes.filter(o => o.status === 503 || o.deduplicated).length, 1);

    // 5a. Capture order via webhook
    const capRes1 = await postWebhook("evt_cap_ord_1", {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_ord_1",
            order_id: ord.razorpayOrderId,
            amount: 20000,
            currency: "INR",
            status: "captured",
            notes: { purpose: "ORDER" },
          },
        },
      },
    });
    assert.equal(capRes1.status, 200);
    assert.equal(db.orders.get(ord.orderId).paymentStatus, "PAID");
    assert.equal(db.users.get("cust-1").passBalance, 400);
    assert.equal(db.fuelPointCalls.length, 1);

    // 5b. Replay same eventId -> deduplicated: true, no double deduction
    const replaySame = await postWebhook("evt_cap_ord_1", {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_ord_1",
            order_id: ord.razorpayOrderId,
            amount: 20000,
            currency: "INR",
            status: "captured",
            notes: { purpose: "ORDER" },
          },
        },
      },
    });
    assert.equal(replaySame.status, 200);
    const replayJson = await replaySame.json();
    assert.equal(replayJson.deduplicated, true);
    assert.equal(db.users.get("cust-1").passBalance, 400);
    assert.equal(db.fuelPointCalls.length, 1);

    // 5c. Replay with DIFFERENT eventId -> still idempotent via DB PAID state
    const replayDiffId = await postWebhook("evt_cap_ord_2", {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_ord_1",
            order_id: ord.razorpayOrderId,
            amount: 20000,
            currency: "INR",
            status: "captured",
            notes: { purpose: "ORDER" },
          },
        },
      },
    });
    assert.equal(replayDiffId.status, 200);
    assert.equal(db.users.get("cust-1").passBalance, 400);
    assert.equal(db.fuelPointCalls.length, 1);

    // Capture subscription & consultation too
    await postWebhook("evt_cap_sub_1", {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_sub_1",
            order_id: sub.razorpayOrderId,
            amount: 99900,
            currency: "INR",
            status: "captured",
            notes: { purpose: "SUBSCRIPTION" },
          },
        },
      },
    });
    await postWebhook("evt_cap_cons_1", {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_cons_1",
            order_id: cons.razorpay.orderId,
            amount: 59900,
            currency: "INR",
            status: "captured",
            notes: { purpose: "CONSULTATION", consultationId: cons.consultation.id, userId: "cust-1" },
          },
        },
      },
    });

    // 5d. Late out-of-order payment.failed must NOT downgrade PAID Order, SubscriptionPayment, or Consultation
    await postWebhook("evt_late_fail_ord", {
      event: "payment.failed",
      payload: {
        payment: { entity: { id: "pay_fail_o", order_id: ord.razorpayOrderId, notes: { purpose: "ORDER" } } },
      },
    });
    await postWebhook("evt_late_fail_sub", {
      event: "payment.failed",
      payload: {
        payment: { entity: { id: "pay_fail_s", order_id: sub.razorpayOrderId, notes: { purpose: "SUBSCRIPTION" } } },
      },
    });
    await postWebhook("evt_late_fail_cons", {
      event: "payment.failed",
      payload: {
        payment: {
          entity: {
            id: "pay_fail_c",
            order_id: cons.razorpay.orderId,
            notes: { purpose: "CONSULTATION", consultationId: cons.consultation.id },
          },
        },
      },
    });

    assert.equal(db.orders.get(ord.orderId).paymentStatus, "PAID");
    assert.equal(db.payments.get(ord.orderId).status, "PAID");
    assert.equal(db.subscriptionPayments.get(sub.paymentRecordId).status, "PAID");
    assert.equal(db.consultations.get(cons.consultation.id).paymentStatus, "PAID");
  });

  // =========================================================================
  // (6) Concurrent wallet credits (/api/mobile/wallet/verify atomicity & rollback)
  // =========================================================================
  await scenario("6. Concurrent wallet credits atomicity & transaction rollback", async () => {
    const auth1 = await makeBearerHeaders("cust-1");
    const wOrd = await (
      await walletCreateOrderRoute.POST(
        jsonReq("http://localhost/api/mobile/wallet/create-order", "POST", { amount: 500 }, auth1)
      )
    ).json();

    db.rzpOrders.set(wOrd.orderId, {
      ...db.rzpOrders.get(wOrd.orderId),
      status: "paid",
      amount: 50000,
      amount_paid: 50000,
    });
    db.rzpPayments.set("pay_w_conc_1", {
      id: "pay_w_conc_1",
      amount: 50000,
      currency: "INR",
      status: "captured",
      order_id: wOrd.orderId,
    });
    const wSig = signPayment(wOrd.orderId, "pay_w_conc_1");

    // 6a. Simulated mid-transaction failure rolls back audit log so retry can still credit safely
    db.failNextUserUpdateError = new Error("Simulated transient DB write error");
    const failedTxRes = await walletVerifyRoute.POST(
      jsonReq("http://localhost/api/mobile/wallet/verify", "POST", {
        razorpay_order_id: wOrd.orderId,
        razorpay_payment_id: "pay_w_conc_1",
        razorpay_signature: wSig,
      }, auth1)
    );
    assert.equal(failedTxRes.status, 500);
    assert.equal(db.users.get("cust-1").passBalance, 500, "Rollback must preserve balance");
    assert.equal(db.subscriptionAuditLogs.length, 0, "Rollback must remove wallet_topup audit log");

    // 6b. Concurrent Promise.all retries credit ₹500 exactly ONCE
    const [wr1, wr2, wr3] = await Promise.all([
      walletVerifyRoute.POST(
        jsonReq("http://localhost/api/mobile/wallet/verify", "POST", {
          razorpay_order_id: wOrd.orderId,
          razorpay_payment_id: "pay_w_conc_1",
          razorpay_signature: wSig,
        }, auth1)
      ),
      walletVerifyRoute.POST(
        jsonReq("http://localhost/api/mobile/wallet/verify", "POST", {
          razorpay_order_id: wOrd.orderId,
          razorpay_payment_id: "pay_w_conc_1",
          razorpay_signature: wSig,
        }, auth1)
      ),
      walletVerifyRoute.POST(
        jsonReq("http://localhost/api/mobile/wallet/verify", "POST", {
          razorpay_order_id: wOrd.orderId,
          razorpay_payment_id: "pay_w_conc_1",
          razorpay_signature: wSig,
        }, auth1)
      ),
    ]);
    assert.equal(wr1.status, 200);
    assert.equal(wr2.status, 200);
    assert.equal(wr3.status, 200);
    assert.equal(db.users.get("cust-1").passBalance, 1000, "Concurrent credits must add 500 ONCE (500 -> 1000)");
    assert.equal(db.subscriptionAuditLogs.length, 1);
  });

  // =========================================================================
  // (7) Duplicate wallet redemption (wallet-checkout & consultation WALLET race)
  // =========================================================================
  await scenario("7. Concurrent duplicate wallet redemption prevents negative balance", async () => {
    const auth2 = await makeBearerHeaders("cust-2"); // passBalance = 300, prod-bowl = 300

    const [wc1, wc2, wc3] = await Promise.all([
      walletCheckoutRoute.POST(
        jsonReq("http://localhost/api/mobile/orders/wallet-checkout", "POST", {
          items: [{ productId: "prod-bowl", quantity: 1 }],
        }, auth2)
      ),
      walletCheckoutRoute.POST(
        jsonReq("http://localhost/api/mobile/orders/wallet-checkout", "POST", {
          items: [{ productId: "prod-bowl", quantity: 1 }],
        }, auth2)
      ),
      walletCheckoutRoute.POST(
        jsonReq("http://localhost/api/mobile/orders/wallet-checkout", "POST", {
          items: [{ productId: "prod-bowl", quantity: 1 }],
        }, auth2)
      ),
    ]);

    const statuses = [wc1.status, wc2.status, wc3.status].sort();
    assert.deepEqual(statuses, [200, 400, 400], "Only 1 of 3 concurrent full-wallet checkouts may succeed");
    assert.equal(db.users.get("cust-2").passBalance, 0, "Balance must never become negative");
    assert.equal(db.orders.size, 1);

    // Also test concurrent wallet consultation booking when balance == fee (599)
    db.users.get("cust-1").passBalance = 599;
    for (const [date, slot] of [
      ["2000-01-01", "10:00 AM - 10:30 AM"],
      ["2099-12-16", "3:00 AM - 3:30 AM"],
      ["invalid", "10:00 AM - 10:30 AM"],
    ]) {
      await assert.rejects(dietitianService.bookConsultation({
        customerId: "cust-1", dietitianId: "prof-approved",
        scheduledDate: new Date(date), timeSlot: slot,
        consultationType: "ONLINE", primaryConcern: "Invalid slot", paymentMethod: "WALLET",
      }), /slot is unavailable/);
    }

    const bookPromises = [
      dietitianService.bookConsultation({
        customerId: "cust-1",
        dietitianId: "prof-approved",
        scheduledDate: new Date("2099-12-16T00:00:00.000Z"),
        timeSlot: "10:00 AM - 10:30 AM",
        consultationType: "ONLINE",
        primaryConcern: "Wallet booking race 1",
        paymentMethod: "WALLET",
      }),
      dietitianService.bookConsultation({
        customerId: "cust-1",
        dietitianId: "prof-approved",
        scheduledDate: new Date("2099-12-17T00:00:00.000Z"),
        timeSlot: "11:00 AM - 11:30 AM",
        consultationType: "ONLINE",
        primaryConcern: "Wallet booking race 2",
        paymentMethod: "WALLET",
      }),
    ];
    const consResults = await Promise.allSettled(bookPromises);
    assert.equal(consResults.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(consResults.filter((r) => r.status === "rejected").length, 1);
    assert.equal(db.users.get("cust-1").passBalance, 0);
  });

  // =========================================================================
  // (8) Unpaid consultation booking (PENDING creation, blocked CONFIRMED/COMPLETED, verify)
  // =========================================================================
  await scenario("8. Unpaid consultation booking stays PENDING & blocks CONFIRMED/COMPLETED until verified", async () => {
    db.activeSessionUser = db.users.get("cust-1");
    const bookRes = await consultationsRoute.POST(
      jsonReq("http://localhost/api/consultations", "POST", {
        dietitianId: "prof-approved",
        scheduledDate: "2099-12-18T00:00:00.000Z",
        timeSlot: "2:00 PM - 2:30 PM",
        consultationType: "ONLINE",
        primaryConcern: "Unpaid booking guard test",
        paymentMethod: "RAZORPAY",
      })
    );
    assert.equal(bookRes.status, 200);
    const bookJson = await bookRes.json();
    const consId = bookJson.consultation.id;
    assert.equal(bookJson.consultation.status, "PENDING");
    assert.equal(bookJson.consultation.paymentStatus, "PENDING");
    assert.equal(bookJson.consultation.meetingLink, null);

    // Assigned dietitian AND Admin must be blocked from confirming or completing before payment
    for (const actor of [db.users.get("diet-approved"), db.users.get("admin-1")]) {
      db.activeSessionUser = actor;
      const confirmUnpaid = await consultationByIdRoute.PATCH(
        jsonReq(`http://localhost/api/consultations/${consId}`, "PATCH", { status: "CONFIRMED" }),
        { params: { id: consId } }
      );
      assert.equal(confirmUnpaid.status, 403);

      const completeUnpaid = await consultationByIdRoute.PATCH(
        jsonReq(`http://localhost/api/consultations/${consId}`, "PATCH", { status: "COMPLETED" }),
        { params: { id: consId } }
      );
      assert.equal(completeUnpaid.status, 403);
    }

    // Another customer cannot verify cust-1's consultation
    db.activeSessionUser = db.users.get("cust-2");
    const otherCustVerify = await consultationVerifyRoute.POST(
      jsonReq("http://localhost/api/consultations/verify", "POST", {
        consultationId: consId,
        razorpayOrderId: bookJson.razorpay.orderId,
        razorpayPaymentId: "pay_cons_other",
        razorpaySignature: signPayment(bookJson.razorpay.orderId, "pay_cons_other"),
      })
    );
    assert.equal(otherCustVerify.status, 403);

    // Owner verifies after Razorpay reports paid -> transitions PENDING -> CONFIRMED + PAID + meetingLink
    db.activeSessionUser = db.users.get("cust-1");
    db.rzpOrders.set(bookJson.razorpay.orderId, {
      ...db.rzpOrders.get(bookJson.razorpay.orderId),
      status: "paid",
      amount_paid: 59900,
    });
    const okVerify = await consultationVerifyRoute.POST(
      jsonReq("http://localhost/api/consultations/verify", "POST", {
        consultationId: consId,
        razorpayOrderId: bookJson.razorpay.orderId,
        razorpayPaymentId: "pay_cons_ok",
        razorpaySignature: signPayment(bookJson.razorpay.orderId, "pay_cons_ok"),
      })
    );
    assert.equal(okVerify.status, 200);
    const okJson = await okVerify.json();
    assert.equal(okJson.consultation.status, "CONFIRMED");
    assert.equal(okJson.consultation.paymentStatus, "PAID");
    assert.ok(okJson.consultation.meetingLink);
  });

  // =========================================================================
  // (9) Revoked JWT usage (isSessionRevoked / isMobileTokenRevoked)
  // =========================================================================
  await scenario("9. Revoked JWT detection on tokenVersion mismatch & isActive: false", async () => {
    // Web isSessionRevoked checks
    assert.equal(authLib.isSessionRevoked({ id: "cust-1", tokenVersion: 0 }, { tokenVersion: 1, isActive: true }), true);
    assert.equal(authLib.isSessionRevoked({ id: "cust-1", tokenVersion: 1 }, { tokenVersion: 1, isActive: false }), true);
    assert.equal(authLib.isSessionRevoked({ id: "cust-1", tokenVersion: 1 }, null), true);
    assert.equal(authLib.isSessionRevoked({ id: "cust-1", tokenVersion: 1 }, { tokenVersion: 1, isActive: true }), false);

    // authOptions.callbacks.jwt update() marks revoked & session() strips user
    db.users.get("cust-1").tokenVersion = 2;
    const jwtResult = await authLib.authOptions.callbacks.jwt({
      token: { id: "cust-1", role: "CUSTOMER", tokenVersion: 0 },
      trigger: "update",
      session: { selectedOutletId: "outlet-A" },
    });
    assert.equal(jwtResult.revoked, true);
    const sessionResult = await authLib.authOptions.callbacks.session({
      session: { user: { id: "cust-1" } },
      token: jwtResult,
    });
    assert.equal(sessionResult.user, undefined);

    const originalLookup = mockPrisma.user.findUnique;
    try {
      mockPrisma.user.findUnique = async () => { throw new Error("Simulated database outage"); };
      const failedToken = await authLib.authOptions.callbacks.jwt({ token: { id: "cust-1" } });
      assert.equal(failedToken.revoked, true);
      const failedSession = await authLib.authOptions.callbacks.session({
        session: { user: { id: "cust-1" } }, token: failedToken,
      });
      assert.equal(failedSession.user, undefined);
    } finally {
      mockPrisma.user.findUnique = originalLookup;
    }

    // Mobile isMobileTokenRevoked checks
    assert.equal(mobileAuthLib.isMobileTokenRevoked({ id: "cust-1", tokenVersion: 0 }, { tokenVersion: 1, isActive: true }), true);
    assert.equal(mobileAuthLib.isMobileTokenRevoked({ id: "cust-1", tokenVersion: 1 }, { tokenVersion: 1, isActive: false }), true);
    assert.equal(mobileAuthLib.isMobileTokenRevoked({ id: "cust-1", tokenVersion: 1 }, null), true);
    assert.equal(mobileAuthLib.isMobileTokenRevoked({ id: "cust-1", tokenVersion: 1 }, { tokenVersion: 1, isActive: true }), false);

    // End-to-end getMobileAuthUser rejects deactivated / missing / tampered Bearer JWTs
    const staleHeaders = await makeBearerHeaders("cust-1", { tokenVersion: 0 });
    db.users.get("cust-1").isActive = false;
    const inactiveAuth = await mobileAuthLib.getMobileAuthUser(
      new Request("http://localhost/api/mobile/orders", { headers: staleHeaders })
    );
    assert.equal(inactiveAuth, null, "Deactivated user Bearer token must be rejected");

    // Tampered/forged unsigned JWT must be rejected
    const forgedJwt = "eyJhbGciOiJub25lIn0.eyJpZCI6ImN1c3QtMSIsImVtYWlsIjoiY3VzdDFAbnV0cmlmbGV4cy5jb20ifQ.";
    const forgedAuth = await mobileAuthLib.getMobileAuthUser(
      new Request("http://localhost/api/mobile/orders", { headers: { Authorization: `Bearer ${forgedJwt}` } })
    );
    assert.equal(forgedAuth, null);
  });

  // =========================================================================
  // (10) Password reset token reuse (concurrent Promise.all, expired, prior invalidation)
  // =========================================================================
  await scenario("10. Password reset single-use, concurrent Promise.all, expiry & prior token invalidation", async () => {
    // 10a. Forgot-password route never leaks devToken or account existence
    const fpExisting = await forgotPasswordRoute.POST(
      jsonReq("http://localhost/api/auth/forgot-password", "POST", { email: "cust1@nutriflexs.com" }, { "x-forwarded-for": "198.51.100.10" })
    );
    assert.equal(fpExisting.status, 200);
    const fpExistingBody = await fpExisting.json();
    assert.equal(fpExistingBody.devToken, undefined);

    const fpUnknown = await forgotPasswordRoute.POST(
      jsonReq("http://localhost/api/auth/forgot-password", "POST", { email: "nobody@nutriflexs.com" }, { "x-forwarded-for": "198.51.100.11" })
    );
    assert.equal(fpUnknown.status, 200);
    assert.deepEqual(await fpUnknown.json(), fpExistingBody);

    // 10b. Prior token invalidation when a second token is generated
    const t1 = await passwordResetLib.createPasswordResetToken("cust1@nutriflexs.com");
    const t2 = await passwordResetLib.createPasswordResetToken("cust1@nutriflexs.com");
    assert.ok(t1.devToken && t2.devToken);

    const useT1 = await passwordResetLib.verifyAndResetPassword({
      token: t1.devToken,
      newPassword: "NewStrongPassword!1",
    });
    assert.equal(useT1.success, false, "Prior reset token must be invalidated when new token is created");

    // 10c. Concurrent Promise.all consumption of t2 -> exactly 1 succeeds, 1 fails
    const [r1, r2] = await Promise.all([
      resetPasswordRoute.POST(
        jsonReq("http://localhost/api/auth/reset-password", "POST", {
          token: t2.devToken,
          newPassword: "NewStrongPassword!2",
          confirmPassword: "NewStrongPassword!2",
        }, { "x-forwarded-for": "198.51.100.12" })
      ),
      resetPasswordRoute.POST(
        jsonReq("http://localhost/api/auth/reset-password", "POST", {
          token: t2.devToken,
          newPassword: "NewStrongPassword!3",
          confirmPassword: "NewStrongPassword!3",
        }, { "x-forwarded-for": "198.51.100.13" })
      ),
    ]);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 400]);

    // 10d. Replay after consumption -> rejected
    const replayRes = await passwordResetLib.verifyAndResetPassword({
      token: t2.devToken,
      newPassword: "NewStrongPassword!4",
    });
    assert.equal(replayRes.success, false);

    // 10e. Expired token rejected
    const t3 = await passwordResetLib.createPasswordResetToken("cust1@nutriflexs.com");
    const t3Hash = crypto.createHash("sha256").update(t3.devToken).digest("hex");
    db.passwordResetTokens.get(t3Hash).expiresAt = new Date(Date.now() - 60_000);
    const expiredRes = await passwordResetLib.verifyAndResetPassword({
      token: t3.devToken,
      newPassword: "NewStrongPassword!5",
    });
    assert.equal(expiredRes.success, false);
    assert.match(expiredRes.error || "", /expired/i);

    // 10f. Fail closed on missing token storage, then enforce single use after recovery.
    db.includePasswordResetDelegate = false;
    await assert.rejects(passwordResetLib.createPasswordResetToken("cust2@nutriflexs.com"), { code: "P2021" });
    db.includePasswordResetDelegate = true;
    const memT1 = await passwordResetLib.createPasswordResetToken("cust2@nutriflexs.com");
    const [mr1, mr2] = await Promise.all([
      passwordResetLib.verifyAndResetPassword({ token: memT1.devToken, newPassword: "MemPassword!1" }),
      passwordResetLib.verifyAndResetPassword({ token: memT1.devToken, newPassword: "MemPassword!2" }),
    ]);
    assert.equal([mr1.success, mr2.success].filter(Boolean).length, 1);
  });

  // =========================================================================
  // (11) Distributed rate-limit enforcement (Upstash REST + memory fallback + DoS isolation)
  // =========================================================================
  await scenario("11. Distributed rate-limit (Upstash pipeline mock, memory fallback & IP/ID isolation)", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-upstash.local";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock_upstash_token";

    try {
      const key = `dist_rl_${Date.now()}`;
      const a1 = await rateLimitLib.checkDistributedRateLimit({ key, maxRequests: 2, windowMs: 60_000 });
      const a2 = await rateLimitLib.checkDistributedRateLimit({ key, maxRequests: 2, windowMs: 60_000 });
      const a3 = await rateLimitLib.checkDistributedRateLimit({ key, maxRequests: 2, windowMs: 60_000 });
      assert.equal(a1.allowed, true);
      assert.equal(a1.backend, "upstash");
      assert.equal(a1.remaining, 1);
      assert.equal(a2.allowed, true);
      assert.equal(a2.remaining, 0);
      assert.equal(a3.allowed, false);
      assert.equal(a3.backend, "upstash");

      await rateLimitLib.resetDistributedRateLimit(key);
      const afterReset = await rateLimitLib.checkDistributedRateLimit({ key, maxRequests: 2, windowMs: 60_000 });
      assert.equal(afterReset.allowed, true);

      // Upstash HTTP 500 -> graceful fallback to memory store, still enforces limit
      upstashForceError = true;
      const fbKey = `fb_rl_${Date.now()}`;
      const f1 = await rateLimitLib.checkDistributedRateLimit({ key: fbKey, maxRequests: 1, windowMs: 60_000 });
      const f2 = await rateLimitLib.checkDistributedRateLimit({ key: fbKey, maxRequests: 1, windowMs: 60_000 });
      assert.equal(f1.allowed, true);
      assert.equal(f1.backend, "memory");
      assert.equal(f2.allowed, false);
      assert.equal(f2.backend, "memory");

      // IP/identifier DoS isolation in NextAuth authorize():
      // Attacker from IP 203.0.113.50 fails 5 times for cust1@nutriflexs.com
      upstashForceError = false;
      const credProvider = authLib.authOptions.providers[0];
      for (let i = 0; i < 5; i++) {
        const res = await credProvider.authorize(
          { email: "cust1@nutriflexs.com", password: "WrongPassword!" },
          { headers: { "x-forwarded-for": `1.2.3.${i}, 203.0.113.50` } }
        );
        assert.equal(res, null);
      }
      // 6th attempt from attacker IP is rate-limited regardless of spoofed leftmost XFF
      await assert.rejects(
        () =>
          credProvider.authorize(
            { email: "cust1@nutriflexs.com", password: "WrongPassword!" },
            { headers: { "x-forwarded-for": "8.8.8.8, 203.0.113.50" } }
          ),
        /Too many failed login attempts/i
      );
      // Victim logging in from legitimate different IP 198.51.100.77 is NOT locked out (returns null for wrong pwd, not rate-limit throw)
      const victimAttempt = await credProvider.authorize(
        { email: "cust1@nutriflexs.com", password: "WrongPassword!" },
        { headers: { "x-forwarded-for": "198.51.100.77" } }
      );
      assert.equal(victimAttempt, null);
    } finally {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
    }
  });

  // =========================================================================
  // (12) Customer / Admin / Kitchen / Trainer / Dietitian authorization boundaries
  // =========================================================================
  await scenario("12. Role & ownership authorization boundaries across all 5 portals", async () => {
    db.orders.set("ord-outlet-b", {
      id: "ord-outlet-b",
      orderNumber: "NF-OUTB",
      userId: "cust-1",
      outletId: "outlet-B",
      status: "CONFIRMED",
      paymentStatus: "PAID",
      paymentMethod: "RAZORPAY",
      totalAmount: 300,
    });
    db.orders.set("ord-cust-1", {
      id: "ord-cust-1",
      orderNumber: "NF-C1",
      userId: "cust-1",
      outletId: "outlet-A",
      status: "ORDER_PLACED",
      paymentStatus: "PENDING",
      paymentMethod: "RAZORPAY",
      totalAmount: 300,
    });
    db.payments.set("ord-cust-1", {
      id: "pay-c1",
      orderId: "ord-cust-1",
      razorpayOrderId: "rzp_c1",
      amount: 300,
      status: "PENDING",
      method: "RAZORPAY",
    });

    // Customer boundaries
    db.activeSessionUser = db.users.get("cust-1");
    assert.equal((await adminStatsRoute.GET()).status, 403);
    assert.equal((await kitchenOrdersRoute.GET(new Request("http://localhost/api/kitchen/orders"))).status, 403);
    assert.equal((await trainerRoute.GET(new Request("http://localhost/api/trainer"))).status, 403);
    assert.equal(
      (await dietPlansRoute.GET(new Request("http://localhost/api/diet-plans?customerId=cust-2"))).status,
      403
    );

    // Cross-customer payment verify IDOR blocked (403)
    const authCust2 = await makeBearerHeaders("cust-2");
    assert.equal(
      (
        await mobileOrdersVerifyRoute.POST(
          jsonReq("http://localhost/api/mobile/orders/verify", "POST", {
            orderId: "ord-cust-1",
            razorpayOrderId: "rzp_c1",
            razorpayPaymentId: "pay_idor",
            razorpaySignature: signPayment("rzp_c1", "pay_idor"),
          }, authCust2)
        )
      ).status,
      403
    );

    // Kitchen boundaries (locked to outlet-A, blocked from outlet-B, admin, trainer)
    db.activeSessionUser = db.users.get("kitchen-a");
    assert.equal((await adminStatsRoute.GET()).status, 403);
    assert.equal((await trainerRoute.GET(new Request("http://localhost/api/trainer"))).status, 403);
    assert.equal(
      (await kitchenOrdersRoute.GET(new Request("http://localhost/api/kitchen/orders?outletId=outlet-B"))).status,
      403
    );
    assert.equal(
      (await kitchenOrdersRoute.GET(new Request("http://localhost/api/kitchen/orders?outletId=outlet-A"))).status,
      200
    );
    assert.equal(
      (
        await orderStatusRoute.PATCH(
          jsonReq("http://localhost/api/orders/ord-outlet-b/status", "PATCH", { status: "PREPARING" }),
          { params: { id: "ord-outlet-b" } }
        )
      ).status,
      403
    );

    // Trainer boundaries (allowed /api/trainer, blocked admin/kitchen/other trainer referral)
    db.activeSessionUser = db.users.get("trainer-1");
    assert.equal((await adminStatsRoute.GET()).status, 403);
    assert.equal((await kitchenOrdersRoute.GET(new Request("http://localhost/api/kitchen/orders"))).status, 403);
    assert.equal((await trainerRoute.GET(new Request("http://localhost/api/trainer"))).status, 200);
    assert.equal(
      (
        await trainerReferralByIdRoute.GET(
          new Request("http://localhost/api/trainer/referrals/ref-2"),
          { params: { id: "ref-2" } }
        )
      ).status,
      403
    );

    // Dietitian boundaries (blocked admin/kitchen/trainer; pending dietitian blocked from authoring plans)
    db.activeSessionUser = db.users.get("diet-pending");
    assert.equal((await adminStatsRoute.GET()).status, 403);
    assert.equal((await kitchenOrdersRoute.GET(new Request("http://localhost/api/kitchen/orders"))).status, 403);
    assert.equal((await trainerRoute.GET(new Request("http://localhost/api/trainer"))).status, 403);
    assert.equal(
      (
        await dietPlansRoute.POST(
          jsonReq("http://localhost/api/diet-plans", "POST", {
            customerId: "cust-1",
            title: "Plan",
            dailyCalorieTarget: 2000,
            proteinTargetGrams: 150,
            carbsTargetGrams: 200,
            fatsTargetGrams: 60,
            meals: [{ mealType: "BREAKFAST", foodName: "Eggs", calories: 300, protein: 24, carbohydrates: 2, fat: 20 }],
          })
        )
      ).status,
      403
    );

    // Approved dietitian cannot read/write diet plans for non-client cust-2
    db.activeSessionUser = db.users.get("diet-approved");
    assert.equal(
      (await dietPlansRoute.GET(new Request("http://localhost/api/diet-plans?customerId=cust-2"))).status,
      403
    );

    // Admin boundaries (authorized on admin, kitchen cross-outlet, and trainer portals)
    db.activeSessionUser = db.users.get("admin-1");
    assert.equal((await adminStatsRoute.GET()).status, 200);
    assert.equal(
      (await kitchenOrdersRoute.GET(new Request("http://localhost/api/kitchen/orders?outletId=outlet-B"))).status,
      200
    );
    assert.equal((await trainerRoute.GET(new Request("http://localhost/api/trainer"))).status, 200);
  });

  console.log(`\n✅ ALL ${passed}/13 ADVERSARIAL SECURITY SCENARIOS PASSED!`);
}

run().catch((err) => {
  console.error("❌ ADVERSARIAL TEST FAILED:", err);
  process.exit(1);
});
