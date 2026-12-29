/**
 * Focused regression tests for Stage 4 auth, access-control, dietitian,
 * consultation, and kitchen order status/wallet-refund security fixes.
 *
 * Runs completely offline/in-memory by stubbing @/lib/prisma and next-auth,
 * so it never touches or mutates any live database.
 */

import assert from "node:assert/strict";
import path from "node:path";
import Module from "node:module";
import crypto from "node:crypto";

const ROOT_DIR = path.resolve(__dirname, "..");

// ---------------------------------------------------------------------------
// 1. In-memory mock state & Prisma stub
// ---------------------------------------------------------------------------

interface MockState {
  users: Map<string, any>;
  gyms: Map<string, any>;
  outlets: Map<string, any>;
  staffAccessCodes: Map<string, any>;
  dietitianProfiles: Map<string, any>;
  consultations: Map<string, any>;
  consultationMessages: any[];
  dietPlans: any[];
  orders: Map<string, any>;
  payments: Map<string, any>;
  walletTransactions: Map<string, any>;
  inventoryItems: any[];
  orderInventoryReservations: any[];
  kitchenInventoryMovements: any[];
  currentSession: any;
}

const state: MockState = {
  users: new Map(),
  gyms: new Map(),
  outlets: new Map(),
  staffAccessCodes: new Map(),
  dietitianProfiles: new Map(),
  consultations: new Map(),
  consultationMessages: [],
  dietPlans: [],
  orders: new Map(),
  payments: new Map(),
  walletTransactions: new Map(),
  inventoryItems: [],
  orderInventoryReservations: [],
  kitchenInventoryMovements: [],
  currentSession: null,
};

function resetState() {
  state.users.clear();
  state.gyms.clear();
  state.outlets.clear();
  state.staffAccessCodes.clear();
  state.dietitianProfiles.clear();
  state.consultations.clear();
  state.consultationMessages = [];
  state.dietPlans = [];
  state.orders.clear();
  state.payments.clear();
  state.inventoryItems = [];
  state.orderInventoryReservations = [];
  state.kitchenInventoryMovements = [];
  state.currentSession = null;

  state.gyms.set("gym-A", { id: "gym-A", name: "Gym A", isActive: true });
  state.gyms.set("gym-B", { id: "gym-B", name: "Gym B", isActive: true });
  state.gyms.set("gym-inactive", { id: "gym-inactive", name: "Gym Inactive", isActive: false });

  state.outlets.set("outlet-A", {
    id: "outlet-A",
    name: "Outlet A",
    gymId: "gym-A",
    isActive: true,
    isAvailable: true,
  });
  state.outlets.set("outlet-B", {
    id: "outlet-B",
    name: "Outlet B",
    gymId: "gym-B",
    isActive: true,
    isAvailable: true,
  });
  state.outlets.set("outlet-inactive", {
    id: "outlet-inactive",
    name: "Outlet Inactive",
    gymId: "gym-A",
    isActive: false,
    isAvailable: false,
  });

  state.users.set("user-admin", {
    id: "user-admin",
    name: "Admin User",
    email: "admin@nutriflexs.com",
    role: "ADMIN",
    selectedGymId: "gym-A",
    selectedOutletId: "outlet-A",
    passBalance: 0,
  });

  state.users.set("user-kitchen-a", {
    id: "user-kitchen-a",
    name: "Kitchen Staff A",
    email: "kitchen-a@nutriflexs.com",
    role: "KITCHEN",
    selectedGymId: "gym-A",
    selectedOutletId: "outlet-A",
    passBalance: 0,
  });

  state.users.set("user-kitchen-unassigned", {
    id: "user-kitchen-unassigned",
    name: "Kitchen Staff Unassigned",
    email: "kitchen-unassigned@nutriflexs.com",
    role: "KITCHEN",
    selectedGymId: null,
    selectedOutletId: null,
    passBalance: 0,
  });

  state.users.set("user-cust-1", {
    id: "user-cust-1",
    name: "Customer One",
    email: "cust1@nutriflexs.com",
    role: "CUSTOMER",
    selectedGymId: "gym-A",
    selectedOutletId: "outlet-A",
    passBalance: 500,
  });

  state.users.set("user-cust-2", {
    id: "user-cust-2",
    name: "Customer Two",
    email: "cust2@nutriflexs.com",
    role: "CUSTOMER",
    selectedGymId: "gym-A",
    selectedOutletId: "outlet-A",
    passBalance: 100,
  });

  state.users.set("user-diet-approved", {
    id: "user-diet-approved",
    name: "Dr. Approved",
    email: "diet-approved@nutriflexs.com",
    role: "DIETITIAN",
    selectedGymId: null,
    selectedOutletId: null,
    passBalance: 0,
  });

  state.users.set("user-diet-pending", {
    id: "user-diet-pending",
    name: "Dr. Pending",
    email: "diet-pending@nutriflexs.com",
    role: "DIETITIAN",
    selectedGymId: null,
    selectedOutletId: null,
    passBalance: 0,
  });

  state.dietitianProfiles.set("prof-approved", {
    id: "prof-approved",
    userId: "user-diet-approved",
    fullName: "Dr. Approved",
    isVerified: true,
    verificationStatus: "APPROVED",
  });

  state.dietitianProfiles.set("prof-pending", {
    id: "prof-pending",
    userId: "user-diet-pending",
    fullName: "Dr. Pending",
    isVerified: false,
    verificationStatus: "PENDING",
  });

  state.consultations.set("cons-1", {
    id: "cons-1",
    customerId: "user-cust-1",
    dietitianId: "prof-approved",
    status: "CONFIRMED",
    paymentStatus: "PAID",
    scheduledDate: new Date(),
    timeSlot: "10:00 AM - 10:30 AM",
    fee: 599,
  });

  // Consultation where user-diet-pending is the CUSTOMER with prof-approved
  state.consultations.set("cons-diet-as-cust", {
    id: "cons-diet-as-cust",
    customerId: "user-diet-pending",
    dietitianId: "prof-approved",
    status: "CONFIRMED",
    paymentStatus: "PAID",
    scheduledDate: new Date(),
    timeSlot: "11:00 AM - 11:30 AM",
    fee: 599,
  });
}

