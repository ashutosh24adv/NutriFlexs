# NutriFlexs Security Fixes Log

**Date:** 2026-11-30  
**Scope:** Stage 4–5 Security Hardening & Priorities 1–6 Production Readiness Remediation (**107** modified/new code, configuration, type, SQL, and regression test files; no `prisma/schema.prisma` mutations or production database mutations performed).  
**Cross-Reference:** See [SECURITY_AUDIT_REPORT.md](./SECURITY_AUDIT_REPORT.md) for the full security audit report and [PRODUCTION_SECURITY_READINESS.md](./PRODUCTION_SECURITY_READINESS.md) for the Go/No-Go readiness classification, migration checklist, and external configuration guide.

---

## Verification & Regression Test Legend

All post-final-edit checks below were executed after the final code and test edits:
- **T0 (`npm install --ignore-scripts`)**: PASS (exit 0; restored `@fontsource/inter` and `@fontsource/poppins` from existing `package-lock.json`; lockfile verified clean).
- **T1 (`npx prisma generate`)**: PASS (Prisma Client v5.22.0 regenerated locally).
- **T2 (`.\\node_modules\\.bin\\tsc.cmd --noEmit`)**: PASS (exit 0, 0 errors across web app, API routes, and services).
- **T3 (`.\\node_modules\\.bin\\tsc.cmd --noEmit -p mobile/tsconfig.json`)**: PASS (exit 0, 0 errors across mobile workspace).
- **T4 (`npx next lint`)**: PASS (exit 0, 0 errors, 7 pre-existing UI warnings).
- **T5 (`scripts/test-security-auth-fixes.ts`)**: PASS (exit 0, 12/12 tests passed using in-memory Prisma/NextAuth mocks).
- **T6 (`scripts/test-security-payment-fixes.ts`)**: PASS (exit 0, 6/6 suites passed using real HMAC-SHA256 signatures, `setRazorpayClientForTest` offline double, and transactional Prisma mocks).
- **T7 (`scripts/test-security-api-mobile-fixes.ts`)**: PASS (exit 0, 7/7 suites passed covering security helpers, AI coach, nutrition, mobile config, and source invariants).
- **T8 (`npm run build`)**: PASS (exit 0; `prisma generate && next build` compiled cleanly, 57/57 static pages + all dynamic API routes including `/api/webhooks/razorpay` and `/api/consultations/verify`).
- **T9 (`scripts/test-security-adversarial-readiness.ts`)**: PASS (exit 0, 12/12 adversarial scenarios passed 100% offline).

---

## File-by-File Remediation Record (107 Files: Items 1–79 Stage 4/5 + Items 80–107 Readiness Phase)

### 1. Authentication, Authorization, Kitchen Portals & Consultations (13 Files)

#### 1. `lib/auth.ts`
- **Vulnerability Addressed:** Cross-outlet/gym privilege escalation via client-controlled NextAuth `session.update()` (`trigger === "update"`).
- **What Changed:** Replaced blind copying of `session.selectedOutletId` and `session.selectedGymId` in `callbacks.jwt` with a DB lookup of `user.role`, `user.selectedOutletId`, and `user.selectedGymId`. Non-`ADMIN` users are pinned to DB-stored values; `ADMIN` updates to `selectedOutletId` or `selectedGymId` are validated against active `Outlet`/`Gym` records (`isActive: true`) or explicit `null`.
- **Why the Change Is Secure:** Prevents a `KITCHEN` staff member (or any non-admin) from forging a cross-outlet JWT claim via `POST /api/auth/session`, while preserving legitimate `ADMIN` outlet switching.
- **Tests Performed:** T2, T5 (JWT `trigger === "update"` tests for `KITCHEN` rejection and `ADMIN` active-outlet validation).

#### 2. `lib/kitchen-auth.ts`
- **Vulnerability Addressed:** Cross-outlet kitchen access via spoofed JWT `selectedOutletId` / `role` claims and production auto-assignment of unassigned `KITCHEN` accounts.
- **What Changed:** Updated `getKitchenAuthContext()` to authorize strictly against `dbUser.role` and `dbUser.selectedOutletId` from Prisma (ignoring JWT overrides), validate that the target outlet exists with `isActive: true`, and gate auto-assignment of unassigned `KITCHEN` accounts behind `process.env.NODE_ENV !== "production"`.
- **Why the Change Is Secure:** Even if a stale or tampered session token carries an outlet ID or role, database state remains the sole authority; production accounts without explicit outlet assignment fail closed with `403`.
- **Tests Performed:** T2, T5 (kitchen context DB-authority and non-prod auto-assignment checks).

#### 3. `lib/staff-access-codes.ts`
- **Vulnerability Addressed:** Hardcoded HMAC secret fallback (`STAFF_CODE_SECRET`) in production and missing `isActive: true` outlet filter for global kitchen codes.
- **What Changed:** Added `getStaffCodeSecret()`, which reads `STAFF_CODE_SECRET || NEXTAUTH_SECRET || AUTH_SECRET` and throws an explicit error when `NODE_ENV === "production"` if all three are unset; added `isActive: true` to outlet existence lookups in `validateAndConsumeStaffCode`.
- **Why the Change Is Secure:** Eliminates silent cryptographic signing/verification with a public repository-hardcoded HMAC secret in production and blocks binding kitchen registrations to deactivated outlets.
- **Tests Performed:** T2, T5 (`getStaffCodeSecret()` production throw & dev fallback tests).

#### 4. `app/api/auth/register/route.ts`
- **Vulnerability Addressed:** Outlet-scoped kitchen access code bypass during staff registration.
- **What Changed:** Passed `requestedOutletId: outletId.trim()` into `validateAndConsumeStaffCode` and persisted `validation.outletId || foundOutlet.id` (verified active via `tx.outlet.findFirst({ where: { id: assignedOutletId, isActive: true } })`) along with its matching `gymId`.
- **Why the Change Is Secure:** Ensures an access code issued for Outlet A cannot register a `KITCHEN` user into Outlet B, and forces the persisted outlet/gym to match the code's authoritative binding.
- **Tests Performed:** T2, T4, T5 (kitchen registration outlet mismatch rejection test).

#### 5. `app/api/diet-plans/route.ts`
- **Vulnerability Addressed:** Critical IDOR on `GET /api/diet-plans?customerId=...` and unauthorized/unverified `DIETITIAN` writes on `POST /api/diet-plans`.
- **What Changed:** Resolved `dbUser` from Prisma on both `GET` and `POST`. On `GET`, restricted `CUSTOMER`/non-admin callers to their own `dbUser.id`, and restricted `DIETITIAN` callers to customers with whom they share a non-cancelled/non-rejected `Consultation`. On `POST`, checked `dbUser.role` against `DIETITIAN`/`ADMIN`, forwarded `userRole: dbUser.role` to `saveDietPlan`, and mapped `Forbidden`/`Unauthorized` errors to HTTP `403`.
- **Why the Change Is Secure:** Closes arbitrary reading of customer clinical diet plans and ensures role checks use live DB state rather than potentially stale JWT claims.
- **Tests Performed:** T2, T4, T5 (diet-plan `GET` IDOR block and `POST` authorization tests).

#### 6. `services/dietitian.service.ts`
- **Vulnerability Addressed:** Unverified dietitians overwriting any customer's active diet plan; customers arbitrarily setting consultation status to `CONFIRMED` or `COMPLETED`.
- **What Changed:** Updated `saveDietPlan` to verify `profile.isVerified === true` and `profile.verificationStatus === DietitianVerificationStatus.APPROVED` plus an active/completed `Consultation` linking the dietitian to `customerId` (unless `ADMIN`). Added `ALLOWED_CONSULTATION_TRANSITIONS` state machine and actor/role rules to `updateConsultationStatus` (customers can only transition to `CANCELLED`; assigned dietitian/admin cannot revert to `PENDING` or transition out of terminal states).
- **Why the Change Is Secure:** Prevents unverified self-registered dietitians or unrelated dietitians from tampering with customer diet plans, and blocks unauthorized consultation workflow manipulation.
- **Tests Performed:** T2, T5 (unverified dietitian rejection, unrelated customer rejection, consultation transition matrix tests).

#### 7. `app/api/consultations/[id]/route.ts`
- **Vulnerability Addressed:** Unvalidated status payloads, stale session ID/role trust, and misleading `400` status on authorization failures.
- **What Changed:** Added `resolveSessionUser` (DB `id` and `role` lookup), `updateConsultationSchema` (`z.nativeEnum(ConsultationStatus)` and bounded `reason` max 500 chars), and status-code mapping (`403` for `Forbidden`/`Unauthorized`, `404` for not found, `400` for validation/transition errors).
- **Why the Change Is Secure:** Enforces strict input bounds and authoritative DB role/actor verification before delegating to `updateConsultationStatus`.
- **Tests Performed:** T2, T4, T5.

