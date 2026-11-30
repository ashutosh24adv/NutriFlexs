import assert from "node:assert/strict";
import { encode } from "next-auth/jwt";
import { prisma } from "../lib/prisma";

const BASE_URL = "http://localhost:3000";
const NEXTAUTH_SECRET =
  process.env.NEXTAUTH_SECRET ||
  process.env.AUTH_SECRET ||
  "nutriflexs_super_secret_auth_key_2026_jwt";

async function makeSessionCookie(user: { id: string; email: string; name: string; role: string }) {
  const jwt = await encode({
    token: {
      id: user.id,
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    secret: NEXTAUTH_SECRET,
    maxAge: 3600,
  });
  return `next-auth.session-token=${jwt}`;
}

async function runCartTests() {
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const createdUserIds: string[] = [];
  let validCouponCode = "";
  let expiredCouponCode = "";

  try {
    console.log("1. Testing unauthenticated /api/cart rejection...");
    const unauthRes = await fetch(`${BASE_URL}/api/cart`);
    assert.equal(unauthRes.status, 401, "Unauthenticated /api/cart must return 401");

    const products = await prisma.product.findMany({
      where: { isAvailable: true },
      take: 2,
      select: { id: true, name: true, price: true, protein: true, calories: true },
    });
    assert.ok(products.length >= 2, "Expected at least 2 available products in DB");
    const [prod1, prod2] = products;

    const [custA, custB, trainerUser] = await Promise.all([
      prisma.user.create({ data: { email: `cart_a_${suffix}@nutriflexs.local`, name: "Cart User A", role: "CUSTOMER" } }),
      prisma.user.create({ data: { email: `cart_b_${suffix}@nutriflexs.local`, name: "Cart User B", role: "CUSTOMER" } }),
      prisma.user.create({ data: { email: `cart_tr_${suffix}@nutriflexs.local`, name: "Real Trainer", role: "TRAINER" } }),
    ]);
    createdUserIds.push(custA.id, custB.id, trainerUser.id);

    const trainer = await prisma.trainer.create({
      data: { userId: trainerUser.id, referralCode: `REALTR-${suffix}`.toUpperCase() },
    });

    const [cookieA, cookieB, cookieTrainer] = await Promise.all([
      makeSessionCookie(custA),
      makeSessionCookie(custB),
      makeSessionCookie(trainerUser),
    ]);

    console.log("2. Testing empty DB cart for new customer...");
    const emptyRes = await fetch(`${BASE_URL}/api/cart`, { headers: { Cookie: cookieA } });
    const emptyData = await emptyRes.json();
    assert.equal(emptyData.success, true);
    assert.equal(emptyData.cart.items.length, 0);
    assert.equal(emptyData.cart.pricing.finalAmount, 0);

    console.log("3. Adding real DB products & verifying server-side nutrition/price math...");
    const add1Res = await fetch(`${BASE_URL}/api/cart`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ productId: prod1.id, quantity: 2 }),
    });
    const add1Data = await add1Res.json();
    assert.equal(add1Data.success, true);
    assert.equal(add1Data.cart.totalQuantity, 2);
    assert.equal(add1Data.cart.pricing.subtotal, Math.round(prod1.price * 2 * 100) / 100);
    assert.equal(add1Data.cart.nutrition.totalCalories, Math.round(prod1.calories * 2));

    const add2Res = await fetch(`${BASE_URL}/api/cart`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ productId: prod2.id, quantity: 1 }),
    });
    const add2Data = await add2Res.json();
    assert.equal(add2Data.cart.items.length, 2);
    assert.equal(add2Data.cart.totalQuantity, 3);

    console.log("4. Testing quantity manipulation rejection (156 & -5)...");
    const badQty1 = await fetch(`${BASE_URL}/api/cart`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ productId: prod1.id, quantity: 156 }),
    });
    assert.equal(badQty1.status, 400, "Quantity 156 must be rejected with 400");

    const badQty2 = await fetch(`${BASE_URL}/api/cart`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ productId: prod1.id, quantity: -5 }),
    });
    assert.equal(badQty2.status, 400, "Negative quantity must be rejected with 400");

    console.log("5. Testing cross-user cart isolation...");
    const cartBRes = await fetch(`${BASE_URL}/api/cart`, { headers: { Cookie: cookieB } });
    const cartBData = await cartBRes.json();
    assert.equal(cartBData.cart.items.length, 0, "Customer B must not see Customer A's cart");

    console.log("6. Testing real trainer referral & self-referral prevention...");
    const invalidRefRes = await fetch(`${BASE_URL}/api/referrals/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ code: "NUTRI-ARJUN-FAKE", orderAmount: 500 }),
    });
    assert.equal(invalidRefRes.status, 400, "Fake/hardcoded referral code must be rejected");

    const selfRefRes = await fetch(`${BASE_URL}/api/referrals/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookieTrainer },
      body: JSON.stringify({ code: trainer.referralCode, orderAmount: 500 }),
    });
    assert.equal(selfRefRes.status, 400, "Trainer self-referral must be rejected");

    const applyRefRes = await fetch(`${BASE_URL}/api/cart`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ trainerCode: trainer.referralCode }),
    });
    const applyRefData = await applyRefRes.json();
    assert.equal(applyRefData.success, true);
    assert.equal(applyRefData.cart.appliedTrainer.code, trainer.referralCode);
    assert.ok(applyRefData.cart.pricing.discount > 0, "Real trainer referral should apply server discount");

    console.log("7. Testing valid & expired coupon application...");
    validCouponCode = `REALCPN-${suffix}`.toUpperCase();
    expiredCouponCode = `EXPCPN-${suffix}`.toUpperCase();
    await prisma.coupon.createMany({
      data: [
        {
          code: validCouponCode,
          userId: custA.id,
          discountType: "FLAT",
          discountValue: 50,
          minOrderAmount: 50,
          usageLimit: 1,
          usageCount: 0,
          isActive: true,
        },
        {
          code: expiredCouponCode,
          userId: custA.id,
          discountType: "FLAT",
          discountValue: 50,
          minOrderAmount: 50,
          validUntil: new Date(Date.now() - 86400000),
          usageLimit: 1,
          usageCount: 0,
          isActive: true,
        },
      ],
    });

    const expRes = await fetch(`${BASE_URL}/api/cart`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ couponCode: expiredCouponCode }),
    });
    assert.equal(expRes.status, 400, "Expired coupon must be rejected with 400");

    const validCpnRes = await fetch(`${BASE_URL}/api/cart`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: cookieA },
      body: JSON.stringify({ couponCode: validCouponCode }),
    });
    const validCpnData = await validCpnRes.json();
    assert.equal(validCpnData.success, true);
    assert.equal(validCpnData.cart.appliedCoupon.code, validCouponCode);

    console.log("8. Testing remove item & clear cart...");
    const remRes = await fetch(`${BASE_URL}/api/cart?productId=${encodeURIComponent(prod1.id)}`, {
      method: "DELETE",
      headers: { Cookie: cookieA },
    });
    const remData = await remRes.json();
    assert.equal(remData.cart.items.length, 1);

    const clearRes = await fetch(`${BASE_URL}/api/cart`, {
      method: "DELETE",
      headers: { Cookie: cookieA },
    });
    const clearData = await clearRes.json();
    assert.equal(clearData.cart.items.length, 0);

    console.log("✅ ALL REAL DB CART, REFERRAL & COUPON INTEGRATION TESTS PASSED!");
  } finally {
    if (validCouponCode || expiredCouponCode) {
      await prisma.coupon.deleteMany({
        where: { code: { in: [validCouponCode, expiredCouponCode].filter(Boolean) } },
      }).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await prisma.trainer.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.cart.deleteMany({ where: { userId: { in: createdUserIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

runCartTests().catch((err) => {
  console.error("❌ REAL CART TEST FAILED:", err);
  process.exit(1);
});