function findUser(where: any) {
  if (!where) return null;
  if (where.id) return state.users.get(where.id) || null;
  if (where.email) {
    for (const u of state.users.values()) {
      if (u.email === where.email) return u;
    }
  }
  return null;
}

function attachOrderRelations(ord: any) {
  if (!ord) return null;
  return {
    ...ord,
    items: ord.items || [],
    inventoryReservations: state.orderInventoryReservations.filter((r) => r.orderId === ord.id),
    payment: state.payments.get(ord.id) || null,
    user: findUser({ id: ord.userId }),
    outlet: state.outlets.get(ord.outletId) || null,
  };
}

function attachConsultationRelations(c: any) {
  if (!c) return null;
  const prof = state.dietitianProfiles.get(c.dietitianId) || null;
  const profUser = prof ? findUser({ id: prof.userId }) : null;
  return {
    ...c,
    dietitian: prof ? { ...prof, user: profUser } : null,
    customer: findUser({ id: c.customerId }),
    dietPlan: state.dietPlans.find((p) => p.consultationId === c.id) || null,
  };
}

function matchesWhere(item: any, where: any): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (k === "OR" && Array.isArray(v)) {
      if (!v.some((sub) => matchesWhere(item, sub))) return false;
      continue;
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if ("notIn" in v && Array.isArray((v as any).notIn)) {
        if ((v as any).notIn.includes(item[k])) return false;
        continue;
      }
      if ("lt" in v) {
        if (!(item[k] < (v as any).lt)) return false;
        continue;
      }
      if ("gt" in v) {
        if (!(item[k] > (v as any).gt)) return false;
        continue;
      }
    }
    if (item[k] !== v) return false;
  }
  return true;
}