#### 8. `app/api/consultations/[id]/messages/route.ts`
- **Vulnerability Addressed:** Unbounded consultation message bodies, unvalidated `imageUrl` schemes (`javascript:` / `data:` risk), and stale session user lookup.
- **What Changed:** Added `resolveSessionUser` DB lookup and strengthened `messageSchema` (`content` trimmed 1–2000 chars; `imageUrl` max 2048 chars restricted via `isValidImageUrl` to relative paths not starting with `//` or `/\` or `http:`/`https:` URLs).
- **Why the Change Is Secure:** Prevents oversized message storage DoS and blocks dangerous URI schemes in message attachments.
- **Tests Performed:** T2, T4, T5.

#### 9. `app/api/orders/route.ts`
- **Vulnerability Addressed:** Cross-outlet order disclosure via client-tampered `session.user.selectedOutletId` on `GET /api/orders?view=kitchen`.
- **What Changed:** Resolved `dbUser` (`id`, `role`, `selectedOutletId`) from Prisma instead of trusting `session.user.role` / `session.user.selectedOutletId`; forced `KITCHEN` queries to use `dbUser.selectedOutletId`.
- **Why the Change Is Secure:** Eliminates cross-outlet order leakage when a kitchen session is manipulated via `update()`.
- **Tests Performed:** T2, T4, T5.

#### 10. `app/api/orders/[id]/route.ts`
- **Vulnerability Addressed:** Cross-outlet single-order IDOR via session `selectedOutletId` and stale role claims.
- **What Changed:** Resolved `dbUser` (`id`, `role`, `selectedOutletId`) from Prisma and evaluated `isOwner`, `isAdmin`, and `isKitchenAuthorized` exclusively against DB fields.
- **Why the Change Is Secure:** Guarantees order detail access matches authoritative DB ownership and outlet assignment.
- **Tests Performed:** T2, T4, T5.

#### 11. `app/api/orders/[id]/status/route.ts`
- **Vulnerability Addressed:** Cross-outlet order status tampering and leaking internal error status codes.
- **What Changed:** Resolved `dbUser` from Prisma, enforced `dbUser.selectedOutletId === order.outletId` for `KITCHEN` staff, passed `dbUser.id` to `updateKitchenOrderStatusWithInventory`, and mapped `Forbidden`/`Unauthorized`/`not found`/`Cannot ` errors to `403`/`404`/`400`.
- **Why the Change Is Secure:** Ensures kitchen staff can mutate orders only within their DB-assigned outlet and surfaces clean HTTP error codes for invalid state transitions.
- **Tests Performed:** T2, T4, T5.

#### 12. `services/kitchen-orders.service.ts`
- **Vulnerability Addressed:** Completing unpaid online/wallet orders, mutating terminal orders, concurrent status race conditions, and cancelling `PAID` wallet/partial-wallet orders without refunding `passBalance`.
- **What Changed:** Inside `prisma.$transaction`, blocked transitions out of `COMPLETED` or `CANCELLED`, blocked transitioning non-cash orders to `COMPLETED` unless `paymentStatus === PaymentStatus.PAID`, claimed the transition atomically via `tx.order.updateMany({ where: { id, status: prevStatus, paymentStatus } })`, and atomically transitioned `paymentStatus`/`Payment.status` to `REFUNDED` + incremented `user.passBalance` when cancelling `PAID` `WALLET`, `PARTIAL_WALLET:<amt>`, or `RAZORPAY_WALLET:<amt>` orders.
- **Why the Change Is Secure:** Prevents inventory consumption and diary sync for unpaid orders, stops double-refund TOCTOU races via conditional `updateMany`, and ensures customers receive atomic wallet refunds on paid order cancellations.
- **Tests Performed:** T2, T5 (unpaid `COMPLETED` rejection, paid `WALLET` cancellation atomic refund, concurrent cancellation double-refund block).

#### 13. `scripts/test-security-auth-fixes.ts`
- **Vulnerability Addressed:** Regression coverage for Stage 4 auth, outlet, diet-plan, consultation, and kitchen-order fixes.
- **What Changed:** Created a new 12-test offline regression harness using in-memory Prisma/NextAuth mocks covering JWT `update()`, kitchen auth DB checks, `getStaffCodeSecret()`, kitchen registration outlet lock, diet plan IDOR/verification, consultation transitions, and kitchen order status/refund atomicity.
- **Why the Change Is Secure:** Provides repeatable automated verification without touching production data.
- **Tests Performed:** T5 (12/12 PASS).

---

### 2. Payments, Orders, Coupons, Subscriptions & Entitlements (11 Files)

#### 14. `services/payment.service.ts`
- **Vulnerability Addressed:** Cross-order Razorpay signature replay, client-controlled `walletUsed` override, negative `passBalance`, and `verifyAndCompletePayment` TOCTOU double-deduction/double-reward races.
- **What Changed:** Enforced `razorpayOrderId === existingOrder.payment?.razorpayOrderId`, derived `walletUsed` strictly from server-stored `PARTIAL_WALLET:<amt>` / `RAZORPAY_WALLET:<amt>` metadata (removing client `walletUsed` override), moved signature verification and `PAID` claim (`tx.payment.updateMany({ where: { orderId, status: { not: PaymentStatus.PAID } } })` + `tx.order.updateMany`) inside `$transaction` with `AlreadyPaidError` idempotency, and guarded wallet deduction with `tx.user.updateMany({ where: { id, passBalance: { gte: walletUsed } }, data: { passBalance: { decrement: walletUsed } } })`.
- **Why the Change Is Secure:** Prevents replaying a ₹1 payment signature against another order, prevents zeroing out partial wallet deductions, blocks negative balances, and guarantees single-execution semantics under concurrent `/verify` requests.
- **Tests Performed:** T2, T6.

#### 15. `services/order.service.ts`
- **Vulnerability Addressed:** Coupon `usageLimit` TOCTOU race conditions, non-integer/out-of-range item quantities, and non-atomic coupon/order creation.
- **What Changed:** Validated `items` non-empty and integer quantities `1..50`; generated `orderNumber` with `crypto.randomInt` + `crypto.randomBytes`; wrapped coupon usage increment (`tx.coupon.updateMany({ where: { id, isActive: true, OR: [{ usageLimit: null }, { usageCount: { lt: couponUsageLimit } }] } })`), `Order` creation, `RewardRedemption` update, and `Payment` creation inside `prisma.$transaction`.
- **Why the Change Is Secure:** Guarantees single-use and capped coupons cannot be over-redeemed via concurrent order creation requests.
- **Tests Performed:** T2, T6.

#### 16. `services/subscription.service.ts`
- **Vulnerability Addressed:** Inflated `upgradeCredit` `dailyRate` calculation across quarterly/annual plans, ignored `idempotencyKey`, and `verifyAndActivateSubscription` TOCTOU duplicate `Subscription` / referral activation race.
- **What Changed:** Updated `upgradeCredit` `dailyRate` to compute against the current subscription's actual period price and duration (`endDate - startDate` in days); added pre-check and `P2002` unique-constraint recovery on `idempotencyKey` (verifying `userId` ownership); updated `verifyAndActivateSubscription` to claim `subscriptionPayment` atomically inside `$transaction` (`updateMany` where `status: { not: PaymentStatus.PAID }`) before creating the `Subscription` or invoking `activateTrainerReferralOnSubscription`.
- **Why the Change Is Secure:** Prevents over-crediting upgrades across mismatched billing cycles, makes checkout retries idempotent, and prevents duplicate active subscriptions under concurrent verification calls.
- **Tests Performed:** T2, T6.

#### 17. `services/subscription-entitlement.service.ts`
- **Vulnerability Addressed:** Uncapped concurrent `recordAiScanUsage` increments bypassing `aiScanAllowance`.
- **What Changed:** Rewrote `recordAiScanUsage` inside `prisma.$transaction` to load the subscription + plan, verify active status, expiry, and `canAccessAiScan` plan capability, and perform an atomic conditional `tx.subscription.updateMany({ where: { id, userId, status: ACTIVE, endDate: { gte: now }, aiScansUsed: { lt: allowance } }, data: { aiScansUsed: { increment: 1 } } })`, throwing `EntitlementError(..., 403, "QUOTA_EXHAUSTED")` if `count === 0`.
- **Why the Change Is Secure:** Row-level conditional update guarantees `aiScansUsed` can never exceed `aiScanAllowance` even under parallel AI scan requests.
- **Tests Performed:** T2, T6 (concurrent `recordAiScanUsage` quota cap suite).

#### 18. `app/api/payments/verify/route.ts`
- **Vulnerability Addressed:** Client-supplied `walletUsed` / `walletAmountUsed` bypass and cross-order Razorpay order ID mismatch.
- **What Changed:** Removed `body.walletUsed` / `body.walletAmountUsed` extraction and forwarding to `verifyAndCompletePayment`; added explicit check rejecting requests where `razorpayOrderId !== order.payment.razorpayOrderId` with `400`.
- **Why the Change Is Secure:** Forces wallet deduction amounts and Razorpay order bindings to originate exclusively from server-side DB records.
- **Tests Performed:** T2, T4, T6.

#### 19. `app/api/mobile/orders/route.ts`
- **Vulnerability Addressed:** Critical unauthenticated IDOR (`?userId` / `?email`), unauthenticated order placement & `passBalance` leakage (`body.user.email`), client-controlled pricing/totals/discounts, `dbProducts[0]` fallback, fractional quantities, and unvalidated coupon usage.
- **What Changed:** Required `getMobileAuthUser(request)` -> `401` on both `GET` and `POST` (removing all query/body identity fallbacks); enforced integer quantities `1..50` and rejected unknown/unavailable `productId`s (removing `dbProducts[0]` fallback and client price trust); computed subtotal, coupon discount (`isActive`, `validFrom`/`validUntil`, `usageLimit`, `userId`, `minOrderAmount`, `maxDiscount`), partial wallet deduction, and `totalAmount` strictly server-side; enforced conditional `coupon.updateMany` (`usageCount < usageLimit`) inside `$transaction`; sanitized errors via `safeErrorResponse`.
- **Why the Change Is Secure:** Completely eliminates unauthenticated account impersonation, order history leakage, ₹0 item price manipulation, and coupon over-redemption.
- **Tests Performed:** T2, T4, T6.

#### 20. `app/api/mobile/orders/verify/route.ts`
- **Vulnerability Addressed:** Cross-order Razorpay signature replay, client `walletUsed` override, negative `passBalance`, and verification TOCTOU race.
- **What Changed:** Added `resolveServerWalletUsed` from `existingOrder.paymentMethod` / `existingOrder.payment.method`, enforced `razorpayOrderId === storedRzpOrderId` (400 on mismatch), transitioned `payment` and `order` atomically inside `$transaction` (`status: { not: PaymentStatus.PAID }`) with `AlreadyPaidError`, deducted `passBalance` via conditional `updateMany({ gte: walletUsed })`, and ran FuelPoints/referral hooks only on first transition.
- **Why the Change Is Secure:** Matches the hardened web payment verification invariants for mobile orders.
- **Tests Performed:** T2, T4, T6.

#### 21. `app/api/mobile/orders/wallet-checkout/route.ts`
- **Vulnerability Addressed:** Coupon `usageLimit` TOCTOU, ignored `dbCoupon.maxDiscount` on `PERCENTAGE` coupons, silent invalid quantity fallback to `1`, and missing FuelPoints award.
- **What Changed:** Rejected non-integer or out-of-range quantities (`1..50`) with `400`; enforced `dbCoupon.maxDiscount` cap on percentage discounts; replaced `coupon.update` with atomic `tx.coupon.updateMany` guarding `isActive: true` and `usageCount < usageLimit` inside `$transaction`; added `crypto.randomInt`/`randomBytes` order numbers, non-fatal `awardPurchaseFuelPoints(order.id)`, and `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents unlimited multi-redemption of coupons and excessive percentage discounts during mobile wallet checkout.
- **Tests Performed:** T2, T4, T6.

#### 22. `app/api/mobile/coupons/validate/route.ts`
- **Vulnerability Addressed:** Unthrottled coupon brute-forcing and cross-user enumeration of private FuelPoints reward coupons (`dbCoupon.userId`).
- **What Changed:** Added IP-based rate limiting (`20 req / 5 min`, returning `429` + `Retry-After`), enforced `code.length <= 30` and `Number.isFinite(cartTotalRaw)`, enforced `dbCoupon.userId === authUser.id` (`403` when missing/mismatched), fixed `usageLimit !== null` check for `0`, and masked `500` errors.
- **Why the Change Is Secure:** Aligns mobile coupon validation with web `/api/coupons/validate` ownership rules and throttles enumeration attempts.
- **Tests Performed:** T2, T4, T6.

#### 23. `app/api/admin/rewards/route.ts`
- **Vulnerability Addressed:** Pre-existing TypeScript compilation failure (`tsc --noEmit` error at line 85 on `adminUpdateRewardRule` payload typing).
- **What Changed:** Added explicit `AdminSessionResult` discriminated union return type on `requireAdminSession()` and typed the `update_rule` payload parameter cleanly (`Parameters<typeof adminUpdateRewardRule>[0]`).
- **Why the Change Is Secure:** Restores strict type checking across admin rewards mutations without altering admin authorization checks.
- **Tests Performed:** T2 (`tsc --noEmit` 0 errors), T4.

#### 24. `scripts/test-security-payment-fixes.ts`
- **Vulnerability Addressed:** Regression coverage for Stage 4 payment, order, coupon, subscription, and AI scan quota fixes.
- **What Changed:** Created a 6-suite offline regression test script with transactional in-memory Prisma mocks verifying `/api/mobile/orders`, `/api/mobile/orders/verify` + `verifyAndCompletePayment`, `wallet-checkout` + `createOrder`, `/api/mobile/coupons/validate`, `createSubscriptionCheckout` + `verifyAndActivateSubscription`, and concurrent `recordAiScanUsage`.
- **Why the Change Is Secure:** Enables deterministic offline verification of race conditions and pricing invariants.
- **Tests Performed:** T6 (6/6 suites PASS).

---

### 3. API Security, Rate Limiting, Headers, AI Coach, Nutrition, Kitchen Inventory & User Routes (45 Files)

#### 25. `lib/api-security.ts`
- **Vulnerability Addressed:** Verbose internal/Prisma/Gemini/stack error disclosure in API responses.
- **What Changed:** Replaced case-sensitive 9-string check in `safeErrorResponse` with a case-insensitive `INTERNAL_ERROR_PATTERN` (covering Prisma, SQL, Postgres, Neon, Gemini/googleapis, API keys, stack traces, file:line markers, Prisma `P\d{4}` codes), Prisma error name/code detection, multiline check, and unconditional fallback message on `status >= 500` in `NODE_ENV === "production"`.
- **Why the Change Is Secure:** Prevents leaking database schemas, connection strings, or upstream AI error payloads to clients.
- **Tests Performed:** T2, T7.

#### 26. `lib/rate-limit.ts`
- **Vulnerability Addressed:** Trivial IP rate-limit bypass via client-spoofed leftmost `x-forwarded-for` header.
- **What Changed:** Added `sanitizeIpCandidate` (character allowlist + 64-char cap) and updated `getClientIp()` to prioritize `x-vercel-forwarded-for`, `cf-connecting-ip`, `request.ip`, and the **rightmost** proxy-appended entry in `x-forwarded-for`, falling back to `x-real-ip` and `127.0.0.1`.
- **Why the Change Is Secure:** Prevents attackers from resetting per-IP rate limits by prepending arbitrary `X-Forwarded-For` values. (Note: store remains in-memory; see Remaining Risks in `SECURITY_AUDIT_REPORT.md`.)
- **Tests Performed:** T2, T7.

#### 27. `next.config.mjs`
- **Vulnerability Addressed:** Contradictory clickjacking defense (`X-Frame-Options: SAMEORIGIN` vs CSP `frame-ancestors 'none'`).
- **What Changed:** Updated `X-Frame-Options` header value from `SAMEORIGIN` to `DENY` to match CSP `frame-ancestors 'none'`.
- **Why the Change Is Secure:** Enforces consistent anti-clickjacking protection across both modern CSP-aware browsers and legacy browsers.
- **Tests Performed:** T4, T7.

#### 28. `app/api/dev/test-entitlements/route.ts`
- **Vulnerability Addressed:** Unauthenticated DB-mutating `GET` diagnostic endpoint in non-production environments and raw `error.stack` disclosure.
- **What Changed:** Changed `GET` to return `405 Method Not Allowed` (and `403` in production); moved diagnostic execution to `POST` gated by `NODE_ENV !== "production"` and `ADMIN` NextAuth session (`401`/`403`); replaced raw `error.message`/`error.stack` response with `safeErrorResponse`.
- **Why the Change Is Secure:** Eliminates CSRF-able `GET` DB writes in staging/dev and prevents stack-trace disclosure.
- **Tests Performed:** T2, T4, T7.

#### 29. `app/api/ai-coach/chat/route.ts`
- **Vulnerability Addressed:** Unbounded AI Coach `message` length, unthrottled guest AI calls, and raw upstream error leakage.
- **What Changed:** Added `chatMessageSchema` (`message` trimmed 1–2000 chars, `conversationId` 1–100 chars), added guest IP rate limiting (`10 req / 5 min`), and replaced raw error responses on `GET`/`POST` with `safeErrorResponse`.
- **Why the Change Is Secure:** Bounds LLM token/DB storage costs per request, throttles anonymous Gemini usage (while preserving the requested guest mode), and masks upstream Gemini errors.
- **Tests Performed:** T2, T4, T7.

#### 30. `services/ai-coach.service.ts`
- **Vulnerability Addressed:** Indirect prompt injection via unescaped `u.name`, `u.primaryNutritionGoal`, `u.workoutFrequency`, and `t.loggedItemsSummary`, plus raw Gemini error propagation.
- **What Changed:** Added `sanitizePromptField` (strips control/newline/delimiter characters and caps length), wrapped interpolated fields inside `[USER_DATA]...[/USER_DATA]` tags in `buildSystemPrompt`, and replaced thrown upstream `errorText` details with generic `"AI Coach service is temporarily unavailable."` errors.
- **Why the Change Is Secure:** Constrains prompt-injection characters/delimiters and prevents upstream Gemini API responses from propagating to API callers.
- **Tests Performed:** T2, T7.

#### 31. `app/api/nutrition/analyze-image/route.ts`
- **Vulnerability Addressed:** Subscription AI scan entitlement & quota bypass (`assertCanScanMeal` omitted), swallowed `EntitlementError` on `recordAiScanUsage`, unbounded multipart uploads, and production bypass via `x-mock-meal-analysis` / `simulateSample`.
- **What Changed:** Replaced `getUserEntitlements` with `assertCanScanMeal(user.id)` for authenticated users, added stricter guest IP rate limiting (`5 req / 15 min`), gated `simulateSample` and `x-mock-meal-analysis` behind `NODE_ENV !== "production"`, enforced 8MB pre-buffer check on multipart file uploads (`413`), and re-threw `EntitlementError` from `recordAiScanUsage`.
- **Why the Change Is Secure:** Blocks free/expired/quota-exhausted accounts from running unlimited Gemini Vision scans and prevents attackers from forcing mock AI responses in production.
- **Tests Performed:** T2, T4, T7.

#### 32. `app/api/mobile/scan-meal/route.ts`
- **Vulnerability Addressed:** Missing rate limiting, missing subscription entitlement/quota enforcement, missing magic-byte/8MB image validation, client-controlled `mimeType`, and silent `200` fallback masking entitlement/server errors.
- **What Changed:** Added per-user+IP rate limiting (`20 req / 15 min`), `assertCanScanMeal(user.id)` and `recordAiScanUsage(...)`, `scanMealSchema` (`imageBase64` max 12MB, `portionMultiplier` `0 < x <= 10`), `validateImageBuffer` (magic bytes + 8MB cap), server-derived `mimeType` from magic bytes, and `EntitlementError` + `safeErrorResponse` handling.
- **Why the Change Is Secure:** Enforces parity between mobile and web AI meal scanning entitlements, stops spoofed MIME/non-image payloads to Gemini, and propagates `403`/`429` errors accurately.
- **Tests Performed:** T2, T4, T7.

#### 33. `app/api/nutrition/suggest/route.ts`
- **Vulnerability Addressed:** Unauthenticated, unthrottled, unvalidated `POST` creating active `FoodItem` records in the database.
- **What Changed:** Verified 0 anonymous callers across the codebase; required authenticated session (`401` if missing), added per-user+IP rate limit (`10 req / 15 min`), added `suggestFoodSchema` Zod validation (finite bounded macros/strings), assigned `createdById: userId`, and used `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents anonymous DB flooding and `NaN`/unbounded macro injection into `FoodItem`.
- **Tests Performed:** T2, T4, T7.

#### 34. `app/api/nutrition/diary/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on `GET` failures.
- **What Changed:** Replaced raw error JSON response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal Prisma/runtime errors.
- **Tests Performed:** T2, T4.

#### 35. `app/api/nutrition/favorites/route.ts`
- **Vulnerability Addressed:** Unvalidated `req.json()` forwarded to `toggleFavoriteFood`, unbounded `DELETE ?id=`, and raw `error.message` leakage.
- **What Changed:** Added `favoriteFoodSchema` Zod validation (`foodName` 1–120 chars, finite bounded macros/serving fields), validated `DELETE ?id` length (`<= 100`), and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Rejects malformed/unbounded favorite payloads before DB writes.
- **Tests Performed:** T2, T4.

#### 36. `app/api/nutrition/foods/custom/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on custom food creation errors.
- **What Changed:** Replaced raw error response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal DB error strings.
- **Tests Performed:** T2, T4.

#### 37. `app/api/nutrition/goals/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on `GET` and `PUT` failures.
- **What Changed:** Replaced raw error responses with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal DB error strings.
- **Tests Performed:** T2, T4.

#### 38. `app/api/nutrition/logs/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on food log creation errors.
- **What Changed:** Replaced raw error response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal DB error strings.
- **Tests Performed:** T2, T4.

#### 39. `app/api/nutrition/onboarding/route.ts`
- **Vulnerability Addressed:** Unvalidated `POST` payload forwarded directly to `completeOnboarding`.
- **What Changed:** Added JSON parse error guard (`400`) and `validateOnboardingData(body)` check returning `400` on validation errors before calling `completeOnboarding`.
- **Why the Change Is Secure:** Blocks invalid `birthDate`, `NaN`, or out-of-range numeric/target values from reaching Prisma transactions.
- **Tests Performed:** T2, T4, T7.

#### 40. `app/api/nutrition/onboarding/progress/route.ts`
- **Vulnerability Addressed:** Unvalidated `step` and `data` payload passed to `saveOnboardingProgress` without `validateOnboardingData`.
- **What Changed:** Added `onboardingProgressSchema` (`step` int `1..40`, `data` record) and explicit `validateOnboardingData` check returning `400` on invalid input.
- **Why the Change Is Secure:** Enforces the same onboarding bounds during incremental progress saves as on completion.
- **Tests Performed:** T2, T4, T7.

#### 41. `services/nutrition-onboarding.service.ts`
- **Vulnerability Addressed:** `NaN`/out-of-range onboarding fields, invalid `birthDate` (`Invalid Date`), and unbounded `nutritionOnboardingData` JSON growth in `saveOnboardingProgress` / `completeOnboarding`.
- **What Changed:** Hardened `validateOnboardingData` to check `Number.isFinite` and ranges for `weightKg`, `heightCm`, `targetWeightKg`, `customCalorieTarget`, `existingCalorieTarget`, and macro targets, plus `birthDate` validity (`1900..currentYear`); enforced `validateOnboardingData` and 32KB JSON size cap inside `saveOnboardingProgress`; guarded `birthDate` parsing in `completeOnboarding`.
- **Why the Change Is Secure:** Prevents database crashes from invalid `Date` objects and mitigates JSON column bloat.
- **Tests Performed:** T2, T7.

#### 42. `app/api/nutrition/saved-meals/route.ts`
- **Vulnerability Addressed:** Unvalidated item arrays/macros in `POST` and raw `error.message` leakage.
- **What Changed:** Added `savedMealSchema` (`name` 1–120 chars, `description` max 300, `items` 1–50 bounded items) and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents oversized item arrays and `NaN`/negative macros in saved meals.
- **Tests Performed:** T2, T4.

#### 43. `app/api/nutrition/saved-meals/[id]/route.ts`
- **Vulnerability Addressed:** Unvalidated `PUT` body causing runtime crashes (`data.name.trim()`, `data.items.map()`) and raw `error.message` leakage.
- **What Changed:** Added `updateSavedMealSchema` Zod validation on `PUT` and applied `safeErrorResponse` on `PUT` and `DELETE`.
- **Why the Change Is Secure:** Eliminates unhandled type errors on malformed `PUT` payloads and masks internal errors.
- **Tests Performed:** T2, T4.

#### 44. `app/api/nutrition/sugar/goal/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on sugar goal updates.
- **What Changed:** Replaced raw error response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal DB error strings.
- **Tests Performed:** T2, T4.

#### 45. `app/api/nutrition/water/goal/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on water goal updates.
- **What Changed:** Replaced raw error response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal DB error strings.
- **Tests Performed:** T2, T4.

#### 46. `app/api/nutrition/water/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on water log `GET`/`POST`/`DELETE`.
- **What Changed:** Replaced raw error responses with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal DB error strings.
- **Tests Performed:** T2, T4.

#### 47. `app/api/mobile/nutrition/bootstrap/route.ts`
- **Vulnerability Addressed:** Raw `err.message` disclosure on `GET`.
- **What Changed:** Replaced raw error response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal runtime errors.
- **Tests Performed:** T2, T4.

#### 48. `app/api/mobile/nutrition/search/route.ts`
- **Vulnerability Addressed:** Raw `err.message` disclosure on `GET`.
- **What Changed:** Replaced raw error response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal runtime errors.
- **Tests Performed:** T2, T4.

#### 49. `app/api/mobile/nutrition/summary/route.ts`
- **Vulnerability Addressed:** Raw `error.message` disclosure on `GET`.
- **What Changed:** Replaced raw error response with `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents leaking internal runtime errors.
- **Tests Performed:** T2, T4.

#### 50. `app/api/mobile/nutrition/food-log/route.ts`
- **Vulnerability Addressed:** Trusting client-supplied macros even when valid `foodVariantId`/`foodItemId`/`productId` is specified, unvalidated `dateKey`/`loggedAt`, and raw `error.message` disclosure.
- **What Changed:** Added `mobileFoodLogSchema` Zod validation, validated `dateKey` with `isValidDateKey` and `loggedAt` date validity (`400` on invalid), recomputed calories/macros server-side from DB via `calculateVariantNutrition` / `calculateItemNutrition` / `Product` when a matching DB record exists (only storing validated foreign keys), and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents macro/calorie spoofing on verified catalog items and avoids invalid `Date` / foreign-key crashes.
- **Tests Performed:** T2, T4.

#### 51. `app/api/mobile/nutrition/goals/route.ts`
- **Vulnerability Addressed:** Unbounded/NaN numeric profile fields, unbounded `barriers`/`accomplishments` arrays, unvalidated `birthDate`/`targetDate`, and raw `error.message` disclosure.
- **What Changed:** Added `parseBoundedNumber`, `sanitizeStringArray` (max 30 items, 100 chars each), bounded string lengths (`64` chars), valid `Date` checks for `birthDate`/`targetDate`, and `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents `NaN`, oversized arrays, and `Invalid Date` writes on mobile nutrition goal updates.
- **Tests Performed:** T2, T4.

#### 52. `app/api/mobile/nutrition/water/route.ts`
- **Vulnerability Addressed:** Unbounded water intake values (`Infinity`/negative/huge numbers), unvalidated `dateKey`, and raw `error.message` disclosure.
- **What Changed:** Added `mobileWaterSchema` (`0..15000` ml finite bounds), `isValidDateKey` validation (`400` on invalid), capped final daily water totals at `15000` ml, and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Rejects invalid dates and extreme numeric values while masking internal errors.
- **Tests Performed:** T2, T4.

#### 53. `app/api/mobile/health-sync/route.ts`
- **Vulnerability Addressed:** Unbounded physiological telemetry numbers, unbounded `rawPayload` JSON storage (`JSON.stringify(rawBody)`), and raw `error.message` disclosure.
- **What Changed:** Added `.finite()` and physiological `.max()` caps to all fields in `healthSyncSchema`, enforced JSON object type + 8KB payload size limit (`413`) before persistence, and applied `safeErrorResponse` on `GET`/`POST`.
- **Why the Change Is Secure:** Prevents storage bloat and unrealistic telemetry tampering.
- **Tests Performed:** T2, T4.

#### 54. `app/api/admin/foods/route.ts`
- **Vulnerability Addressed:** Missing Zod validation on `POST`/`PATCH`, unbounded `parseFloat` macros, raw `servingUnits` JSON, `NaN` pagination params, and raw `error.message` leakage.
- **What Changed:** Added `adminFoodCreateSchema`, `adminFoodPatchSchema`, and `servingUnitSchema` (`finite` bounded macros and serving units max 20 items); bounded `q`/`category` and pagination `page`/`limit`; applied `safeErrorResponse` across `GET`/`POST`/`PATCH`/`DELETE`.
- **Why the Change Is Secure:** Enforces strict schema validation on all admin food catalog mutations and prevents malformed query pagination errors.
- **Tests Performed:** T2, T4.

#### 55. `app/api/recommendations/route.ts`
- **Vulnerability Addressed:** Unbounded `heightCm`/`weightKg` values and raw `error.message` disclosure.
- **What Changed:** Added `recommendationSchema` (`heightCm` `60..260`, `weightKg` `20..350`, finite) with JSON parse error handling and `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents `NaN`/extreme inputs to BMR/TDEE calculations and masks unexpected server errors.
- **Tests Performed:** T2, T4.

#### 56. `app/api/kitchen/inventory/route.ts`
- **Vulnerability Addressed:** Missing Zod validation on inventory item creation/upsert, `NaN` pagination, and raw `error.message` disclosure.
- **What Changed:** Added `upsertInventorySchema` (including `expiryDate` validity check), bounded `GET` search/pagination params, and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents negative/infinite/invalid inventory quantities and invalid dates from reaching `kitchen-inventory.service.ts`.
- **Tests Performed:** T2, T4.

#### 57. `app/api/kitchen/inventory/adjust/route.ts`
- **Vulnerability Addressed:** Unvalidated `adjustmentType` and unbounded `quantity`/`reason` in stock adjustments, plus raw `error.message` leakage.
- **What Changed:** Added `adjustStockSchema` (`adjustmentType` enum `ADD`/`DEDUCT`/`SET`, finite `quantity` `0..1000000`, `reason` 1–300 chars) and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents arbitrary adjustment types and extreme/NaN stock mutations.
- **Tests Performed:** T2, T4.

#### 58. `app/api/kitchen/inventory/movements/route.ts`
- **Vulnerability Addressed:** Unvalidated `movementType` / `startDate` / `endDate`, `NaN` pagination, and raw `error.message` leakage.
- **What Changed:** Validated `movementType` against `KitchenMovementType` enum values, validated `startDate`/`endDate` (`400` on invalid), clamped `page`/`limit`, and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents Prisma enum filter crashes and invalid Date exceptions on query parameters.
- **Tests Performed:** T2, T4.

#### 59. `app/api/kitchen/inventory/restock/route.ts`
- **Vulnerability Addressed:** Unvalidated `restock` fields / `expiryDate` and raw `error.message` disclosure.
- **What Changed:** Added `restockSchema` (`quantityReceived` `> 0..1000000`, `costPerUnit` `0..1000000`, valid `expiryDate`) and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents negative costs, infinite quantities, and invalid expiration dates.
- **Tests Performed:** T2, T4.

#### 60. `app/api/kitchen/inventory/wastage/route.ts`
- **Vulnerability Addressed:** Unvalidated `wastage` POST body, unvalidated `startDate`/`endDate` GET params, `NaN` pagination, and raw `error.message` disclosure.
- **What Changed:** Added `wastageSchema` (`quantityWasted` `> 0..1000000`, `reason` 1–300 chars), `GET` date/pagination bounds, and `safeErrorResponse`.
- **Why the Change Is Secure:** Enforces strict bounds on wastage audit records and prevents malformed query crashes.
- **Tests Performed:** T2, T4.

#### 61. `services/kitchen-inventory.service.ts`
- **Vulnerability Addressed:** `Invalid Date` objects passed into Prisma when `expiryDate`, `startDate`, or `endDate` strings are malformed.
- **What Changed:** Added `isNaN(parsed.getTime())` validation in `upsertKitchenInventoryItem`, `receiveKitchenStock`, `getKitchenMovements`, and `getKitchenWastages` (throwing clean validation errors).
- **Why the Change Is Secure:** Defense-in-depth against `Invalid Date` Prisma runtime errors from any caller.
- **Tests Performed:** T2.

#### 62. `app/api/user/gym/route.ts`
- **Vulnerability Addressed:** Missing `try/catch` in `GET` (unhandled DB exception) and raw `error.message` disclosure in `POST`.
- **What Changed:** Wrapped `GET` in `try/catch`, bounded `gymId`/`outletId` max lengths (`100`) in `updateGymSchema`, and applied `safeErrorResponse` on `GET`/`POST`.
- **Why the Change Is Secure:** Prevents unhandled `500` HTML/stack errors and masks internal DB errors.
- **Tests Performed:** T2, T4.

#### 63. `app/api/user/nutrition-goal/route.ts`
- **Vulnerability Addressed:** Unvalidated `?timeZone=` causing `Intl.DateTimeFormat` `RangeError`, unvalidated `?date=`, and raw `error.message` leakage.
- **What Changed:** Added `isValidTimeZone` and `isValidDateKey` validation returning `400` on invalid query params, plus `safeErrorResponse` across handlers.
- **Why the Change Is Secure:** Eliminates query-parameter-triggered `RangeError` crashes and error leaks.
- **Tests Performed:** T2, T4, T7.

#### 64. `app/api/user/preference/route.ts`
- **Vulnerability Addressed:** Missing `try/catch` in `GET`, unbounded `primaryNutritionGoal` string in `POST`, and raw `error.message` leakage.
- **What Changed:** Wrapped `GET` in `try/catch`, added `preferenceUpdateSchema` (`isVegetarian` boolean, `primaryNutritionGoal` max 64 chars), and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents unhandled exceptions and oversized preference strings.
- **Tests Performed:** T2, T4.

#### 65. `app/api/user/stats/route.ts`
- **Vulnerability Addressed:** Missing `try/catch` (causing unhandled `RangeError` on invalid `?timeZone=`) and unvalidated query params.
- **What Changed:** Wrapped `GET` in `try/catch`, validated `?timeZone=` with `isValidTimeZone` (`400` on invalid), and applied `safeErrorResponse`.
- **Why the Change Is Secure:** Prevents user-supplied query strings from crashing the endpoint with unhandled `RangeError`s.
- **Tests Performed:** T2, T4, T7.

#### 66. `services/nutrition-goal.service.ts`
- **Vulnerability Addressed:** `Intl.DateTimeFormat` `RangeError` on invalid `timeZone` or `specificDateStr` inside `getLocalDayBounds`.
- **What Changed:** Added `isValidTimeZone()` and `isValidDateKey()`, and hardened `getLocalDayBounds()` to fall back safely to `"Asia/Kolkata"` / current date rather than throwing.
- **Why the Change Is Secure:** Ensures service-level callers cannot crash on malformed timezone/date strings.
- **Tests Performed:** T2, T7.

#### 67. `services/dietary-filter.service.ts`
- **Vulnerability Addressed:** Unchecked cast of arbitrary `?dietGoal=` string (`normalizedGoal as any`) into Prisma `DietGoal` enum filter.
- **What Changed:** Added `parseDietGoal()` allowlist (`WEIGHT_LOSS`, `WEIGHT_GAIN`, `WEIGHT_MAINTENANCE`) and bounded `search` length (`120` chars) in `buildProductDietaryWhere`.
- **Why the Change Is Secure:** Prevents invalid enum filter strings from triggering Prisma query errors.
- **Tests Performed:** T2, T7.

#### 68. `scripts/test-security-api-mobile-fixes.ts`
- **Vulnerability Addressed:** Regression coverage for Stage 4 API security, AI Coach, validation, and mobile security fixes.
- **What Changed:** Created a 7-suite regression test script covering `getClientIp()`, `safeErrorResponse()`, `next.config.mjs` headers, AI Coach sanitization & upstream masking, timezone/dateKey/DietGoal/onboarding validators, image magic bytes & AI/suggest/dev route invariants, and mobile `__DEV__` gating & token storage.
- **Why the Change Is Secure:** Automates verification of API & mobile security controls offline.
- **Tests Performed:** T7 (7/7 suites PASS).

---

### 4. Mobile App Token Storage, Cleartext HTTP Gating & TypeScript Support (11 Files)

#### 69. `mobile/src/store/useAuthStore.ts`
- **Vulnerability Addressed:** Duplication of raw Bearer JWTs into unencrypted `AsyncStorage` (`nutriflex_token`, `user_token`, `ASYNC_STORAGE_SESSION_KEY.token`) and native `localStorage` fallback.
- **What Changed:** Removed all `AsyncStorage` JWT reads/writes in `readTokenFromSecureStore`, `writeTokenToSecureStore`, `persistSession`, and `authActions`; gated `localStorage` fallback strictly behind `isWebPlatform` (`Platform?.OS === 'web'`); kept `clearSecureStoreToken` cleaning legacy `AsyncStorage` token keys on logout.
- **Why the Change Is Secure:** Confines native JWT persistence to hardware-backed `expo-secure-store` (Keychain / Android Keystore) and in-memory state, preventing plaintext extraction from `AsyncStorage` / Android backups.
- **Tests Performed:** T3, T7.

#### 70. `mobile/app/auth/_authHelpers.ts`
- **Vulnerability Addressed:** Duplication of Bearer JWTs into unencrypted `AsyncStorage` and plaintext HTTP fallback in production builds.
- **What Changed:** Removed `AsyncStorage` token storage/reads in `saveSecureToken` and `getSecureToken`, gated `localStorage` strictly behind `isWebPlatform`, and gated `LOCAL_USB_URL` / `LOCAL_LAN_URL` fallbacks behind `isDevEnv` (`__DEV__`).
- **Why the Change Is Secure:** Eliminates plaintext token persistence on native devices and ensures production auth requests never downgrade to cleartext HTTP.
- **Tests Performed:** T3, T7.

#### 71. `mobile/src/services/apiClient.ts`
- **Vulnerability Addressed:** Reading/writing Bearer JWTs via `AsyncStorage` backup and non-web `localStorage`.
- **What Changed:** Removed `AsyncStorage` token reads in `getAuthToken` and gated `localStorage` reads/writes/deletes strictly behind `isWebPlatform`.
- **Why the Change Is Secure:** Centralizes mobile HTTP client token retrieval on `expo-secure-store` and in-memory cache on native builds.
- **Tests Performed:** T3, T7.

#### 72. `mobile/src/config/api.ts`
- **Vulnerability Addressed:** Hardcoded cleartext `http://10.91.111.142:3000` (`LOCAL_LAN_URL`) and `http://localhost:3000` (`LOCAL_USB_URL`) active in release builds, plus `normalizeApiUrl` permitting `http://` in production.
- **What Changed:** Added `IS_DEV_ENV` (`typeof __DEV__ !== 'undefined' && __DEV__`), set `LOCAL_LAN_URL` and `LOCAL_USB_URL` to `""` when `!IS_DEV_ENV`, updated `normalizeApiUrl` to reject `http://` -> `PROD_API_URL` when `!IS_DEV_ENV`, and added `getCandidateApiUrls()` helper.
- **Why the Change Is Secure:** Guarantees release builds only ever transmit Bearer JWTs and user data over HTTPS.
- **Tests Performed:** T3, T7 (production vs `__DEV__` module evaluation assertions).

#### 73. `mobile/src/services/walletService.ts`
- **Vulnerability Addressed:** Unconditional fallback to cleartext `LOCAL_USB_URL` / `LOCAL_LAN_URL` when calling authenticated wallet APIs.
- **What Changed:** Updated `CANDIDATE_URLS` to include `LOCAL_USB_URL` and `LOCAL_LAN_URL` only when `__DEV__` is true.
- **Why the Change Is Secure:** Prevents wallet top-up/balance requests with Bearer tokens from falling back to plaintext HTTP in release builds.
- **Tests Performed:** T3, T7.

#### 74. `mobile/src/services/healthSync.ts`
- **Vulnerability Addressed:** Unconditional fallback to `http://localhost:3000` and `http://10.91.111.142:3000` during authenticated health telemetry sync.
- **What Changed:** Gated `'http://localhost:3000'` and `'http://10.91.111.142:3000'` in `urlsToTry` behind `typeof __DEV__ !== 'undefined' && __DEV__`.
- **Why the Change Is Secure:** Prevents health telemetry and Bearer tokens from leaking over LAN cleartext HTTP in production builds.
- **Tests Performed:** T3, T7.

#### 75. `mobile/src/services/localFoodDb.ts`
- **Vulnerability Addressed:** Unconditional fallback to cleartext HTTP URLs when syncing food logs with Bearer tokens.
- **What Changed:** Gated `LOCAL_USB_URL`, `LOCAL_LAN_URL`, and `http://localhost:3000` in `logFoodItem` behind `typeof __DEV__ !== 'undefined' && __DEV__`.
- **Why the Change Is Secure:** Ensures production food-log sync uses HTTPS exclusively.
- **Tests Performed:** T3, T7.

#### 76. `mobile/src/components/MealLoggerModal.tsx`
- **Vulnerability Addressed:** Unconditional fallback to cleartext HTTP URLs for food-log and water sync requests carrying Bearer tokens.
- **What Changed:** Gated `LOCAL_USB_URL`, `LOCAL_LAN_URL`, and `http://localhost:3000` behind `typeof __DEV__ !== 'undefined' && __DEV__` in both fetch loops.
- **Why the Change Is Secure:** Blocks plaintext HTTP token transmission in production mobile builds.
- **Tests Performed:** T3, T7.

#### 77. `mobile/src/components/MealScannerModal.tsx`
- **Vulnerability Addressed:** Unconditional fallback to cleartext HTTP URLs when uploading meal images and logging scanned meals with Bearer tokens.
- **What Changed:** Gated `LOCAL_USB_URL`, `LOCAL_LAN_URL`, and `http://localhost:3000` behind `typeof __DEV__ !== 'undefined' && __DEV__` in both `urlsToTry` and `endpointsToTry`.
- **Why the Change Is Secure:** Blocks plaintext HTTP transmission of meal photos and Bearer JWTs in production mobile builds.
- **Tests Performed:** T3, T7.

#### 78. `mobile/src/components/health/WaterTracker.tsx`
- **Vulnerability Addressed:** Unconditional fallback to cleartext HTTP URLs on authenticated mobile water logging.
- **What Changed:** Gated `LOCAL_USB_URL`, `LOCAL_LAN_URL`, and `http://localhost:3000` behind `typeof __DEV__ !== 'undefined' && __DEV__`.
- **Why the Change Is Secure:** Blocks plaintext HTTP Bearer token transmission in production builds.
- **Tests Performed:** T3, T7.

#### 79. `mobile/types/react-native.d.ts` *(unstaged working-tree modification)*
- **Vulnerability Addressed:** Stage 5 regression: `tsc --noEmit -p mobile/tsconfig.json` failed with 20 `TS2304: Cannot find name '__DEV__'` errors across the 8 `__DEV__`-gated mobile files because `mobile/tsconfig.json` maps `react-native` to this local declaration file.
- **What Changed:** Added `declare global { const __DEV__: boolean; }` to `mobile/types/react-native.d.ts`.
- **Why the Change Is Secure:** Enables strict TypeScript verification across all production `__DEV__` HTTPS enforcement gates without loosening `tsconfig.json` or replacing `__DEV__` with untyped globals.
- **Tests Performed:** T3 (`tsc --noEmit -p mobile/tsconfig.json` PASS, 0 errors), T7 (7/7 suites PASS).

---

### 5. Priorities 1–6 Readiness Phase: Razorpay REST, Webhooks, Consultations, Wallet & Client Checkouts (16 New/Modified Files)

#### 80. `lib/razorpay.ts`
- **Vulnerability Addressed:** Synthetic local `order_*` stub instead of live Razorpay order creation, demo credential fallbacks (`rzp_test_nutriflexs_demo` / `demo_secret`), non-prod `demo_sig_valid` signature bypass, and missing webhook HMAC verification.
- **What Changed:** Replaced the local stub with `LiveRazorpayClient` calling `https://api.razorpay.com/v1` (`POST /orders`, `GET /orders/:id`, `GET /payments/:id`, `POST /payments/:id/refund`), validated positive integer paise and `INR` currency, failed closed whenever credentials are missing or demo/placeholder values, removed `demo_sig_valid` completely, added non-prod `setRazorpayClientForTest` dependency injection for offline tests, and added `verifyRazorpayWebhookSignature(rawBody, signature)` using `RAZORPAY_WEBHOOK_SECRET` + `crypto.timingSafeEqual`.
- **Why the Change Is Secure:** Ensures all Razorpay orders, fetches, refunds, and webhook signatures fail closed without valid server secrets and eliminates client/non-prod signature bypasses.
- **Tests Performed:** T2, T6, T8, T9.

#### 81. `app/api/webhooks/razorpay/route.ts` *(new file)*
- **Vulnerability Addressed:** Missing asynchronous server-side payment reconciliation for dropped client sessions, late failures, and refunds.
- **What Changed:** Added `POST /api/webhooks/razorpay` reading the raw request body (`await request.text()`), verifying `x-razorpay-signature` via `verifyRazorpayWebhookSignature`, deduplicating events via `WebhookEvent` (with safe fallback on unmigrated schemas), and handling `payment.captured`, `payment.failed` (never downgrading `PAID`/`REFUNDED`), and `refund.processed` across `ORDER`, `SUBSCRIPTION`, `WALLET_TOPUP`, and `CONSULTATION` via `notes.purpose` and atomic DB transitions.
- **Why the Change Is Secure:** Reconciles gateway state out-of-band using cryptographic HMAC verification, amount checks, and idempotent state claims.
- **Tests Performed:** T2, T8, T9 (duplicate `payment.captured` replay & late `payment.failed` out-of-order tests).

#### 82. `app/api/consultations/route.ts`
- **Vulnerability Addressed:** Unconditional `CONFIRMED` + `PAID` consultation booking without payment verification (`C-5`).
- **What Changed:** Added `paymentMethod` (`"RAZORPAY" | "WALLET"`, default `"RAZORPAY"`) to `bookConsultationSchema`, included `passBalance` on `resolveSessionUser`, and returned `{ consultation, paymentMethod, razorpay }` from `bookConsultation` so paid Razorpay bookings remain `PENDING` until verified.
- **Why the Change Is Secure:** Closes the free paid consultation bypass across both Razorpay and wallet payment paths.
- **Tests Performed:** T2, T8, T9.

#### 83. `app/api/consultations/verify/route.ts` *(new file)*
- **Vulnerability Addressed:** Missing consultation payment verification and failure/cancellation reconciliation endpoint.
- **What Changed:** Implemented `POST /api/consultations/verify` requiring NextAuth session + Prisma user lookup, Zod `verifySchema` (`VERIFY | FAILED | CANCELLED`), `verifyConsultationPayment` (HMAC signature check + authoritative Razorpay order verification + atomic `PENDING -> CONFIRMED` / `PAID` claim), and `markConsultationPaymentFailedOrCancelled`.
- **Why the Change Is Secure:** Only the booking customer can verify or cancel their pending consultation, and confirmation occurs only after server-verified Razorpay order/payment checks.
- **Tests Performed:** T2, T8, T9.

#### 84. `app/api/mobile/wallet/create-order/route.ts`
- **Vulnerability Addressed:** Mobile wallet top-up orders previously backed by synthetic `lib/razorpay.ts` stub and demo key fallback.
- **What Changed:** Switched to `getRazorpayClient()` failing closed (`503`) if Razorpay is unconfigured, attached `notes: { userId: authUser.id, purpose: "WALLET_TOPUP" }`, validated finite `₹100–₹10,000` bounds, and removed hardcoded demo key fallbacks.
- **Why the Change Is Secure:** Binds every mobile wallet top-up order to the authenticated user ID and authoritative Razorpay order metadata.
- **Tests Performed:** T2, T8, T9.

#### 85. `app/api/mobile/wallet/verify/route.ts`
- **Vulnerability Addressed:** Non-prod `demo_sig_valid` and client `body.amount` fallback, plus replay race gaps on wallet top-up credits (`H-4`).
- **What Changed:** Removed `demo_sig_valid` and client `body.amount` fallback; enforced HMAC verification plus `client.orders.fetch` and `client.payments.fetch` checking `notes.userId === authUser.id`, `notes.purpose === "WALLET_TOPUP"`, `INR` currency, `rzpOrder.status === "paid"`, `orderPaidPaise >= expectedPaise`, and `rzpPayment.captured`/`status === "captured"` match; added atomic `WalletTransaction` / deterministic `WALLET_TOPUP:${razorpayPaymentId}` replay protection inside `prisma.$transaction` with `P2002` handling.
- **Why the Change Is Secure:** Credits the wallet strictly from Razorpay-verified captured amounts and prevents replay or cross-user order substitution (full DB uniqueness awaits `prisma/proposed_security_readiness.sql`).
- **Tests Performed:** T2, T8, T9 (concurrent `Promise.all` wallet credits & rollback test).

#### 86. `app/(marketing)/pass/page.tsx`
- **Vulnerability Addressed:** Hardcoded `pay_demo_*` and `"demo_sig_valid"` submission on web Pass subscriptions without opening Razorpay Checkout.
- **What Changed:** Loaded `https://checkout.razorpay.com/v1/checkout.js`, opened `window.Razorpay` with server `orderData.keyId` and `orderData.razorpayOrderId`, and submitted real `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature` to `/api/subscriptions/verify`.
- **Why the Change Is Secure:** Eliminates hardcoded client demo verification and enables real Razorpay subscription checkout on web.
- **Tests Performed:** T2, T4, T8.

#### 87. `app/(customer)/checkout/page.tsx`
- **Vulnerability Addressed:** Customer web checkout redirected to `/orders/[id]` without opening Razorpay Checkout or verifying payment, and sent `trainerCode` instead of `trainerReferralCode`.
- **What Changed:** Fixed payload field to `trainerReferralCode` (using `undefined` for empty optional fields), added `loadRazorpayCheckoutScript()` + `openRazorpayForOrder()`, and verified payment via `POST /api/payments/verify` before clearing cart and redirecting.
- **Why the Change Is Secure:** Ensures web orders complete real Razorpay payment verification rather than lingering unpaid after cart clear.
- **Tests Performed:** T2, T4, T8.

#### 88. `app/(customer)/orders/[id]/page.tsx`
- **Vulnerability Addressed:** Read-only order tracking page offered no payment completion/retry flow for `PENDING` Razorpay orders.
- **What Changed:** Added `loadRazorpayCheckoutScript()` and `handleCompletePayment` calling `/api/payments/verify` for pending Razorpay orders.
- **Why the Change Is Secure:** Allows interrupted checkouts to be completed cleanly through server-verified `/api/payments/verify`.
- **Tests Performed:** T2, T4, T8.

#### 89. `app/(marketing)/dietitians/[id]/page.tsx`
- **Vulnerability Addressed:** Dietitian booking page confirmed paid consultations directly on `POST /api/consultations` without Razorpay or wallet payment.
- **What Changed:** Added `RAZORPAY` vs `WALLET` payment method selection, loaded `checkout.razorpay.com/v1/checkout.js` when `data.razorpay` is returned, and invoked `POST /api/consultations/verify` on success, dismissal (`CANCELLED`), or `payment.failed` (`FAILED`).
- **Why the Change Is Secure:** Aligns the booking UI with server-enforced consultation payment verification.
- **Tests Performed:** T2, T4, T8.

#### 90. `app/(customer)/consultations/page.tsx`
- **Vulnerability Addressed:** Hardcoded `"Fee Paid"` badge regardless of actual `paymentStatus` / `status`.
- **What Changed:** Added status-aware `getPaymentBadgeClass` and `getConsultationBadgeClass` badges accurately distinguishing `PENDING`, `PAID`, `FAILED`, `REFUNDED`, `CONFIRMED`, `COMPLETED`, `CANCELLED`, and `REJECTED`.
- **Why the Change Is Secure:** Prevents misleading UI payment confirmation for pending, failed, or cancelled consultations.
- **Tests Performed:** T2, T4, T8.

#### 91. `mobile/app/(order)/checkout.tsx`
- **Vulnerability Addressed:** `'sig_verified'` fallback, `demo_sig_valid` simulation modal, and silent fallback to `/api/payments/verify` without checking `res.ok`.
- **What Changed:** Removed simulation modal and `'sig_verified'`/`demo_sig_valid` bypasses, required complete `razorpayOrderId`/`razorpayPaymentId`/`razorpaySignature` fields, unified verification on `POST /api/mobile/orders/verify`, gated confirmation on `verifyRes.ok && verifyData?.success`, and synced `passBalance`.
- **Why the Change Is Secure:** Prevents mobile clients from treating failed or simulated payments as confirmed orders.
- **Tests Performed:** T3, T8.

#### 92. `mobile/app/cart.tsx`
- **Vulnerability Addressed:** `demo_sig_valid` simulation modal and unverified `/api/payments/verify` call that ignored `res.ok`.
- **What Changed:** Removed `demo_sig_valid` simulation modal, switched to `POST /api/mobile/orders/verify` with explicit credential validation and `verifyRes.ok && verifyData?.success` gating, and synced `passBalance`.
- **Why the Change Is Secure:** Enforces the same verified payment invariants on quick-cart mobile checkout as on full checkout.
- **Tests Performed:** T3, T8.

#### 93. `mobile/app/wallet.tsx`
- **Vulnerability Addressed:** Client minimum top-up (`₹10`) mismatched server minimum (`₹100`), plus demo Razorpay key fallback.
- **What Changed:** Enforced `₹100–₹10,000` client validation matching `/api/mobile/wallet/create-order` and removed demo key fallback (requiring `orderData.keyId || process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID`).
- **Why the Change Is Secure:** Fails closed when public Razorpay configuration is absent and matches server financial bounds.
- **Tests Performed:** T3, T8.

#### 94. `prisma/proposed_security_readiness.sql` *(new file)*
- **Vulnerability Addressed:** Missing DB-level uniqueness, balance check, double-entry wallet ledger, webhook deduplication, consultation Razorpay tracking, session revocation, password reset persistence, and optional SQL rate-limiting schema.
- **What Changed:** Authored non-applied PostgreSQL DDL (`CREATE UNIQUE INDEX` on `Payment(razorpayOrderId, razorpayPaymentId)`, `Order.walletUsed` + `CHECK >= 0`, `User.passBalance >= 0` CHECK, `WalletTransaction` + `WalletTransactionType`, `WebhookEvent`, `Consultation` Razorpay cols + partial unique `CONFIRMED` slot index, `User.tokenVersion` + `User.isActive`, `PasswordResetToken`, and `RateLimitEntry`).
- **Why the Change Is Secure:** Prepares all missing database-level invariants cleanly for staged review and approval without mutating `prisma/schema.prisma` or production data prematurely.
- **Tests Performed:** Reviewed against `prisma/schema.prisma` and `scripts/check-pre-migration-duplicates.ts` (NOT applied to live DB per STOP boundary).

#### 95. `scripts/check-pre-migration-duplicates.ts` *(new file)*
- **Vulnerability Addressed:** Risk of `UNIQUE` / `CHECK` constraint deployment failing on pre-existing duplicate or negative production rows.
- **What Changed:** Added a strictly read-only `SELECT` diagnostic script checking duplicate non-null `Payment.razorpayOrderId`, duplicate non-null `Payment.razorpayPaymentId`, duplicate `WALLET_TOPUP` rows in `SubscriptionAuditLog`, negative `User.passBalance`, advisory duplicate `User.name` groups, and duplicate `CONFIRMED` consultation slots.
- **Why the Change Is Secure:** Allows operators to verify data hygiene safely before applying `prisma/proposed_security_readiness.sql`.
- **Tests Performed:** T2 (`tsc --noEmit` PASS; not executed against live DB per STOP boundary).

---

### 6. Priorities 3–4 Readiness Phase: Session Revocation Hooks, Distributed Rate Limiting, Email & Password Recovery (11 New/Modified Files)

#### 96. `lib/email.ts` *(new file)*
- **Vulnerability Addressed:** Password reset and transactional security notifications had no outbound email transport implementation (`H-9`).
- **What Changed:** Added a gated native-`fetch` email adapter supporting Resend (`https://api.resend.com/emails`) and SendGrid (`https://api.sendgrid.com/v3/mail/send`) strictly when `NODE_ENV !== "test"`, `EMAIL_FROM` is set, and `RESEND_API_KEY` or `SENDGRID_API_KEY` is configured; otherwise returns `{ sent: false, reason: "not_configured" }` cleanly without throwing or sending live mail.
- **Why the Change Is Secure:** Prevents accidental email emission during tests/unconfigured deploys while enabling zero-dependency HTTPS email delivery once secrets are provisioned.
- **Tests Performed:** T2, T8, T9.

#### 97. `lib/password-reset.ts`
- **Vulnerability Addressed:** Process-local `Map` token store with no DB persistence interface, no active email send call, and potential timing difference on unknown emails (`H-9`, `M-3`).
- **What Changed:** Implemented `PasswordResetTokenStore` (`persistentOrFallbackStore` using Prisma `passwordResetToken` when migrated and falling back cleanly to `memoryTokenStore` with a single runtime warning), atomic `updateMany` single-use consumption preventing concurrent double-use, automatic invalidation of prior active tokens per user on create and consume, SHA-256 hashing at rest, constant-time dummy hash work when `!user`, and `sendPasswordResetEmail` integration via `lib/email.ts`.
- **Why the Change Is Secure:** Eliminates concurrent token reuse races, bounds token lifetime to 1 hour, and keeps password recovery ready for zero-downtime migration to `PasswordResetToken`.
- **Tests Performed:** T2, T8, T9 (concurrent `Promise.all` consumption, expiry, prior token invalidation).

#### 98. `app/api/auth/forgot-password/route.ts`
- **Vulnerability Addressed:** In-memory rate limiting and response leakage of `emailConfigured`, `emailNotice`, and non-prod `devToken` (`H-9`, `M-3`).
- **What Changed:** Switched to `await checkDistributedRateLimit(...)` (`5 req / 15 min` per IP) and removed `emailConfigured`, `emailNotice`, and `devToken` from the HTTP JSON response, returning only a uniform generic confirmation message.
- **Why the Change Is Secure:** Prevents account/configuration enumeration and removes token exposure from HTTP responses.
- **Tests Performed:** T2, T4, T8, T9.

#### 99. `app/api/auth/reset-password/route.ts`
- **Vulnerability Addressed:** Process-local rate limit on password reset token submission (`H-9`).
- **What Changed:** Switched to `await checkDistributedRateLimit(...)` (`10 req / 15 min` per IP) while delegating atomic token consumption to `verifyAndResetPassword`.
- **Why the Change Is Secure:** Shares reset-attempt throttling across serverless instances once Upstash is configured.
- **Tests Performed:** T2, T4, T8, T9.

#### 100. `lib/mobile-auth.ts`
- **Vulnerability Addressed:** Mobile Bearer JWTs lacked `tokenVersion` stamping and revocation check hooks (`M-2`).
- **What Changed:** Added `stampMobileTokenVersion(user)` and runtime-safe `isMobileTokenRevoked(decoded, dbUser)` (checking `dbUser`, `dbUser.isActive === false`, and `tokenVersion` mismatch when numeric on `dbUser`, while preserving pre-migration sessions without querying unmigrated columns).
- **Why the Change Is Secure:** Readies mobile auth for immediate cross-platform revocation upon `User.tokenVersion`/`isActive` migration with zero breakage to active users beforehand.
- **Tests Performed:** T2, T8, T9.

#### 101. `app/api/mobile/auth/login/route.ts`
- **Vulnerability Addressed:** In-memory mobile login rate limit, missing `isActive === false` check hook, and missing `tokenVersion` claim in minted Bearer JWTs (`M-2`, `H-9`).
- **What Changed:** Switched login throttling to `checkDistributedRateLimit` / `resetDistributedRateLimit` (`mobile-login:${clientIp}:${rawIdentifier.toLowerCase()}`), added post-migration `(user as any).isActive === false` rejection (`403`), and stamped `tokenVersion: stampMobileTokenVersion(user)` into `encode()`.
- **Why the Change Is Secure:** Prevents targeted lockout across IPs, distributes brute-force protection, and stamps newly issued mobile JWTs for future revocation.
- **Tests Performed:** T2, T4, T8, T9.

#### 102. `app/api/mobile/auth/register/route.ts`
- **Vulnerability Addressed:** In-memory mobile registration rate limit and missing `tokenVersion` claim on registration JWT (`M-2`, `H-9`).
- **What Changed:** Switched to `await checkDistributedRateLimit` (`20 req / 15 min` per IP) and stamped `tokenVersion: stampMobileTokenVersion(newUser)` into the issued JWT.
- **Why the Change Is Secure:** Enforces distributed registration throttling and consistent token versioning.
- **Tests Performed:** T2, T4, T8.

#### 103. `mobile/app/auth/login.tsx`
- **Vulnerability Addressed:** Hardcoded fake `alert('A password reset link has been dispatched to your email.')` stub that never called the backend (`H-9`).
- **What Changed:** Wired the forgot-password action (`handleForgotPassword`) to `POST /api/auth/forgot-password` using `mobileApiRequest` and displayed a generic confirmation banner/alert regardless of account existence.
- **Why the Change Is Secure:** Connects mobile users to the hardened, rate-limited, non-enumerating password reset API.
- **Tests Performed:** T3, T8.

#### 104. `app/api/coupons/validate/route.ts`
- **Vulnerability Addressed:** Process-local coupon validation rate limit (`H-9`).
- **What Changed:** Migrated `checkRateLimit` to `await checkDistributedRateLimit(...)` (`20 req / 5 min` per IP).
- **Why the Change Is Secure:** Prevents distributed brute-forcing of coupon codes across serverless instances.
- **Tests Performed:** T2, T4, T8.

#### 105. `app/api/rewards/check-in/route.ts`
- **Vulnerability Addressed:** Process-local rate limit on FuelPoints daily check-in (`H-9`).
- **What Changed:** Migrated `checkRateLimit` to `await checkDistributedRateLimit(...)` (`10 req / min` per user+IP).
- **Why the Change Is Secure:** Enforces distributed throttling across instances on check-in requests.
- **Tests Performed:** T2, T4, T8.

#### 106. `app/api/rewards/redeem/route.ts`
- **Vulnerability Addressed:** Process-local rate limit on FuelPoints reward redemption (`H-9`).
- **What Changed:** Migrated `checkRateLimit` to `await checkDistributedRateLimit(...)` (`10 req / min` per user+IP).
- **Why the Change Is Secure:** Adds distributed rate limiting ahead of atomic FuelPoints redemption.
- **Tests Performed:** T2, T4, T8.

---

### 7. Priority 6 Adversarial Verification Suite (1 New File)

#### 107. `scripts/test-security-adversarial-readiness.ts` *(new file)*
- **Vulnerability Addressed:** Need for automated end-to-end adversarial coverage across all Priorities 1–4 readiness controls prior to staging/production cutover.
- **What Changed:** Created a 100% offline 12-scenario adversarial verification suite covering: (1) Razorpay HMAC signature mismatch across orders/wallet/consultations/webhooks, (2) cross-order signature replay, (3) underpayment/tampered amounts, (4) concurrent `Promise.all` payment verification, (5) duplicate `payment.captured` webhook replay + late `payment.failed` out-of-order protection, (6) concurrent wallet top-up credits & transaction rollback, (7) concurrent wallet redemption negative-balance guard, (8) unpaid consultation `PENDING` creation + blocked `CONFIRMED`/`COMPLETED` + `/api/consultations/verify` validation, (9) `isSessionRevoked`/`isMobileTokenRevoked` on `tokenVersion` mismatch and `isActive: false` + JWE rejection, (10) password reset concurrent `Promise.all` consumption, expiry, and prior-token invalidation, (11) Upstash REST pipeline mock + memory fallback + IP/identifier DoS isolation, and (12) 5-role authorization boundaries (`CUSTOMER`, `ADMIN`, `KITCHEN`, `TRAINER`, `DIETITIAN`).
- **Why the Change Is Secure:** Exercises real route handlers, services, and helpers deterministically without touching live DBs or external APIs.
- **Tests Performed:** T9 (12/12 adversarial scenarios PASS, exit 0).

---

### 8. Stage 4 Files Also Updated During Priorities 1–6 Readiness Phase (Cross-Reference)

In addition to items **80–107** above, the following **16 files** from Sections 1–3 received Priorities 1–6 readiness enhancements (all already listed in items 1–79):
- **Item 1 (`lib/auth.ts`):** Updated login rate-limit key to `login-attempt:${clientIp}:${normalizedIdentifier}` via `checkDistributedRateLimit`/`resetDistributedRateLimit`, added `isActive === false` hook, and added `stampTokenVersion` + `isSessionRevoked` helpers.
- **Item 4 (`app/api/auth/register/route.ts`):** Switched registration throttling to `await checkDistributedRateLimit`.
- **Item 6 (`services/dietitian.service.ts`):** Added `bookConsultation` Razorpay `PENDING` / atomic `WALLET` debit flow, `verifyConsultationPayment`, `markConsultationPaymentFailedOrCancelled`, stale 15-minute `PENDING` slot release in `getAvailableSlots`, and unpaid confirmation/completion guards in `updateConsultationStatus`.
- **Item 15 (`services/order.service.ts`):** Attached `notes: { purpose: "ORDER", orderId, orderNumber, userId }` to Razorpay order creation and removed demo key fallback.
- **Item 16 (`services/subscription.service.ts`):** Attached `notes: { purpose: "SUBSCRIPTION", userId, planId, billingPeriod }` to Razorpay order creation and removed `"rzp_test_nutriflexs_demo"` `keyId` fallback (`process.env.RAZORPAY_KEY_ID || ""`).
- **Item 18 (`app/api/payments/verify/route.ts`):** Removed non-prod `order_demo_1001` / `pay_demo_1001` / `demo_sig_valid` defaults; required explicit Razorpay fields.
- **Item 20 (`app/api/mobile/orders/verify/route.ts`):** Removed non-prod `pay_demo_1001` / `demo_sig_valid` defaults; required explicit Razorpay fields.
- **Item 21 (`app/api/mobile/orders/wallet-checkout/route.ts`):** Replaced `Date.now()` with `crypto.randomUUID()` for `wallet_pay_*` IDs.
- **Item 22 (`app/api/mobile/coupons/validate/route.ts`):** Switched rate limit to `await checkDistributedRateLimit`.
- **Item 24 (`scripts/test-security-payment-fixes.ts`):** Replaced `demo_sig_valid` assertions with real HMAC-SHA256 signatures and `setRazorpayClientForTest` offline double.
- **Item 26 (`lib/rate-limit.ts`):** Added `checkDistributedRateLimit` and `resetDistributedRateLimit` (Upstash Redis REST pipeline via native `fetch` + memory fallback) and `HeaderBag` support in `getClientIp`.
- **Item 28 (`app/api/dev/test-entitlements/route.ts`):** Disabled `GET` and `POST` returning HTTP `410` and removed `demo_sig_valid` test helper code.
- **Item 29 (`app/api/ai-coach/chat/route.ts`):** Switched both general and guest rate limits to `await checkDistributedRateLimit`.
- **Item 31 (`app/api/nutrition/analyze-image/route.ts`):** Switched rate limits to `await checkDistributedRateLimit`.
- **Item 33 (`app/api/nutrition/suggest/route.ts`):** Switched rate limit to `await checkDistributedRateLimit`.
- **Item 68 (`scripts/test-security-api-mobile-fixes.ts`):** Updated static source invariant regexes for `checkDistributedRateLimit` and disabled `410` status on `dev/test-entitlements`.

---

### 9. Working-Tree File Coverage Verification

All **107** modified/added code, configuration, type, SQL, and test files reported by `git status --short` are individually documented across items **1–107** above (`prisma/schema.prisma`, `package.json`, and `package-lock.json` remain unmodified; untracked workspace screenshots `phone_*.png`, `Ss/`, `.maestro/`, `.vscode/`, and `System_design-main (1)/` are outside code scope).

