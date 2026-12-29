> Historical snapshot. For the December 2026 NutriBooth recheck, see QA-FIX-TRACKER.md in the repository root.

# NutriFlexs Security Audit Report

**Assessment Date:** 2026-11-30  
**Repository:** `O:\Nutriflex` (`nutriflexs` monorepo)  
**Target Stack:** Next.js 14.2.35 (App Router) + NextAuth 4.24.15 + Prisma 5.22.0 (Neon Postgres) + Expo 58 / React Native 0.88.1 Mobile App  
**Companion Documents:**
- [SECURITY_FIXES.md](./SECURITY_FIXES.md) — file-by-file remediation log covering all **107** modified/created code, config, type, SQL, and test files
- [PRODUCTION_SECURITY_READINESS.md](./PRODUCTION_SECURITY_READINESS.md) — Go/No-Go verdict, 5-status readiness classification, external config/cost analysis, and STOP-checkpoint approval checklist

---

## 1. Executive Summary

A multi-phase security audit, remediation, and production-readiness hardening pass was conducted across the NutriFlexs web platform, API routes, backend service layer, Prisma data model, and React Native / Expo mobile client.

Across **Stage 4–5 (Core Hardening)** and **Priorities 1–6 (Production Readiness)**, non-destructive code remediations were implemented across **107 files** (including new payment, webhook, consultation verification, email, distributed rate-limiting, pre-migration diagnostic, and adversarial test files):

- **Core Security Controls (Stage 4–5):** Eliminated unauthenticated mobile order IDORs and client-controlled pricing, enforced cross-order Razorpay signature binding and atomic `passBalance` checks, blocked client-controlled NextAuth `session.update()` outlet/gym pivoting, locked down customer diet-plan IDORs, enforced AI meal-scan subscription entitlements and atomic usage quotas, added Zod/bounds/timezone validation and `safeErrorResponse` error masking across 30+ routes, removed `AsyncStorage` JWT duplication, and gated mobile cleartext HTTP fallbacks behind `__DEV__`.
- **Production Readiness Hardening (Priorities 1–6):**
  - **Payment Architecture (Priority 1):** Replaced the synthetic `lib/razorpay.ts` order stub with live Razorpay REST API integration (`/v1/orders`, `/v1/payments`, `/v1/payments/:id/refund`), removed `demo_sig_valid` and non-prod demo signature defaults across verify routes and web/mobile clients, implemented HMAC-verified `POST /api/webhooks/razorpay` reconciliation (`payment.captured`, `payment.failed`, `refund.processed`), wired web Razorpay Checkout on `/pass`, `/checkout`, and `/orders/[id]`, unified mobile checkout verification on `/api/mobile/orders/verify`, disabled `/api/dev/test-entitlements` (`410`), and closed the free consultation bypass (`C-5`) with `PENDING` booking + wallet debit or `POST /api/consultations/verify`.
  - **Wallet & DB Migration Prep (Priority 2):** Prepared `prisma/proposed_security_readiness.sql` (`Payment` `@unique` indexes, `Order.walletUsed`, `User.passBalance >= 0` CHECK, `WalletTransaction` ledger, `WebhookEvent`, `Consultation` Razorpay columns & confirmed-slot uniqueness, `User.tokenVersion`/`isActive`, `PasswordResetToken`, `RateLimitEntry`) and read-only `scripts/check-pre-migration-duplicates.ts` without mutating `prisma/schema.prisma` or the live database.
  - **Auth & Session Revocation Hooks (Priority 3):** Combined IP + normalized identifier for NextAuth login rate limits (preventing targeted account lockout DoS) and added non-breaking `stampTokenVersion` / `isSessionRevoked` / `isMobileTokenRevoked` helpers ready for post-migration `User.tokenVersion` and `User.isActive` enforcement.
  - **Distributed Rate Limiting & Password Recovery (Priority 4):** Added `checkDistributedRateLimit` (Upstash Redis REST `INCR`+`EXPIRE` pipeline via `fetch` with in-memory fallback) across 14 auth/AI/coupon/reward endpoints, created gated `lib/email.ts` (Resend/SendGrid), hardened `lib/password-reset.ts` with SHA-256 single-use atomic consumption + `PasswordResetToken` store support, stripped `emailConfigured`/`emailNotice`/`devToken` leaks from `/api/auth/forgot-password`, and wired `mobile/app/auth/login.tsx` forgot-password action to the real API.
  - **Build & Adversarial Verification (Priorities 5–6):** Restored `@fontsource/inter` and `@fontsource/poppins` via `npm install --ignore-scripts`, achieved a clean `npm run build` (57/57 static pages + dynamic API routes), ran `npm audit` (24 vulnerabilities observed: 1 critical, 8 high, 15 moderate), and executed **37 offline security tests/suites** across 4 test scripts (`12 + 6 + 7 + 12`, all passing).

**Overall Verdict:** **NO-GO for live real-money production** until the database migration (`prisma/proposed_security_readiness.sql`), external Razorpay/Upstash/Email credentials, release Android hardening, and staging live-Razorpay E2E tests are approved and completed (see [PRODUCTION_SECURITY_READINESS.md](./PRODUCTION_SECURITY_READINESS.md)).

---

## 2. Architecture and Attack Surface Overview