const mockPrisma: any = {
  $transaction: async (fn: any) => fn(mockPrisma),
  walletTransaction: {
    create: async ({ data }: any) => {
      if (state.walletTransactions.has(data.idempotencyKey)) {
        throw Object.assign(new Error("Duplicate wallet entry"), { code: "P2002" });
      }
      state.walletTransactions.set(data.idempotencyKey, data);
      return data;
    },
  },
  user: {
    findUniqueOrThrow: async ({ where }: any) => {
      const user = state.users.get(where.id);
      if (!user) throw new Error("User not found");
      return { passBalance: user.passBalance };
    },
    findUnique: async ({ where }: any) => findUser(where),
    findFirst: async ({ where }: any) => {
      for (const u of state.users.values()) {
        if (matchesWhere(u, where)) return u;
      }
      return null;
    },
    create: async ({ data }: any) => {
      const id = data.id || `user-${crypto.randomUUID()}`;
      const record = { ...data, id };
      state.users.set(id, record);
      return record;
    },
    update: async ({ where, data }: any) => {
      const u = findUser(where);
      if (!u) throw new Error("User not found");
      if (data.passBalance?.increment) {
        u.passBalance = (u.passBalance || 0) + data.passBalance.increment;
      }
      for (const [k, v] of Object.entries(data)) {
        if (k !== "passBalance" || typeof v === "number") {
          u[k] = v;
        }
      }
      return u;
    },
  },
  gym: {
    findFirst: async ({ where }: any) => {
      for (const g of state.gyms.values()) {
        if (matchesWhere(g, where)) return g;
      }
      return null;
    },
    findUnique: async ({ where }: any) => state.gyms.get(where.id) || null,
  },
  outlet: {
    findFirst: async ({ where }: any) => {
      for (const o of state.outlets.values()) {
        if (matchesWhere(o, where)) return o;
      }
      return null;
    },
    findUnique: async ({ where }: any) => state.outlets.get(where.id) || null,
  },
  staffAccessCode: {
    findUnique: async ({ where }: any) => {
      for (const c of state.staffAccessCodes.values()) {
        if (where.codeHash && c.codeHash === where.codeHash) return c;
        if (where.id && c.id === where.id) return c;
      }
      return null;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const c of state.staffAccessCodes.values()) {
        if (matchesWhere(c, where)) {
          if (data.usedCount?.increment) {
            c.usedCount += data.usedCount.increment;
          }
          count++;
        }
      }
      return { count };
    },
  },
  dietitianProfile: {
    findUnique: async ({ where }: any) => {
      for (const p of state.dietitianProfiles.values()) {
        if (where.id && p.id === where.id) return p;
        if (where.userId && p.userId === where.userId) return p;
      }
      return null;
    },
  },
  consultation: {
    findUnique: async ({ where }: any) =>
      attachConsultationRelations(state.consultations.get(where.id) || null),
    findFirst: async ({ where }: any) => {
      for (const c of state.consultations.values()) {
        if (matchesWhere(c, where)) return attachConsultationRelations(c);
      }
      return null;
    },
    update: async ({ where, data }: any) => {
      const c = state.consultations.get(where.id);
      if (!c) throw new Error("Consultation not found");
      Object.assign(c, data);
      return attachConsultationRelations(c);
    },
  },
  consultationMessage: {
    findMany: async ({ where }: any) =>
      state.consultationMessages
        .filter((m) => m.consultationId === where.consultationId)
        .map((m) => ({ ...m, sender: findUser({ id: m.senderId }) })),
    create: async ({ data }: any) => {
      const msg = { id: `msg-${crypto.randomUUID()}`, createdAt: new Date(), ...data };
      state.consultationMessages.push(msg);
      return { ...msg, sender: findUser({ id: msg.senderId }) };
    },
  },
  dietPlan: {
    findFirst: async ({ where }: any) =>
      state.dietPlans.find((p) => matchesWhere(p, where)) || null,
    findMany: async ({ where }: any) =>
      state.dietPlans.filter((p) => matchesWhere(p, where)),
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const p of state.dietPlans) {
        if (matchesWhere(p, where)) {
          Object.assign(p, data);
          count++;
        }
      }
      return { count };
    },
    create: async ({ data }: any) => {
      const { meals, ...rest } = data;
      const plan = {
        id: `plan-${crypto.randomUUID()}`,
        createdAt: new Date(),
        ...rest,
        meals: (meals?.create || []).map((m: any, i: number) => ({
          id: `meal-${i}-${crypto.randomUUID()}`,
          ...m,
        })),
        dietitian: state.dietitianProfiles.get(rest.dietitianId) || null,
      };
      state.dietPlans.push(plan);
      return plan;
    },
  },
  order: {
    findUnique: async ({ where }: any) =>
      attachOrderRelations(state.orders.get(where.id) || null),
    findUniqueOrThrow: async ({ where }: any) => {
      const ord = state.orders.get(where.id);
      if (!ord) throw new Error("Order not found");
      return attachOrderRelations(ord);
    },
    findMany: async ({ where }: any) => {
      const res: any[] = [];
      for (const o of state.orders.values()) {
        if (matchesWhere(o, where)) res.push(attachOrderRelations(o));
      }
      return res;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const o of state.orders.values()) {
        if (matchesWhere(o, where)) {
          Object.assign(o, data);
          count++;
        }
      }
      return { count };
    },
  },
  payment: {
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const p of state.payments.values()) {
        if (matchesWhere(p, where)) {
          Object.assign(p, data);
          count++;
        }
      }
      return { count };
    },
  },
  orderInventoryReservation: {
    findMany: async ({ where }: any) =>
      state.orderInventoryReservations.filter((r) => matchesWhere(r, where)),
    update: async ({ where, data }: any) => {
      const r = state.orderInventoryReservations.find((x) => x.id === where.id);
      if (r) Object.assign(r, data);
      return r;
    },
  },
  inventoryItem: {
    findUnique: async () => null,
    update: async () => ({}),
  },
  kitchenInventoryMovement: {
    create: async ({ data }: any) => {
      state.kitchenInventoryMovements.push(data);
      return data;
    },
  },
};

// ---------------------------------------------------------------------------
// 2. Module resolution hooks for @/*, prisma, next-auth, and non-essential services
// ---------------------------------------------------------------------------

const originalResolveFilename = (Module as any)._resolveFilename;
const MOCK_MODULES: Record<string, any> = {};

(Module as any)._resolveFilename = function (request: string, parent: any, isMain: boolean, options: any) {
  if (request in MOCK_MODULES) {
    return request;
  }
  if (request.startsWith("@/")) {
    const mapped = path.join(ROOT_DIR, request.slice(2));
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
}

registerMock("@/lib/prisma", {
  prisma: mockPrisma,
  withDbRetry: async (fn: any) => fn(),
});

registerMock("next-auth", {
  getServerSession: async () => state.currentSession,
});

registerMock("next-auth/providers/credentials", {
  __esModule: true,
  default: (cfg: any) => cfg,
});

const refundRequests: string[] = [];
registerMock("@/lib/razorpay", {
  fetchRazorpayPayment: async () => ({ status: "captured", amount: 18000, amount_refunded: 0 }),
  refundRazorpayPayment: async (id: string) => { refundRequests.push(id); },
});

registerMock("@/lib/cache", {
  getCached: () => null,
  setCached: () => {},
  invalidateCacheByTag: () => {},
});

registerMock("@/lib/rate-limit", {
  checkRateLimit: () => ({ allowed: true, resetMs: 60000 }),
  resetRateLimit: () => {},
  getClientIp: () => "127.0.0.1",
});

registerMock("@/services/nutrition.service", {
  syncCompletedOrderToNutritionDiary: async () => ({ synced: 0, skipped: 0 }),
});

registerMock("@/services/rewards.service", {
  reversePurchaseFuelPoints: async () => ({ reversed: false, points: 0 }),
});

registerMock("@/services/order.service", {
  createOrder: async () => ({}),
  getUserOrders: async () => [],
  getKitchenOrders: async (outletId?: string) => {
    const list: any[] = [];
    for (const o of state.orders.values()) {
      if (!outletId || o.outletId === outletId) list.push(o);
    }
    return list;
  },
  getOrderById: async (id: string) => attachOrderRelations(state.orders.get(id) || null),
  updateOrderStatus: async () => ({}),
});

// ---------------------------------------------------------------------------
// 3. Load actual application modules
// ---------------------------------------------------------------------------

const { authOptions } = require("../lib/auth");
const { getKitchenAuthContext } = require("../lib/kitchen-auth");
const staffAccessCodes = require("../lib/staff-access-codes");
const registerRoute = require("../app/api/auth/register/route");
const dietPlansRoute = require("../app/api/diet-plans/route");
const consultationByIdRoute = require("../app/api/consultations/[id]/route");
const consultationMessagesRoute = require("../app/api/consultations/[id]/messages/route");
const ordersRoute = require("../app/api/orders/route");
const orderByIdRoute = require("../app/api/orders/[id]/route");
const orderStatusRoute = require("../app/api/orders/[id]/status/route");
const dietitianService = require("../services/dietitian.service");
const kitchenOrdersService = require("../services/kitchen-orders.service");

// ---------------------------------------------------------------------------
// 4. Test runner
// ---------------------------------------------------------------------------

let passed = 0;

async function test(name: string, fn: () => Promise<void>) {
  resetState();
  await fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

function makeReq(url: string, method = "GET", body?: any) {
  return new Request(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function run() {
  console.log("Running Stage 4 security & auth regression tests...\n");

  // 1. Cross-outlet bypass via session update() & kitchen auth DB validation
  await test("1a. callbacks.jwt update() ignores client-supplied selectedOutletId & selectedGymId for KITCHEN", async () => {
    const token: any = {
      id: "user-kitchen-a",
      role: "KITCHEN",
      selectedGymId: "gym-A",
      selectedOutletId: "outlet-A",
    };
    const updated = await authOptions.callbacks!.jwt!({
      token,
      trigger: "update",
      session: { selectedOutletId: "outlet-B", selectedGymId: "gym-B" },
    } as any);

    assert.equal(updated.selectedOutletId, "outlet-A");
    assert.equal(updated.selectedGymId, "gym-A");
  });

  await test("1b. callbacks.jwt update() allows ADMIN to switch to active outlet/gym and rejects inactive", async () => {
    const token: any = {
      id: "user-admin",
      role: "ADMIN",
      selectedGymId: "gym-A",
      selectedOutletId: "outlet-A",
    };
    const switched = await authOptions.callbacks!.jwt!({
      token: { ...token },
      trigger: "update",
      session: { selectedOutletId: "outlet-B", selectedGymId: "gym-B" },
    } as any);
    assert.equal(switched.selectedOutletId, "outlet-B");
    assert.equal(switched.selectedGymId, "gym-B");

    const blocked = await authOptions.callbacks!.jwt!({
      token: { ...token },
      trigger: "update",
      session: { selectedOutletId: "outlet-inactive", selectedGymId: "gym-inactive" },
    } as any);
    assert.equal(blocked.selectedOutletId, "outlet-A");
    assert.equal(blocked.selectedGymId, "gym-A");
  });

  await test("1c. getKitchenAuthContext ignores spoofed session outlet/role and gates unassigned KITCHEN in prod", async () => {
    state.currentSession = {
      user: {
        id: "user-kitchen-a",
        email: "kitchen-a@nutriflexs.com",
        role: "ADMIN",
        selectedOutletId: "outlet-B",
      },
    };
    const crossOutlet = await getKitchenAuthContext("outlet-B");
    assert.equal(crossOutlet.status, 403);

    const ownOutlet = await getKitchenAuthContext("outlet-A");
    assert.equal(ownOutlet.context?.role, "KITCHEN");
    assert.equal(ownOutlet.context?.outletId, "outlet-A");

    const prevEnv = process.env.NODE_ENV;
    (process.env as any).NODE_ENV = "production";
    try {
      state.currentSession = {
        user: {
          id: "user-kitchen-unassigned",
          email: "kitchen-unassigned@nutriflexs.com",
          role: "KITCHEN",
          selectedOutletId: "outlet-B",
        },
      };
      const prodUnassigned = await getKitchenAuthContext();
      assert.equal(prodUnassigned.status, 403);
      assert.equal(state.users.get("user-kitchen-unassigned").selectedOutletId, null);
    } finally {
      (process.env as any).NODE_ENV = prevEnv;
    }
  });

  await test("1d. /api/orders, /api/orders/[id], /api/orders/[id]/status enforce DB outlet & role", async () => {
    state.orders.set("ord-b", {
      id: "ord-b",
      orderNumber: "NF-9001",
      userId: "user-cust-1",
      outletId: "outlet-B",
      status: "CONFIRMED",
      paymentStatus: "PAID",
      paymentMethod: "RAZORPAY",
      totalAmount: 300,
    });

    // Spoofed JWT claims outlet-B while DB says outlet-A
    state.currentSession = {
      user: {
        id: "user-kitchen-a",
        email: "kitchen-a@nutriflexs.com",
        role: "KITCHEN",
        selectedOutletId: "outlet-B",
      },
    };

    const listRes = await ordersRoute.GET(makeReq("http://localhost/api/orders?view=kitchen&outletId=outlet-B"));
    assert.equal(listRes.status, 403);

    const getRes = await orderByIdRoute.GET(makeReq("http://localhost/api/orders/ord-b"), {
      params: { id: "ord-b" },
    });
    assert.equal(getRes.status, 403);

    const patchRes = await orderStatusRoute.PATCH(
      makeReq("http://localhost/api/orders/ord-b/status", "PATCH", { status: "PREPARING" }),
      { params: { id: "ord-b" } }
    );
    assert.equal(patchRes.status, 403);
  });

  // 2. Diet plans IDOR & unverified dietitian writes
  await test("2a. GET /api/diet-plans prevents customer & unrelated dietitian IDOR", async () => {
    // Customer 2 trying to read Customer 1's diet plan -> 403
    state.currentSession = { user: { id: "user-cust-2", email: "cust2@nutriflexs.com", role: "CUSTOMER" } };
    const custIdorRes = await dietPlansRoute.GET(
      makeReq("http://localhost/api/diet-plans?customerId=user-cust-1")
    );
    assert.equal(custIdorRes.status, 403);

    // Customer 1 reading own -> 200
    state.currentSession = { user: { id: "user-cust-1", email: "cust1@nutriflexs.com", role: "CUSTOMER" } };
    const custOwnRes = await dietPlansRoute.GET(makeReq("http://localhost/api/diet-plans"));
    assert.equal(custOwnRes.status, 200);

    // Approved dietitian reading unrelated Customer 2 -> 403
    state.currentSession = {
      user: { id: "user-diet-approved", email: "diet-approved@nutriflexs.com", role: "DIETITIAN" },
    };
    const dietUnrelatedRes = await dietPlansRoute.GET(
      makeReq("http://localhost/api/diet-plans?customerId=user-cust-2")
    );
    assert.equal(dietUnrelatedRes.status, 403);

    // Approved dietitian reading consultation client Customer 1 -> 200
    const dietClientRes = await dietPlansRoute.GET(
      makeReq("http://localhost/api/diet-plans?customerId=user-cust-1")
    );
    assert.equal(dietClientRes.status, 200);

    // Admin reading any -> 200
    state.currentSession = { user: { id: "user-admin", email: "admin@nutriflexs.com", role: "ADMIN" } };
    const adminRes = await dietPlansRoute.GET(
      makeReq("http://localhost/api/diet-plans?customerId=user-cust-2")
    );
    assert.equal(adminRes.status, 200);
  });

  await test("2b. POST /api/diet-plans blocks unverified dietitian & dietitian without consultation", async () => {
    const validPayload = {
      customerId: "user-cust-1",
      title: "High Protein Plan",
      dailyCalorieTarget: 2200,
      proteinTargetGrams: 150,
      carbsTargetGrams: 220,
      fatsTargetGrams: 60,
      meals: [
        {
          mealType: "BREAKFAST",
          foodName: "Oats & Whey",
          calories: 400,
          protein: 30,
          carbohydrates: 50,
          fat: 8,
        },
      ],
    };

    // Pending/unverified dietitian -> 403
    state.currentSession = {
      user: { id: "user-diet-pending", email: "diet-pending@nutriflexs.com", role: "DIETITIAN" },
    };
    const unverifiedRes = await dietPlansRoute.POST(
      makeReq("http://localhost/api/diet-plans", "POST", validPayload)
    );
    assert.equal(unverifiedRes.status, 403);

    // Approved dietitian targeting unrelated customer -> 403
    state.currentSession = {
      user: { id: "user-diet-approved", email: "diet-approved@nutriflexs.com", role: "DIETITIAN" },
    };
    const noConsultRes = await dietPlansRoute.POST(
      makeReq("http://localhost/api/diet-plans", "POST", { ...validPayload, customerId: "user-cust-2" })
    );
    assert.equal(noConsultRes.status, 403);

    // Approved dietitian targeting consultation client -> 200
    const okRes = await dietPlansRoute.POST(
      makeReq("http://localhost/api/diet-plans", "POST", {
        ...validPayload,
        consultationId: "cons-1",
      })
    );
    assert.equal(okRes.status, 200);
  });

  // 3. Kitchen registration outlet lock & 4. Hardcoded STAFF_CODE_SECRET guard
  await test("3 & 4. Kitchen registration enforces outlet-bound code & STAFF_CODE_SECRET throws in prod", async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevStaff = process.env.STAFF_CODE_SECRET;
    const prevNextAuth = process.env.NEXTAUTH_SECRET;
    const prevAuth = process.env.AUTH_SECRET;

    (process.env as any).NODE_ENV = "production";
    delete process.env.STAFF_CODE_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    delete process.env.AUTH_SECRET;

    try {
      assert.throws(() => staffAccessCodes.hashAccessCode("NF-KTCH-1234-5678"), /must be set in production/);
    } finally {
      (process.env as any).NODE_ENV = prevEnv;
      if (prevStaff !== undefined) process.env.STAFF_CODE_SECRET = prevStaff;
      if (prevNextAuth !== undefined) process.env.NEXTAUTH_SECRET = prevNextAuth;
      if (prevAuth !== undefined) process.env.AUTH_SECRET = prevAuth;
    }

    const code = "NF-KTCH-LOCK-0001";
    const codeHash = staffAccessCodes.hashAccessCode(code);
    state.staffAccessCodes.set("code-1", {
      id: "code-1",
      codeHash,
      role: "KITCHEN",
      outletId: "outlet-A",
      isActive: true,
      expiresAt: null,
      maxUses: 5,
      usedCount: 0,
      isDevSeed: false,
    });

    // Attempt registering for outlet-B with outlet-A-scoped code -> 403
    const mismatchRes = await registerRoute.POST(
      makeReq("http://localhost/api/auth/register", "POST", {
        name: "Rogue Chef",
        email: "roguechef@nutriflexs.com",
        password: "Password123!",
        portal: "kitchen",
        accessCode: code,
        outletId: "outlet-B",
      })
    );
    assert.equal(mismatchRes.status, 403);
    assert.equal(state.staffAccessCodes.get("code-1").usedCount, 0);

    // Registering for matching outlet-A -> 200 & persisted outlet-A
    const matchRes = await registerRoute.POST(
      makeReq("http://localhost/api/auth/register", "POST", {
        name: "Chef A",
        email: "chefa@nutriflexs.com",
        password: "Password123!",
        portal: "kitchen",
        accessCode: code,
        outletId: "outlet-A",
      })
    );
    assert.equal(matchRes.status, 200);
    const matchJson = await matchRes.json();
    assert.equal(matchJson.user.selectedOutletId, "outlet-A");
  });

  // 5. Consultation status transitions & message Zod validation
  await test("5a. Consultation status enforces role & state-machine rules", async () => {
    // Customer cannot mark CONFIRMED consultation COMPLETED -> 403
    state.currentSession = { user: { id: "user-cust-1", email: "cust1@nutriflexs.com", role: "CUSTOMER" } };
    const custCompleteRes = await consultationByIdRoute.PATCH(
      makeReq("http://localhost/api/consultations/cons-1", "PATCH", { status: "COMPLETED" }),
      { params: { id: "cons-1" } }
    );
    assert.equal(custCompleteRes.status, 403);

    // Dietitian acting as customer on cons-diet-as-cust cannot mark it COMPLETED -> 403
    state.currentSession = {
      user: { id: "user-diet-pending", email: "diet-pending@nutriflexs.com", role: "DIETITIAN" },
    };
    const dietAsCustRes = await consultationByIdRoute.PATCH(
      makeReq("http://localhost/api/consultations/cons-diet-as-cust", "PATCH", { status: "COMPLETED" }),
      { params: { id: "cons-diet-as-cust" } }
    );
    assert.equal(dietAsCustRes.status, 403);

    // Customer cancelling cons-1 -> 200
    state.currentSession = { user: { id: "user-cust-1", email: "cust1@nutriflexs.com", role: "CUSTOMER" } };
    const custCancelRes = await consultationByIdRoute.PATCH(
      makeReq("http://localhost/api/consultations/cons-1", "PATCH", {
        status: "CANCELLED",
        reason: "Schedule conflict",
      }),
      { params: { id: "cons-1" } }
    );
    assert.equal(custCancelRes.status, 200);

    // Assigned dietitian cannot complete an already CANCELLED consultation -> 400
    state.currentSession = {
      user: { id: "user-diet-approved", email: "diet-approved@nutriflexs.com", role: "DIETITIAN" },
    };
    const reopenRes = await consultationByIdRoute.PATCH(
      makeReq("http://localhost/api/consultations/cons-1", "PATCH", { status: "COMPLETED" }),
      { params: { id: "cons-1" } }
    );
    assert.equal(reopenRes.status, 400);

    // Assigned dietitian completing CONFIRMED consultation cons-diet-as-cust -> 200
    const completeOkRes = await consultationByIdRoute.PATCH(
      makeReq("http://localhost/api/consultations/cons-diet-as-cust", "PATCH", { status: "COMPLETED" }),
      { params: { id: "cons-diet-as-cust" } }
    );
    assert.equal(completeOkRes.status, 200);
  });

  await test("5b. Consultation messages validate content length & imageUrl scheme", async () => {
    state.currentSession = { user: { id: "user-cust-1", email: "cust1@nutriflexs.com", role: "CUSTOMER" } };

    const longRes = await consultationMessagesRoute.POST(
      makeReq("http://localhost/api/consultations/cons-1/messages", "POST", {
        content: "a".repeat(2001),
      }),
      { params: { id: "cons-1" } }
    );
    assert.equal(longRes.status, 400);

    const xssUrlRes = await consultationMessagesRoute.POST(
      makeReq("http://localhost/api/consultations/cons-1/messages", "POST", {
        content: "Check this photo",
        imageUrl: "javascript:alert(1)",
      }),
      { params: { id: "cons-1" } }
    );
    assert.equal(xssUrlRes.status, 400);

    const protoRelRes = await consultationMessagesRoute.POST(
      makeReq("http://localhost/api/consultations/cons-1/messages", "POST", {
        content: "Check this photo",
        imageUrl: "//evil.example/img.png",
      }),
      { params: { id: "cons-1" } }
    );
    assert.equal(protoRelRes.status, 400);

    const validHttpsRes = await consultationMessagesRoute.POST(
      makeReq("http://localhost/api/consultations/cons-1/messages", "POST", {
        content: "Lunch meal photo",
        imageUrl: "https://images.unsplash.com/photo-1540420773420-3366772f4999",
      }),
      { params: { id: "cons-1" } }
    );
    assert.equal(validHttpsRes.status, 200);

    const validRelRes = await consultationMessagesRoute.POST(
      makeReq("http://localhost/api/consultations/cons-1/messages", "POST", {
        content: "Uploaded meal photo",
        imageUrl: "/uploads/meal-1.jpg",
      }),
      { params: { id: "cons-1" } }
    );
    assert.equal(validRelRes.status, 200);
  });

  // 6. Order status transitions & atomic wallet passBalance refund
  await test("6a. Order status blocks completing unpaid Razorpay orders & terminal transitions", async () => {
    state.currentSession = {
      user: { id: "user-kitchen-a", email: "kitchen-a@nutriflexs.com", role: "KITCHEN" },
    };

    state.orders.set("ord-unpaid", {
      id: "ord-unpaid",
      orderNumber: "NF-1001",
      userId: "user-cust-1",
      outletId: "outlet-A",
      status: "READY_FOR_PICKUP",
      paymentStatus: "PENDING",
      paymentMethod: "RAZORPAY",
      totalAmount: 350,
    });

    const unpaidCompleteRes = await orderStatusRoute.PATCH(
      makeReq("http://localhost/api/orders/ord-unpaid/status", "PATCH", { status: "COMPLETED" }),
      { params: { id: "ord-unpaid" } }
    );
    assert.equal(unpaidCompleteRes.status, 400);
    assert.equal(state.orders.get("ord-unpaid").status, "READY_FOR_PICKUP");
  });

  await test("6b. Order cancellation refunds passBalance ONLY for PAID wallet/partial-wallet orders", async () => {
    state.currentSession = {
      user: { id: "user-kitchen-a", email: "kitchen-a@nutriflexs.com", role: "KITCHEN" },
    };

    // Unpaid partial-wallet order: cancelling must NOT credit passBalance
    state.orders.set("ord-pending-partial", {
      id: "ord-pending-partial",
      orderNumber: "NF-1002",
      userId: "user-cust-1",
      outletId: "outlet-A",
      status: "ORDER_PLACED",
      paymentStatus: "PENDING",
      paymentMethod: "PARTIAL_WALLET:150",
      totalAmount: 200,
    });
    const pendingCancelRes = await orderStatusRoute.PATCH(
      makeReq("http://localhost/api/orders/ord-pending-partial/status", "PATCH", {
        status: "CANCELLED",
        reason: "Abandoned",
      }),
      { params: { id: "ord-pending-partial" } }
    );
    assert.equal(pendingCancelRes.status, 200);
    assert.equal(state.users.get("user-cust-1").passBalance, 500);
    assert.equal(state.walletTransactions.size, 0);

    // Paid WALLET order (250): cancelling refunds 250 and marks REFUNDED
    state.orders.set("ord-paid-wallet", {
      id: "ord-paid-wallet",
      orderNumber: "NF-1003",
      userId: "user-cust-1",
      outletId: "outlet-A",
      status: "CONFIRMED",
      paymentStatus: "PAID",
      paymentMethod: "WALLET",
      totalAmount: 250,
    });
    state.payments.set("ord-paid-wallet", {
      id: "pay-1",
      orderId: "ord-paid-wallet",
      amount: 250,
      status: "PAID",
      method: "WALLET",
    });

    const walletCancelRes = await orderStatusRoute.PATCH(
      makeReq("http://localhost/api/orders/ord-paid-wallet/status", "PATCH", {
        status: "CANCELLED",
        reason: "Out of stock",
      }),
      { params: { id: "ord-paid-wallet" } }
    );
    assert.equal(walletCancelRes.status, 200);
    assert.deepEqual(state.walletTransactions.get("REFUND:ord-paid-wallet"), {
      userId: "user-cust-1",
      type: "REFUND",
      referenceType: "ORDER",
      referenceId: "ord-paid-wallet",
      amount: 250,
      balanceBefore: 500,
      balanceAfter: 750,
      idempotencyKey: "REFUND:ord-paid-wallet",
    });
    await orderStatusRoute.PATCH(
      makeReq("http://localhost/api/orders/ord-paid-wallet/status", "PATCH", {
        status: "CANCELLED",
        reason: "Kitchen closed",
      }),
      { params: { id: "ord-paid-wallet" } }
    );
    assert.equal(state.walletTransactions.size, 1, "Cancellation replay must not post another refund");
    assert.equal(state.users.get("user-cust-1").passBalance, 750);
    assert.equal(state.orders.get("ord-paid-wallet").paymentStatus, "REFUNDED");
    assert.equal(state.payments.get("ord-paid-wallet").status, "REFUNDED");

    // Re-cancelling or completing CANCELLED order must fail -> 400 (no double refund)
    const doubleCompleteRes = await orderStatusRoute.PATCH(
      makeReq("http://localhost/api/orders/ord-paid-wallet/status", "PATCH", {
        status: "COMPLETED",
      }),
      { params: { id: "ord-paid-wallet" } }
    );
    assert.equal(doubleCompleteRes.status, 400);
    assert.equal(state.users.get("user-cust-1").passBalance, 750);

    // Paid PARTIAL_WALLET:120 order: cancelling refunds 120
    state.orders.set("ord-paid-partial", {
      id: "ord-paid-partial",
      orderNumber: "NF-1004",
      userId: "user-cust-1",
      outletId: "outlet-A",
      status: "PREPARING",
      paymentStatus: "PAID",
      paymentMethod: "PARTIAL_WALLET:120",
      totalAmount: 180,
    });
    state.payments.set("ord-paid-partial", {
      id: "pay-2",
      razorpayPaymentId: "pay_fixture",
      orderId: "ord-paid-partial",
      amount: 180,
      status: "PAID",
      method: "RAZORPAY_WALLET:120",
    });

    const partialCancelRes = await orderStatusRoute.PATCH(
      makeReq("http://localhost/api/orders/ord-paid-partial/status", "PATCH", {
        status: "CANCELLED",
        reason: "Kitchen closed",
      }),
      { params: { id: "ord-paid-partial" } }
    );
    assert.equal(partialCancelRes.status, 200);
    assert.equal(state.users.get("user-cust-1").passBalance, 870);
    assert.equal(state.walletTransactions.size, 2);
    const refund = state.walletTransactions.get("REFUND:ord-paid-partial");
    assert.equal(refund.amount, 120);
    assert.equal(refund.balanceBefore, 750);
    assert.equal(refund.balanceAfter, 870);
    assert.deepEqual(refundRequests, ["pay_fixture"]);
    assert.equal(state.orders.get("ord-paid-partial").paymentStatus, "PAID");
    assert.equal(state.payments.get("ord-paid-partial").status, "PAID");
  });

  // Verify direct dietitianService export works too
  await test("6c. Direct service check: dietitianService.updateConsultationStatus rejects invalid transition", async () => {
    await assert.rejects(
      () =>
        dietitianService.updateConsultationStatus(
          "cons-1",
          "user-cust-1",
          "CUSTOMER",
          "COMPLETED"
        ),
      /Forbidden/
    );
    assert.ok(typeof kitchenOrdersService.updateKitchenOrderStatusWithInventory === "function");
  });

  console.log(`\nALL ${passed} SECURITY REGRESSION TESTS PASSED.`);
}

run().catch((err) => {
  console.error("Test suite failed:", err);
  process.exit(1);
});