NutriFlexs is a multi-portal fitness nutrition, kiosk ordering, dietitian consultation, and FuelPoints loyalty platform structured as an npm workspace monorepo (`package.json`, `packages/*`, `mobile/`):

- **Web & API Tier:**
  - **Framework:** Next.js `14.2.35` (`^14.2.5` in `package.json`), React `18.3.1`, TypeScript `5.5.4`, Zod `3.25.76` (`^3.23.8` in `package.json`).
  - **Authentication & Sessions (`lib/auth.ts`, `middleware.ts`, `lib/kitchen-auth.ts`):** NextAuth `4.24.15` using JWT strategy (30-day `maxAge`), `scrypt` + `crypto.timingSafeEqual` password hashing (`lib/password.ts`), `HttpOnly`/`SameSite=Lax` cookies (`useSecureCookies` in production), and `sanitizeCallbackUrl` open-redirect protection.
  - **Portals & Roles (`prisma/schema.prisma` `enum Role`):** `CUSTOMER`, `KITCHEN` (outlet-scoped kiosk operations & inventory), `TRAINER` (referrals), `DIETITIAN` (consultations & clinical diet plans), and `ADMIN` (`middleware.ts` also checks `SUPER_ADMIN` defensively, though `enum Role` only defines the 5 roles above).
- **Database Tier (`prisma/schema.prisma`, `lib/prisma.ts`):**
  - Prisma `5.22.0` (`^5.18.0` in `package.json`) backed by Neon PostgreSQL (`DATABASE_URL` / `DIRECT_URL`) with `withDbRetry`.
- **Mobile Client (`mobile/package.json`):**
  - Expo `58.0.24`, React Native `0.88.1`, React `19.3.0`, `expo-router ~58.0.31`, `expo-secure-store 58.0.3`, `@react-native-async-storage/async-storage 2.2.0`, `expo-sqlite ~58.0.18`, `react-native-razorpay ^3.0.0`.
  - **Mobile Auth (`lib/mobile-auth.ts`):** Bearer JWT decoded and verified via `next-auth/jwt` `decode()` using `AUTH_SECRET` (`NEXTAUTH_SECRET || AUTH_SECRET`) with per-request DB verification (`getMobileAuthUser`).
- **External Integrations:**
  - **Google Gemini API:** Meal photo vision analysis (`/api/nutrition/analyze-image`, `/api/nutrition/scan`, `/api/mobile/scan-meal`) and AI Nutrition Coach (`/api/ai-coach/chat`, `services/ai-coach.service.ts`).
  - **Razorpay REST API & Webhooks:** Live REST client (`lib/razorpay.ts`) and webhook endpoint (`/api/webhooks/razorpay`) covering orders (`/api/payments/verify`, `/api/mobile/orders/verify`), subscriptions (`/api/subscriptions/verify`), wallet top-ups (`/api/mobile/wallet/create-order`, `/api/mobile/wallet/verify`), and consultations (`/api/consultations`, `/api/consultations/verify`).
  - **Outbound Email & Distributed Rate Limiting (`lib/email.ts`, `lib/rate-limit.ts`):** Gated Resend/SendGrid REST adapter (`EMAIL_FROM` + `RESEND_API_KEY` or `SENDGRID_API_KEY`) and Upstash Redis REST pipeline (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`) with safe fallbacks when unconfigured.

---

## 3. Audit Scope

- **Included in Audit, Remediation & Verification:**
  - Next.js App Router API routes under `app/api/**` (auth, orders, mobile orders/wallet/coupons/nutrition/scan/health-sync, payments, webhooks, subscriptions, consultations + verify, diet-plans, nutrition, AI coach, kitchen inventory, user endpoints, admin endpoints, dev diagnostic endpoint).
  - Core libraries under `lib/**` (`auth.ts`, `kitchen-auth.ts`, `mobile-auth.ts`, `staff-access-codes.ts`, `rate-limit.ts`, `api-security.ts`, `razorpay.ts`, `password-reset.ts`, `email.ts`, `password.ts`, `image-security.ts`), `middleware.ts`, `next.config.mjs`.
  - Business logic services under `services/**`.
  - Web client checkout/booking/pass flows (`app/(marketing)/pass/page.tsx`, `app/(customer)/checkout/page.tsx`, `app/(customer)/orders/[id]/page.tsx`, `app/(marketing)/dietitians/[id]/page.tsx`, `app/(customer)/consultations/page.tsx`, `app/login/page.tsx`, `app/signup/page.tsx`, `app/kitchen/login/page.tsx`).
  - Mobile client config, auth persistence, login/cart/checkout/wallet screens, API clients, and components under `mobile/**`.
  - Migration prep SQL & duplicate check scripts (`prisma/proposed_security_readiness.sql`, `scripts/check-pre-migration-duplicates.ts`) and 4 offline security test suites (`scripts/test-security-*.ts`).
- **Excluded / Intentionally Not Executed (STOP Boundaries):**
  - Live production Neon PostgreSQL schema pushes or data mutations (`prisma/schema.prisma` was audited read-only and left unmodified).
  - Live Razorpay monetary transactions, live webhook deliveries, and live Resend/SendGrid email transmissions.
  - Third-party cloud/SaaS dashboard configuration (Vercel env vars, Razorpay Dashboard webhooks, Upstash/Resend account setup, Play Store/App Store release signing).

---

## 4. Security Tools and Testing Methodology

1. **Multi-Agent Parallel Code Audit & Targeted Remediation:**
   - Independent domain audits across Payments/Wallet, API/AI/Nutrition, Auth/RBAC, and Mobile/Dependencies, followed by scoped remediations and merge-conflict resolution preserving both Stage 4 and Priority 1–4 controls.
2. **Static Analysis, Build & Dependency Tooling (Executed Post-Final Edit):**
   - `npm install --ignore-scripts` (restored `@fontsource/inter` and `@fontsource/poppins` from existing `package-lock.json`; lockfile verified clean).
   - `npm run build` (`prisma generate` v5.22.0 + `next build`, 57/57 static pages + dynamic API routes).
   - `.\node_modules\.bin\tsc.cmd --noEmit` and `.\node_modules\.bin\tsc.cmd --noEmit -p mobile/tsconfig.json`.
   - `npx next lint`.
   - `npm audit --json` (inspected full CVE inventory against `package-lock.json`).
3. **Offline Security & Adversarial Regression Suites (In-Memory Mocks, Zero Production DB/Network Impact):**
   - `scripts/test-security-auth-fixes.ts` (12 tests).
   - `scripts/test-security-payment-fixes.ts` (6 suites, updated to real HMAC-SHA256 + `setRazorpayClientForTest`).
   - `scripts/test-security-api-mobile-fixes.ts` (7 suites).
   - `scripts/test-security-adversarial-readiness.ts` (12 adversarial scenarios covering signature mismatch, cross-order replay, underpayment, concurrent verification, duplicate/out-of-order webhooks, concurrent wallet credits/debits, unpaid consultation gating, revoked JWTs, password reset reuse/expiry, distributed rate-limit Upstash/memory/DoS isolation, and 5-role authorization boundaries).
4. **Verified Baseline Controls (No Vulnerability Found):**
   - **SQL Injection:** Zero occurrences of `$queryRaw`, `$executeRaw`, or `Prisma.raw` in `app/`, `services/`, or `lib/` (the only `$queryRaw` usage added is read-only static tagged SQL in `scripts/check-pre-migration-duplicates.ts`).
   - **SSRF:** Zero server-side `fetch()` calls to user-supplied URLs (only hardcoded Google Gemini, Razorpay, Upstash, Resend, and SendGrid endpoints).
   - **XSS / Open Redirects:** Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `document.write`, `eval(`, or `new Function`; `sanitizeCallbackUrl` blocks `//`, `/\`, `://`, and non-`/` URLs.
   - **Password Hashing & FuelPoints Core:** `lib/password.ts` uses `scrypt` + `timingSafeEqual`; `services/rewards.service.ts` `redeemReward` uses atomic conditional `updateMany` (`availableBalance >= pointsRequired`) and `@unique` `idempotencyKey` transactions.

---

## 5. All Discovered Vulnerabilities & Current Status

### Critical Severity

| ID | Vulnerability | Primary Location(s) | Current Status |
|---|---|---|---|
| **C-1** | **Unauthenticated Mobile Orders IDOR, Account Impersonation & Client-Controlled Pricing/Totals** | `app/api/mobile/orders/route.ts` | **FIXED & VERIFIED (Offline)** |
| **C-2** | **Cross-Order Razorpay Signature Replay, Client `walletUsed` Override & Negative Wallet Balance** | `services/payment.service.ts`, `app/api/payments/verify/route.ts`, `app/api/mobile/orders/verify/route.ts` | **FIXED & VERIFIED (Offline)** |
| **C-3** | **Cross-Outlet Authorization Bypass via Client-Controlled NextAuth Session `update()`** | `lib/auth.ts`, `lib/kitchen-auth.ts`, `app/api/orders/route.ts`, `app/api/orders/[id]/route.ts`, `app/api/orders/[id]/status/route.ts` | **FIXED & VERIFIED (Offline)** |
| **C-4** | **Cross-Tenant IDOR on Customer Diet Plans** | `app/api/diet-plans/route.ts` | **FIXED & VERIFIED (Offline)** |
| **C-5** | **Free Paid Consultations (Zero Payment Verification)** (`bookConsultation` previously forced `CONFIRMED` + `PAID`) | `app/api/consultations/route.ts`, `app/api/consultations/verify/route.ts`, `services/dietitian.service.ts`, `app/(marketing)/dietitians/[id]/page.tsx`, `app/(customer)/consultations/page.tsx` | **FIXED (Code & Offline Verified); Live Razorpay E2E & DB unique slot index pending** |
| **C-6** | **Subscription AI Scan Entitlement & Quota Bypass** | `app/api/nutrition/analyze-image/route.ts`, `app/api/nutrition/scan/route.ts`, `app/api/mobile/scan-meal/route.ts`, `services/subscription-entitlement.service.ts` | **FIXED (Auth quota enforced); Guest AI policy UNRESOLVED** |

### High Severity

| ID | Vulnerability | Primary Location(s) | Current Status |
|---|---|---|---|
| **H-1** | **Unverified Self-Registration as `DIETITIAN` + Unchecked Diet Plan Overwrites** | `app/api/auth/register/route.ts`, `app/api/diet-plans/route.ts`, `services/dietitian.service.ts` | **PARTIALLY FIXED** (`saveDietPlan` enforces `isVerified && APPROVED` + consultation link; self-registration policy remains **UNRESOLVED**) |
| **H-2** | **Outlet-Scoped Kitchen Registration Access Code Bypass** | `app/api/auth/register/route.ts`, `lib/staff-access-codes.ts` | **FIXED & VERIFIED (Offline)** |
| **H-3** | **TOCTOU Race Conditions in Payment & Subscription Verification** | `services/payment.service.ts`, `app/api/mobile/orders/verify/route.ts`, `services/subscription.service.ts` | **FIXED & VERIFIED (Offline)** |
| **H-4** | **TOCTOU Replay Race on Wallet Top-Up Credit** (missing DB `@unique` on `SubscriptionAuditLog` / `WalletTransaction`) | `app/api/mobile/wallet/verify/route.ts`, `prisma/proposed_security_readiness.sql`, `scripts/check-pre-migration-duplicates.ts` | **MITIGATED IN CODE; REQUIRES DB MIGRATION** (app now verifies live Razorpay order/payment + atomic `WalletTransaction` / deterministic `WALLET_TOPUP` audit guard, but DB `@unique` constraint requires migration approval) |
| **H-5** | **Coupon `usageLimit` TOCTOU & Missing `maxDiscount` Cap** | `services/order.service.ts`, `app/api/mobile/orders/wallet-checkout/route.ts` | **FIXED & VERIFIED (Offline)** |
| **H-6** | **Stubbed Razorpay Order Creation, `demo_sig_valid` Shortcuts & Missing Webhook** | `lib/razorpay.ts`, `app/api/webhooks/razorpay/route.ts`, `app/api/payments/verify/route.ts`, `app/api/mobile/orders/verify/route.ts`, `app/api/mobile/wallet/verify/route.ts`, `app/(marketing)/pass/page.tsx`, `app/(customer)/checkout/page.tsx`, `app/(customer)/orders/[id]/page.tsx`, `mobile/app/(order)/checkout.tsx`, `mobile/app/cart.tsx`, `mobile/app/wallet.tsx` | **FIXED IN CODE (Offline Verified); Live Razorpay Test-Mode E2E & `WebhookEvent` DB migration pending** |
| **H-7** | **Unauthenticated / Unthrottled Database Write (`POST /api/nutrition/suggest`)** | `app/api/nutrition/suggest/route.ts` | **FIXED & VERIFIED (Offline)** |
| **H-8** | **Unauthenticated / Unmetered Paid Gemini AI Calls, Mock Header Bypass & Prompt Injection** | `app/api/nutrition/analyze-image/route.ts`, `app/api/mobile/scan-meal/route.ts`, `app/api/ai-coach/chat/route.ts`, `services/ai-coach.service.ts` | **PARTIALLY FIXED** (entitlements, magic-byte validation, prod mock disablement, prompt sanitization, & distributed guest rate limits added; guest AI policy remains **UNRESOLVED**) |
| **H-9** | **Spoofable IP Rate Limiting, In-Memory Rate-Limit/Reset Stores & Missing Email Delivery** | `lib/rate-limit.ts`, `lib/password-reset.ts`, `lib/email.ts`, `lib/auth.ts`, `app/api/auth/{forgot,reset}-password/route.ts`, `mobile/app/auth/login.tsx`, + 13 rate-limited routes | **CODE IMPLEMENTED; REQUIRES DB MIGRATION (`PasswordResetToken`/`RateLimitEntry`) & EXTERNAL CONFIG (Upstash + Resend/SendGrid)** |
| **H-10** | **Mobile JWT Duplication in `AsyncStorage` & Cleartext HTTP Fallback (`http://10.91.111.142:3000`)** | `mobile/src/store/useAuthStore.ts`, `mobile/app/auth/_authHelpers.ts`, `mobile/src/services/apiClient.ts`, `mobile/src/config/api.ts`, `walletService.ts`, `healthSync.ts`, `localFoodDb.ts`, `MealLoggerModal.tsx`, `MealScannerModal.tsx`, `WaterTracker.tsx` | **FIXED IN JS/TS** (`AsyncStorage` JWT storage removed; HTTP gated behind `__DEV__`; Android release manifest flags `usesCleartextTraffic`/`allowBackup` & mobile runtime build pending) |

### Medium Severity

| ID | Vulnerability | Primary Location(s) | Current Status |
|---|---|---|---|
| **M-1** | **Hardcoded `STAFF_CODE_SECRET` Fallback Without Production Guard** | `lib/staff-access-codes.ts` | **FIXED** (production env var must be configured externally) |
| **M-2** | **Long-Lived Stateless JWTs (30-Day `maxAge`) Without `tokenVersion`/Revocation on Password Reset** | `lib/auth.ts`, `lib/mobile-auth.ts`, `app/api/mobile/auth/{login,register}/route.ts`, `lib/password-reset.ts`, `prisma/proposed_security_readiness.sql` | **HOOKS READY IN CODE; REQUIRES DB MIGRATION (`User.tokenVersion`, `User.isActive`)** |
| **M-3** | **Non-Unique `User.name` Login Collision & Account/Role Enumeration** | `lib/auth.ts`, `app/api/auth/forgot-password/route.ts`, `app/api/auth/register/route.ts`, `app/api/mobile/auth/register/route.ts` | **PARTIALLY FIXED** (`forgot-password` no longer leaks `emailConfigured`/`emailNotice`/`devToken` and performs dummy hash work; non-unique `User.name` login remains **UNRESOLVED** pending duplicate cleanup) |
| **M-4** | **Subscription Upgrade Credit Miscalculation & Unused `idempotencyKey`** | `services/subscription.service.ts` | **FIXED & VERIFIED (Offline)** |
| **M-5** | **Mobile Coupon Validation Missing Rate Limit & `userId` Ownership Check** | `app/api/mobile/coupons/validate/route.ts` | **FIXED & VERIFIED (Offline)** |
| **M-6** | **Unvalidated Order/Consultation Status Transitions & Missing Wallet Refunds on Cancellation** | `services/kitchen-orders.service.ts`, `app/api/orders/[id]/status/route.ts`, `services/dietitian.service.ts`, `app/api/consultations/[id]/route.ts` | **FIXED & VERIFIED (Offline)** (gateway Razorpay refund on paid card/UPI order cancellation uses `lib/razorpay.ts` / webhook alignment; live refund test pending) |
| **M-7** | **Missing Zod/Bounds Validation Across Nutrition, Mobile Health/Logs, Admin Foods & Kitchen Inventory + Unhandled `RangeError` / Enum Cast** | `app/api/nutrition/*`, `app/api/mobile/nutrition/*`, `app/api/mobile/health-sync/route.ts`, `app/api/user/*`, `app/api/recommendations/route.ts`, `app/api/admin/foods/route.ts`, `app/api/kitchen/inventory/*`, `services/nutrition-goal.service.ts`, `services/nutrition-onboarding.service.ts`, `services/dietary-filter.service.ts`, `services/kitchen-inventory.service.ts` | **FIXED & VERIFIED (Offline)** |
| **M-8** | **Verbose Internal Error & Upstream Gemini Detail Disclosure** | `lib/api-security.ts` + 30+ API routes | **FIXED & VERIFIED (Offline)** |
| **M-9** | **Inconsistent Framing Headers (`X-Frame-Options`) & Permissive CSP (`unsafe-inline`, `unsafe-eval`)** | `next.config.mjs` | **PARTIALLY FIXED** (`X-Frame-Options: DENY` aligned; CSP `unsafe-inline`/`unsafe-eval` retained for Next.js/Razorpay compatibility) |

### Low / Informational

| ID | Vulnerability / Observation | Primary Location(s) | Current Status |
|---|---|---|---|
| **L-1** | **Unauthenticated Non-Prod `GET` Diagnostic Endpoint & Stack Trace Leak** (`dev/test-entitlements`) | `app/api/dev/test-entitlements/route.ts` | **FIXED** (`GET` and `POST` disabled returning HTTP `410`) |
| **L-2** | **Mobile `wallet-checkout` Invalid Quantity Silent Default & Missing FuelPoints Award** | `app/api/mobile/orders/wallet-checkout/route.ts` | **FIXED & VERIFIED (Offline)** |
| **L-3** | **Unauthenticated Nutrition Catalog Bootstrap & Missing Global JSON Body-Size Middleware** | `app/api/mobile/nutrition/bootstrap/route.ts`, high-risk routes | **PARTIALLY FIXED / INFO** |
| **L-4** | **`middleware.ts` References Non-Existent `SUPER_ADMIN` Role & `app/api/admin/rewards/route.ts` Type Error** | `middleware.ts`, `app/api/admin/rewards/route.ts` | **PARTIALLY FIXED** (`admin/rewards` TS error fixed; `middleware.ts` `SUPER_ADMIN` check is benign dead branch) |
| **L-5** | **Missing `@fontsource/inter` & `@fontsource/poppins` in Local `node_modules/` Breaking `npm run build`** | `app/layout.tsx`, `package.json`, `node_modules/` | **FIXED & VERIFIED** (`npm install --ignore-scripts` restored both packages; `npm run build` passes) |
| **L-6** | **Missing Web `/forgot-password` and `/reset-password` UI Pages** | `app/login/page.tsx`, `app/kitchen/login/page.tsx` | **UNRESOLVED** (API routes and mobile login trigger are wired, but standalone web reset pages do not yet exist) |

---

## 6. Severity and Practical Impact

- **Resolved Critical/High Risks (Verified Offline):**
  - Attackers can no longer enumerate or place mobile orders for other accounts, buy meals for ₹0, replay Razorpay signatures across orders, pivot kitchen outlets via `session.update()`, read arbitrary customer diet plans, bypass AI scan quotas, book free paid consultations (`POST /api/consultations`), or exploit `demo_sig_valid` shortcuts in production or verification handlers.
  - Web checkout (`/pass`, `/checkout`, `/orders/[id]`, `/dietitians/[id]`) and mobile checkout (`cart.tsx`, `(order)/checkout.tsx`, `wallet.tsx`) now invoke real Razorpay Checkout flows and enforce strict server-side signature + amount/order verification.
  - Password reset tokens are SHA-256 hashed, single-use, atomic against concurrent reuse, and stripped of HTTP enumeration/devToken leaks.
- **Remaining Pre-Launch Blockers:**
  - Without running `prisma/proposed_security_readiness.sql` (after `scripts/check-pre-migration-duplicates.ts`), `Payment.razorpayOrderId`/`razorpayPaymentId` lack DB-level `UNIQUE` constraints, `User.passBalance` lacks a DB `CHECK (>= 0)` guard, `WebhookEvent` / `WalletTransaction` / `PasswordResetToken` tables do not exist in Postgres, and `User.tokenVersion`/`isActive` session revocation remains inactive.
  - Without configuring live external credentials (`RAZORPAY_*`, `UPSTASH_REDIS_REST_*` or `RateLimitEntry` SQL, `RESEND_API_KEY`/`SENDGRID_API_KEY` + `EMAIL_FROM`), distributed rate limiting and password reset emails fall back to per-instance memory / `not_configured`.

---

## 7. Affected Files and Endpoints

All **107** modified/added code, config, type, SQL, and regression test files are documented file-by-file in [SECURITY_FIXES.md](./SECURITY_FIXES.md), spanning:
- **Payments, Webhooks, Orders, Consultations & Wallet (26 files):** `lib/razorpay.ts`, `app/api/webhooks/razorpay/route.ts`, `app/api/payments/verify/route.ts`, `app/api/orders/**`, `services/{order,payment,subscription,subscription-entitlement,dietitian,kitchen-orders}.service.ts`, `app/api/consultations/**`, `app/api/mobile/orders/**`, `app/api/mobile/wallet/**`, `app/api/dev/test-entitlements/route.ts`, `app/(marketing)/pass/page.tsx`, `app/(customer)/checkout/page.tsx`, `app/(customer)/orders/[id]/page.tsx`, `app/(marketing)/dietitians/[id]/page.tsx`, `app/(customer)/consultations/page.tsx`.
- **Auth, Distributed Rate Limiting, Password Recovery & Email (22 files):** `lib/auth.ts`, `lib/kitchen-auth.ts`, `lib/mobile-auth.ts`, `lib/staff-access-codes.ts`, `lib/rate-limit.ts`, `lib/password-reset.ts`, `lib/email.ts`, `app/api/auth/{register,forgot-password,reset-password}/route.ts`, `app/api/mobile/auth/{login,register}/route.ts`, `app/api/coupons/validate/route.ts`, `app/api/mobile/coupons/validate/route.ts`, `app/api/rewards/{check-in,redeem}/route.ts`, `app/api/ai-coach/chat/route.ts`, `app/api/nutrition/{analyze-image,suggest}/route.ts`.
- **Validation, Error Masking, Headers, Diet Plans, Kitchen Inventory & User APIs (36 files):** `lib/api-security.ts`, `next.config.mjs`, `app/api/diet-plans/route.ts`, `app/api/admin/{foods,rewards}/route.ts`, `app/api/kitchen/inventory/**`, `app/api/nutrition/**`, `app/api/mobile/{health-sync,scan-meal,nutrition/*}`, `app/api/recommendations/route.ts`, `app/api/user/*`, `services/{ai-coach,dietary-filter,kitchen-inventory,nutrition-goal,nutrition-onboarding}.service.ts`.
- **Mobile Client Hardening & Types (15 files):** `mobile/app/{cart,wallet,(order)/checkout,auth/login,auth/_authHelpers}.ts(x)`, `mobile/src/{config/api,store/useAuthStore,services/*,components/*}`, `mobile/types/react-native.d.ts`.
- **Migration Prep & Security Verification Scripts (6 files):** `prisma/proposed_security_readiness.sql`, `scripts/check-pre-migration-duplicates.ts`, `scripts/test-security-auth-fixes.ts`, `scripts/test-security-payment-fixes.ts`, `scripts/test-security-api-mobile-fixes.ts`, `scripts/test-security-adversarial-readiness.ts`.

---

## 8. Root Cause Analysis

1. **Trusting Client-Supplied Identity, Pricing, and Demo Bypass Flags:** Endpoints and frontend pages previously accepted client prices, `walletUsed`, `body.amount`, `demo_sig_valid` defaults, or unauthenticated identifiers rather than authoritative server/Razorpay API records.
2. **Non-Atomic Read-Check-Write & Missing DB Constraints:** Concurrent payment/wallet/coupon/quota operations lacked `$transaction` + conditional `updateMany` claims and DB-level `UNIQUE` / `CHECK` constraints.
3. **Process-Local State in a Serverless Architecture:** In-memory `Map` stores for rate limiting and password reset tokens reset across Vercel cold starts and instances, and lacked outbound email delivery.
4. **Inconsistent Defense-in-Depth Across Web, Mobile & Consultations:** Controls hardened in web orders/auth were missing on consultations (`POST /api/consultations`), mobile checkout screens, and mobile password reset UI.
5. **Local Dependency Drift & Semver-Major Upstream CVEs:** Missing `@fontsource/*` in local `node_modules/` broke local builds prior to `npm install --ignore-scripts`, while `next@14.2.35` and `zod@3.25.76` carry upstream CVEs requiring planned major upgrades.

---

## 9. Fixes Implemented

- **Real Razorpay REST Integration & Webhook Reconciliation:** `lib/razorpay.ts` executes authenticated REST calls (`POST /v1/orders`, `GET /v1/orders/:id`, `GET /v1/payments/:id`, `POST /v1/payments/:id/refund`), fails closed on missing/demo keys, verifies HMAC-SHA256 webhook signatures, and removes `demo_sig_valid`. `app/api/webhooks/razorpay/route.ts` reconciles `payment.captured`, `payment.failed`, and `refund.processed` idempotently across `ORDER`, `SUBSCRIPTION`, `WALLET_TOPUP`, and `CONSULTATION`.
- **End-to-End Consultation & Checkout Payment Wiring:** Paid consultations start as `PENDING` / `PENDING` (or debit wallet atomically) and confirm only via `POST /api/consultations/verify` (or webhook). Web `/pass`, `/checkout`, `/orders/[id]`, and `/dietitians/[id]` load Razorpay Checkout JS; mobile `cart.tsx`, `(order)/checkout.tsx`, and `wallet.tsx` verify through `/api/mobile/orders/verify` and `/api/mobile/wallet/verify`.
- **Distributed Rate Limiting, Hardened Password Recovery & Revocation Hooks:** `lib/rate-limit.ts` adds async Upstash Redis REST pipeline support (`checkDistributedRateLimit`), `lib/email.ts` adds gated Resend/SendGrid delivery, `lib/password-reset.ts` adds SHA-256 atomic single-use reset with `PasswordResetToken` DB store readiness, and `lib/auth.ts` / `lib/mobile-auth.ts` add IP+identifier rate-limit keys and non-breaking `tokenVersion`/`isActive` hooks.
- **Database Migration & Pre-Flight Tooling:** `prisma/proposed_security_readiness.sql` and `scripts/check-pre-migration-duplicates.ts` prepare all required DB constraints safely offline.

*See [SECURITY_FIXES.md](./SECURITY_FIXES.md) for the complete 107-file log.*

---

## 10. Tests Performed and Actual Results (Post-Final Edit)

All checks below reflect the exact workspace state **after the final code and test edits**:

| Check / Command | Result | Exact Observed Details |
|---|---|---|
| `npm install --ignore-scripts` | **PASS** | Exit code `0`; restored `@fontsource/inter` and `@fontsource/poppins` from existing `package-lock.json` (`package-lock.json` verified clean). |
| `npm run build` (`prisma generate && next build`) | **PASS** | Exit code `0`; Prisma Client `v5.22.0` generated, compiled cleanly, **57/57 static pages** + all dynamic API routes (including `/api/webhooks/razorpay` and `/api/consultations/verify`). |
| `.\node_modules\.bin\tsc.cmd --noEmit` | **PASS** | Exit code `0`, **0 errors** across web app, API routes, and services. |
| `.\node_modules\.bin\tsc.cmd --noEmit -p mobile/tsconfig.json` | **PASS** | Exit code `0`, **0 errors** across mobile workspace. |
| `npx next lint` | **PASS** | Exit code `0`, **0 errors**, **7 pre-existing UI warnings** (`@next/next/no-img-element` in `components/admin/dietitians-tab.tsx` and `react-hooks/exhaustive-deps` in unrelated UI components). |
| `scripts/test-security-auth-fixes.ts` | **PASS** | Exit code `0`, **12/12 tests passed** (in-memory Prisma/NextAuth mocks). |
| `scripts/test-security-payment-fixes.ts` | **PASS** | Exit code `0`, **6/6 suites passed** (real HMAC-SHA256 signatures + `setRazorpayClientForTest` offline double). |
| `scripts/test-security-api-mobile-fixes.ts` | **PASS** | Exit code `0`, **7/7 suites passed** (rate-limit IP extraction, `safeErrorResponse`, `next.config.mjs`, AI Coach sanitization, validators, image magic bytes & route invariants, mobile `__DEV__` & token storage). |
| `scripts/test-security-adversarial-readiness.ts` | **PASS** | Exit code `0`, **12/12 adversarial scenarios passed** (100% offline isolated mocks). |
| Live DB / Live HTTP / Live Razorpay / Live Email tests | **NOT RUN** | Intentionally skipped to avoid mutating the production DB, executing live monetary payments, or sending real emails. |

---

## 11. Remaining Risks & Production Readiness Summary

Remaining items fall into four non-code-only categories (fully detailed and classified in [PRODUCTION_SECURITY_READINESS.md](./PRODUCTION_SECURITY_READINESS.md)):
1. **Requires Database Migration (`prisma/proposed_security_readiness.sql` + `scripts/check-pre-migration-duplicates.ts`):** `Payment` `@unique` indexes (`razorpayOrderId`, `razorpayPaymentId`), `Order.walletUsed`, `User.passBalance >= 0` CHECK, `WalletTransaction` ledger, `WebhookEvent`, `Consultation` Razorpay tracking columns + confirmed slot index, `User.tokenVersion`/`isActive`, `PasswordResetToken`, and optional `RateLimitEntry`.
2. **Requires External Configuration:** Live/test-mode `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` + Razorpay Dashboard webhook URL; `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or Neon `RateLimitEntry` SQL); `RESEND_API_KEY` or `SENDGRID_API_KEY` + `EMAIL_FROM`; `STAFF_CODE_SECRET`; `NEXTAUTH_SECRET`; `EXPO_PUBLIC_API_URL` (`https://`); and release Android manifest hardening (`usesCleartextTraffic="false"`, `allowBackup="false"`).
3. **Fixed in Code, Pending Live Staging Verification:** Web/mobile Razorpay Checkout flows, `/api/webhooks/razorpay` against Razorpay Test Mode, mobile EAS/native runtime build.
4. **Unresolved Product / Semver-Major Items:** `npm audit` CVEs in `next@14.2.35` and `zod@3.25.76` (requiring major upgrades), non-unique `User.name` login collision until user cleanup, `DIETITIAN` self-registration without access code, guest AI policy, and missing web `/forgot-password` & `/reset-password` UI pages.

---

## 12. Dependency Audit Results (`npm audit`)

### Key Observed Package Versions
- **Root (`package.json` & `node_modules/`):**
  - `next`: `^14.2.5` (installed: `14.2.35`)
  - `next-auth`: `^4.24.7` (installed: `4.24.15`)
  - `@prisma/client` / `prisma`: `^5.18.0` (installed: `5.22.0`)
  - `zod`: `^3.23.8` (installed: `3.25.76`)
  - `react` / `react-dom`: `18.3.1`
  - `@fontsource/inter` / `@fontsource/poppins`: `^5.3.0` (restored in `node_modules/` via `npm install --ignore-scripts`)
- **Mobile (`mobile/package.json` & `mobile/node_modules/`):**
  - `expo`: `~58.0.24` (installed: `58.0.24`), `react-native`: `0.88.1`, `react`: `19.3.0`, `expo-secure-store`: `58.0.3`, `@react-native-async-storage/async-storage`: `2.2.0`, `react-native-razorpay`: `^3.0.0`.

### `npm audit` Summary (24 Total Vulnerabilities)
Full `npm audit` metadata reported **24 vulnerabilities** (`0` low, `0` info):
- **1 Critical:**
  - `next` (`14.2.35`) — fix requires semver-major upgrade (`next@16.4.6`).
- **8 High:**
  - `zod` (`3.25.76` — fix requires semver-major `zod@4.6.7`), `postcss` (via `next`), `eslint-config-next`, `@next/eslint-plugin-next`, `glob`, `@xmldom/xmldom` (via `react-native-health`), `brace-expansion`, `source-map-js`.
- **15 Moderate:**
  - `@expo/*`, `@typescript-eslint/*`, `expo`, `minimatch`, `postcss-selector-parser`, `react-native-health`, `uuid`, `xcode`.

*Note: Production runtime exposure for dev/mobile-build packages (`eslint-config-next`, `@typescript-eslint/*`, `glob`, `xcode`) differs from runtime `next` and `zod` exposure; planned major-version upgrades and regression testing are tracked under `UNRESOLVED` in [PRODUCTION_SECURITY_READINESS.md](./PRODUCTION_SECURITY_READINESS.md).*

---

## 13. Production Deployment Checklist

- [ ] Run `npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/check-pre-migration-duplicates.ts` against staging/prod Neon DB and resolve any duplicate/negative rows.
- [ ] Review and approve `prisma/proposed_security_readiness.sql` + matching `prisma/schema.prisma` updates, then apply migration in staging before production.
- [ ] Provision production environment variables (never commit values): `DATABASE_URL`, `DIRECT_URL`, `NEXTAUTH_SECRET`/`AUTH_SECRET`, `STAFF_CODE_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `GEMINI_API_KEY`, `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or `RateLimitEntry` SQL), and `RESEND_API_KEY`/`SENDGRID_API_KEY` + `EMAIL_FROM`.
- [ ] Register production `https://<domain>/api/webhooks/razorpay` in Razorpay Dashboard (`payment.captured`, `payment.failed`, `refund.processed`).
- [ ] Execute staging E2E verification with Razorpay Test Mode across web orders, `/pass` subscriptions, mobile wallet top-up, and dietitian consultations.
- [ ] Harden mobile release builds (`android:usesCleartextTraffic="false"`, `android:allowBackup="false"`, `EXPO_PUBLIC_API_URL=https://...`) and test native `expo-secure-store` + `react-native-razorpay` flows.
- [ ] Schedule planned major upgrades for `next` (`14.2.35` -> `16.4.6`+) and `zod` (`3.25.76` -> `4.6.7`+) and resolve open product-policy items (web reset pages, `User.name` login uniqueness, `DIETITIAN` signup gating, guest AI policy).

---

## 14. Final Security Assessment

The combined Stage 4–5 and Priority 1–6 engineering effort successfully hardened the application codebase across **107 files**, achieving clean TypeScript compilation (web & mobile), clean ESLint, a passing production `npm run build` (57/57 static pages + dynamic API routes), and **37/37 passing offline security and adversarial test suites**.

However, **code hardening alone does not make a payment-handling system production-ready**. Because database schema constraints (`prisma/proposed_security_readiness.sql`), live external service credentials (Razorpay, Upstash, Resend/SendGrid), staging live-Razorpay E2E tests, and semver-major dependency CVEs (`next@14.2.35`, `zod@3.25.76`) remain pending external action or approval, NutriFlexs is **NOT yet ready for live real-money production** until the Go-live checklist in [PRODUCTION_SECURITY_READINESS.md](./PRODUCTION_SECURITY_READINESS.md) is completed.
