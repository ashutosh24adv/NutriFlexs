# NutriFlexs Production Security Readiness Assessment

**Assessment Date:** 2026-11-30  
**Repository:** `O:\Nutriflex` (`nutriflexs` monorepo)  
**Companion Reports:** [SECURITY_AUDIT_REPORT.md](./SECURITY_AUDIT_REPORT.md) | [SECURITY_FIXES.md](./SECURITY_FIXES.md)

---

## 1. Executive Go / No-Go Verdict

> **VERDICT: NO-GO FOR LIVE REAL-MONEY PRODUCTION**
>
> NutriFlexs **must NOT accept live real-money traffic** until all **STOP-checkpoint approvals** and **external infrastructure/staging steps** below are completed:
> 1. Run read-only pre-migration duplicate diagnostics (`scripts/check-pre-migration-duplicates.ts`) and apply the approved database schema migration (`prisma/proposed_security_readiness.sql` + matching `prisma/schema.prisma` update).
> 2. Provision live/test-mode Razorpay credentials (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) and register the Razorpay Dashboard webhook URL (`/api/webhooks/razorpay`).
> 3. Configure distributed rate limiting (Upstash Redis REST free tier or Neon `RateLimitEntry` SQL table) and transactional email delivery (`RESEND_API_KEY` or `SENDGRID_API_KEY` + `EMAIL_FROM`).
> 4. Complete end-to-end staging verification against live Razorpay Test Mode (web orders, `/pass` subscriptions, mobile wallet top-up, paid consultations, webhooks) and harden mobile release builds.

**What IS Ready in Code Today:** All **107** remediated/added files compile cleanly (`tsc --noEmit` web & mobile = 0 errors), `npx next lint` passes (0 errors), `npm run build` succeeds (57/57 static pages + dynamic API routes), and **37/37 offline security & adversarial tests/suites** pass after the final edit.

---

## 2. Master Readiness Classification Table

Every security and operational readiness item is categorized strictly into one of the five required statuses: `VERIFIED`, `FIXED BUT NOT VERIFIED`, `REQUIRES DATABASE MIGRATION`, `REQUIRES EXTERNAL CONFIGURATION`, or `UNRESOLVED`.

| ID | Area / Control | Status | Summary & Primary Reference(s) |
|---|---|---|---|
| **R-01** | Next.js production build & font dependencies | `VERIFIED` | `@fontsource/inter` & `@fontsource/poppins` restored via `npm install --ignore-scripts`; `npm run build` passes (exit `0`, 57/57 static pages + dynamic routes). |
| **R-02** | TypeScript & ESLint static verification | `VERIFIED` | `tsc --noEmit` (web & `mobile/tsconfig.json`) = 0 errors; `npx next lint` = 0 errors (7 pre-existing UI warnings). |
| **R-03** | Auth, multi-portal RBAC, outlet lock & diet-plan IDOR controls | `VERIFIED` | `lib/auth.ts`, `lib/kitchen-auth.ts`, `app/api/orders/**`, `app/api/diet-plans/route.ts`, `services/dietitian.service.ts`; 12/12 tests pass in `scripts/test-security-auth-fixes.ts`. |
| **R-04** | Order pricing, coupon atomic limits, subscription & AI scan quotas | `VERIFIED` | `app/api/mobile/orders/**`, `services/{order,payment,subscription,subscription-entitlement}.service.ts`; 6/6 suites pass in `scripts/test-security-payment-fixes.ts`. |
| **R-05** | Input/bounds validation, error masking, headers, AI prompt sanitization & mobile JS token/HTTPS gates | `VERIFIED` | `lib/api-security.ts`, `next.config.mjs`, `services/ai-coach.service.ts`, nutrition/inventory routes, `mobile/src/**`; 7/7 suites pass in `scripts/test-security-api-mobile-fixes.ts`. |
| **R-06** | Adversarial invariants (signature mismatch, cross-order replay, underpayment, concurrent verify/wallet/reset, webhook replay/out-of-order, Upstash/memory rate limit, 5-role RBAC) | `VERIFIED` | 12/12 adversarial scenarios pass in `scripts/test-security-adversarial-readiness.ts` using isolated in-memory mocks. |
| **R-07** | Disabled legacy diagnostic endpoint (`dev/test-entitlements`) | `VERIFIED` | `app/api/dev/test-entitlements/route.ts` returns HTTP `410` on `GET` and `POST`; verified offline in `test-security-api-mobile-fixes.ts` & `test-security-payment-fixes.ts`. |
| **R-08** | Live Razorpay REST client (`lib/razorpay.ts`) & removal of `demo_sig_valid` | `FIXED BUT NOT VERIFIED` | Live REST API implemented & fail-closed offline-verified; requires live Razorpay Test Mode API key testing. |
| **R-09** | Razorpay webhook handler (`POST /api/webhooks/razorpay`) | `FIXED BUT NOT VERIFIED` | HMAC verification, `payment.captured`, `payment.failed`, `refund.processed` verified offline; needs live Razorpay webhook delivery test in staging. |
| **R-10** | Web Checkout UI flows (`/pass`, `/checkout`, `/orders/[id]`, `/dietitians/[id]`, `/consultations`) | `FIXED BUT NOT VERIFIED` | Wired to `checkout.razorpay.com/v1/checkout.js` and `/api/*/verify`; compiles cleanly in `npm run build`, needs live browser E2E against Razorpay Test Mode. |
| **R-11** | Consultation payment enforcement (`POST /api/consultations`, `POST /api/consultations/verify`) | `FIXED BUT NOT VERIFIED` | Paid bookings stay `PENDING` (or debit wallet atomically) until `/api/consultations/verify`; verified offline, needs live staging Neon + Razorpay E2E. |
| **R-12** | Mobile Checkout, Wallet Top-Up & Forgot Password UI (`mobile/app/(order)/checkout.tsx`, `cart.tsx`, `wallet.tsx`, `login.tsx`) | `FIXED BUT NOT VERIFIED` | `demo_sig_valid` removed, verified on `/api/mobile/orders/verify` and `/api/auth/forgot-password`; `mobile/tsconfig.json` passes, needs native Expo dev-client/release runtime test. |
| **R-13** | Payment & Consultation unique constraints (`Payment.razorpayOrderId`, `Payment.razorpayPaymentId`, `Consultation` cols & confirmed-slot index) | `REQUIRES DATABASE MIGRATION` | Defined in `prisma/proposed_security_readiness.sql` (§1, §5); pre-flight duplicate check in `scripts/check-pre-migration-duplicates.ts`. |
| **R-14** | Wallet integrity constraints & ledger (`Order.walletUsed`, `User.passBalance >= 0`, `WalletTransaction`) | `REQUIRES DATABASE MIGRATION` | Defined in `prisma/proposed_security_readiness.sql` (§2, §3); closes DB-level replay/negative balance window (`H-4`). |
| **R-15** | Persistent `WebhookEvent` deduplication table | `REQUIRES DATABASE MIGRATION` | Defined in `prisma/proposed_security_readiness.sql` (§4); currently falls back to in-memory set if table is absent. |
| **R-16** | Server-side JWT revocation (`User.tokenVersion`, `User.isActive`) | `REQUIRES DATABASE MIGRATION` | Non-breaking hooks already in `lib/auth.ts`, `lib/mobile-auth.ts`, `app/api/mobile/auth/{login,register}`; requires `User` column DDL (`§6`). |
| **R-17** | Persistent `PasswordResetToken` & optional `RateLimitEntry` SQL tables | `REQUIRES DATABASE MIGRATION` | Defined in `prisma/proposed_security_readiness.sql` (§7, §8); `lib/password-reset.ts` falls back to `Map` until migrated. |
| **R-18** | Live Razorpay secrets & Dashboard webhook registration | `REQUIRES EXTERNAL CONFIGURATION` | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `EXPO_PUBLIC_RAZORPAY_KEY_ID`, and Dashboard webhook endpoint. |
| **R-19** | Distributed rate-limit backend (`UPSTASH_REDIS_REST_*` or Neon `RateLimitEntry`) | `REQUIRES EXTERNAL CONFIGURATION` | `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or Postgres fallback); currently falls back to `backend: "memory"`. |
| **R-20** | Outbound email provider (`RESEND_API_KEY` or `SENDGRID_API_KEY` + `EMAIL_FROM`) | `REQUIRES EXTERNAL CONFIGURATION` | Required by `lib/email.ts` to deliver password reset emails in staging/production. |
| **R-21** | Production auth/staff secrets (`NEXTAUTH_SECRET`, `STAFF_CODE_SECRET`) | `REQUIRES EXTERNAL CONFIGURATION` | Required in hosting env; `lib/staff-access-codes.ts` and `lib/mobile-auth.ts` fail closed in production if missing. |
| **R-22** | Mobile release transport & Android manifest flags (`EXPO_PUBLIC_API_URL`, `usesCleartextTraffic`, `allowBackup`) | `REQUIRES EXTERNAL CONFIGURATION` | Set `EXPO_PUBLIC_API_URL=https://...` and disable `usesCleartextTraffic` / `allowBackup` in release Android build config. |
| **R-23** | Semver-major upstream CVEs (`next@14.2.35`, `zod@3.25.76` + 22 transitive/dev vulns) | `UNRESOLVED` | `npm audit` reports **24** vulnerabilities (1 critical `next` -> `16.4.6`, 8 high incl. `zod` -> `4.6.7`, 15 moderate). |
| **R-24** | Non-unique `User.name` login collision (`lib/auth.ts`) | `UNRESOLVED` | Requires customer data audit (`scripts/check-pre-migration-duplicates.ts` §5) & product decision before disabling name login. |
| **R-25** | `DIETITIAN` self-registration without access code (`app/api/auth/register/route.ts`) | `UNRESOLVED` | Product UX decision pending (diet plan authoring is already gated on `isVerified && APPROVED`). |
| **R-26** | Unauthenticated guest access to Gemini AI endpoints (`ai-coach/chat`, `analyze-image`) | `UNRESOLVED` | Kept open per product policy; mitigated by distributed IP rate limits once Upstash/DB is enabled. |
| **R-27** | Missing web `/forgot-password` and `/reset-password` UI pages | `UNRESOLVED` | Backend APIs and mobile reset trigger are complete; dedicated web UI pages are not yet built. |

---

## 3. Detailed Classification Breakdown

### 3.1 `VERIFIED`
The following controls and checks are implemented and **verified post-final edit**:
- **Build & Static Integrity:** `npm install --ignore-scripts` (exit `0`), `npm run build` (exit `0`, Prisma Client `v5.22.0` + 57/57 static pages + dynamic API routes), `.\node_modules\.bin\tsc.cmd --noEmit` (exit `0`, 0 errors), `.\node_modules\.bin\tsc.cmd --noEmit -p mobile/tsconfig.json` (exit `0`, 0 errors), and `npx next lint` (exit `0`, 0 errors, 7 pre-existing UI warnings).
- **Offline Security & Adversarial Regression Suites (37/37 PASS):**
  - `scripts/test-security-auth-fixes.ts`: **12/12 PASS** (exit `0`).
  - `scripts/test-security-payment-fixes.ts`: **6/6 suites PASS** (exit `0`, using real HMAC-SHA256 signatures and `setRazorpayClientForTest`).
  - `scripts/test-security-api-mobile-fixes.ts`: **7/7 suites PASS** (exit `0`).
  - `scripts/test-security-adversarial-readiness.ts`: **12/12 scenarios PASS** (exit `0`) verifying:
    1. HMAC signature mismatch rejection across orders, wallet, consultations, and webhooks.
    2. Cross-order signature replay rejection.
    3. Underpayment / tampered amount rejection in verify and webhooks.
    4. Concurrent `Promise.all` payment verification single-execution atomicity.
    5. Duplicate `payment.captured` webhook replay + late `payment.failed` not downgrading `PAID`.
    6. Concurrent `Promise.all` wallet top-up credits & transaction rollback safety.
    7. Concurrent `Promise.all` wallet redemption negative-balance guard.
    8. Unpaid consultation booking (`PENDING` creation, blocked `CONFIRMED`/`COMPLETED`, `/api/consultations/verify` enforcement).
    9. JWT revocation helpers (`isSessionRevoked`, `isMobileTokenRevoked`, JWE rejection) on `tokenVersion` mismatch and `isActive: false`.
    10. Password reset token concurrent `Promise.all` reuse prevention, expiry, and prior-token invalidation.
    11. Distributed rate-limit Upstash REST pipeline mock, memory fallback, and `clientIp:identifier` DoS isolation.
    12. Authorization boundaries across `CUSTOMER`, `ADMIN`, `KITCHEN`, `TRAINER`, and `DIETITIAN`.

### 3.2 `FIXED BUT NOT VERIFIED`
Code changes are complete, compiled, and offline-tested, **but have NOT been exercised against live external services or native device runtimes**:
- **Live Razorpay REST Client (`lib/razorpay.ts`):** Authenticated `fetch` calls to `https://api.razorpay.com/v1/orders`, `/v1/payments/:id`, and `/v1/payments/:id/refund` have not run against live Razorpay Test Mode servers.
- **Webhook Reconciliation (`app/api/webhooks/razorpay/route.ts`):** Must be tested with real signed Razorpay Test Mode webhook deliveries in staging across `ORDER`, `SUBSCRIPTION`, `WALLET_TOPUP`, and `CONSULTATION`.
- **Web Razorpay Checkout Flows (`app/(marketing)/pass/page.tsx`, `app/(customer)/checkout/page.tsx`, `app/(customer)/orders/[id]/page.tsx`, `app/(marketing)/dietitians/[id]/page.tsx`, `app/(customer)/consultations/page.tsx`):** Browser interaction with `checkout.razorpay.com/v1/checkout.js` and end-to-end callback verification must be tested in staging.
- **Mobile Checkout, Wallet & Reset Flows (`mobile/app/(order)/checkout.tsx`, `mobile/app/cart.tsx`, `mobile/app/wallet.tsx`, `mobile/app/auth/login.tsx`):** Must be smoke-tested in an Expo Development Build / release APK/IPA to verify `react-native-razorpay`, `expo-secure-store`, and `POST /api/auth/forgot-password` against a staging HTTPS API.

### 3.3 `REQUIRES DATABASE MIGRATION`
**Why STOP Applies:** Applying DDL against Neon PostgreSQL or altering `prisma/schema.prisma` (`db push` / `migrate deploy`) without first auditing existing rows could fail on duplicate constraints or cause schema drift (note: `SubscriptionPayment` and `SubscriptionAuditLog` were previously pushed without migration history files). Production DB mutations are therefore gated behind explicit operator approval.

1. **Mandatory Pre-Migration Read-Only Duplicate Check (`scripts/check-pre-migration-duplicates.ts`):**
   - Run `npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/check-pre-migration-duplicates.ts` against staging/production `DATABASE_URL` before applying any DDL.
   - Verifies zero blocking anomalies across:
     - Duplicate non-null `Payment.razorpayOrderId`
     - Duplicate non-null `Payment.razorpayPaymentId`
     - Duplicate `WALLET_TOPUP` entries in `SubscriptionAuditLog`
     - Negative `User.passBalance` rows (`< 0`)
     - Duplicate `CONFIRMED` `Consultation` slots (`dietitianId + scheduledDate + timeSlot`)
     - Advisory duplicate `User.name` groups (case-insensitive, trimmed)
2. **Prepared Migration DDL (`prisma/proposed_security_readiness.sql`):**
   - **§1 `Payment` Uniqueness:** Unique indexes `Payment_razorpayOrderId_key` and `Payment_razorpayPaymentId_key` (allows multiple `NULL`s, blocks non-null replay).
   - **§2 `Order.walletUsed` & Non-Negative Balance CHECKs:** Adds `Order.walletUsed` (`DOUBLE PRECISION NOT NULL DEFAULT 0`), `Order_walletUsed_non_negative`, and `User_passBalance_non_negative` (`CHECK ("passBalance" >= 0)`).
   - **§3 `WalletTransaction` Double-Entry Ledger:** Creates `WalletTransactionType` enum (`TOPUP`, `ORDER_DEBIT`, `CONSULTATION_DEBIT`, `REFUND`, `ADJUSTMENT`, `REVERSAL`) and `WalletTransaction` table with `idempotencyKey` `@unique` and `balanceAfter >= 0` CHECK.
   - **§4 `WebhookEvent` Ledger:** Creates `WebhookEvent` table with `eventId` `@unique` for cross-instance webhook idempotency.
   - **§5 `Consultation` Razorpay Columns & Confirmed-Slot Index:** Adds `razorpayOrderId` (`@unique`), `razorpayPaymentId` (`@unique`), `razorpaySignature`, and partial unique index `Consultation_confirmed_slot_unique_idx` (`WHERE "status" = 'CONFIRMED'`).
   - **§6 `User.tokenVersion` & `User.isActive`:** Adds `tokenVersion INTEGER NOT NULL DEFAULT 0` and `isActive BOOLEAN NOT NULL DEFAULT true` to activate cross-platform session revocation (after which `prisma/schema.prisma`, `lib/auth.ts`, `lib/mobile-auth.ts`, and `lib/password-reset.ts` can select/increment those columns).
   - **§7 `PasswordResetToken` Table:** Persistent hashed-at-rest (`tokenHash @unique`), single-use (`usedAt`), expiring (`expiresAt`) reset token storage replacing the process-local `Map` fallback.
   - **§8 `RateLimitEntry` Table (Optional):** Postgres-backed distributed rate-limit table for environments that prefer Neon SQL over Upstash Redis.

### 3.4 `REQUIRES EXTERNAL CONFIGURATION`
1. **Razorpay Live / Test Credentials & Dashboard Webhook:**
   - Server env: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (must not be demo/placeholder strings).
   - Client env: `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `EXPO_PUBLIC_RAZORPAY_KEY_ID`.
   - Razorpay Dashboard: Register webhook endpoint `https://<production-domain>/api/webhooks/razorpay` subscribed to `payment.captured`, `payment.failed`, and `refund.processed` using the same `RAZORPAY_WEBHOOK_SECRET`.
2. **Distributed Rate Limiting (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` or Neon `RateLimitEntry`):**
   - Required so brute-force, coupon-guessing, AI-quota, and password-reset rate limits persist across Vercel serverless instances.
3. **Outbound Email Provider (`RESEND_API_KEY` or `SENDGRID_API_KEY` + `EMAIL_FROM`):**
   - Required by `lib/email.ts` (`NODE_ENV !== "test"`); also set `NEXT_PUBLIC_APP_URL` / `NEXTAUTH_URL` so password reset links point to the canonical `https://` origin.
4. **Auth & Staff Secrets:**
   - Set strong cryptographic `NEXTAUTH_SECRET` (and/or `AUTH_SECRET`) and `STAFF_CODE_SECRET` in production hosting (never commit `.env` values).
5. **Mobile Release Transport & Android Manifest Hardening:**
   - Build release mobile binaries with `EXPO_PUBLIC_API_URL=https://<production-domain>`.
   - Update `mobile/app.json` and `mobile/android/app/src/main/AndroidManifest.xml` release variants to set `android:usesCleartextTraffic="false"` and `android:allowBackup="false"`.

### 3.5 `UNRESOLVED`
1. **Upstream Semver-Major CVEs (`npm audit` = 24 Vulnerabilities):**
   - `1` Critical (`next@14.2.35` -> requires major upgrade to `next@16.4.6`), `8` High (`zod@3.25.76` -> major `zod@4.6.7`, `postcss` via `next`, `eslint-config-next`, `@next/eslint-plugin-next`, `glob`, `@xmldom/xmldom` via `react-native-health`, `brace-expansion`, `source-map-js`), `15` Moderate (`@expo/*`, `@typescript-eslint/*`, `expo`, `minimatch`, `postcss-selector-parser`, `react-native-health`, `uuid`, `xcode`).
   - *Action:* Plan a dedicated Next.js 16 + Zod 4 upgrade branch with full regression testing before production scale.
2. **Non-Unique `User.name` Login Collision (`lib/auth.ts`):**
   - `authorize()` matches non-email logins against `User.name` (case-insensitive), which is non-unique in `prisma/schema.prisma`.
   - *Action:* Run `check-pre-migration-duplicates.ts` §5, resolve duplicate display names or disable `User.name` login in favor of unique `email`/`phone`.
3. **`DIETITIAN` Self-Registration Policy (`app/api/auth/register/route.ts`):**
   - Unverified `DIETITIAN` accounts can still self-register without an invite/access code (though `saveDietPlan` now blocks them until `isVerified && APPROVED`). Decide whether to require an admin-issued access code for `DIETITIAN` registration.
4. **Guest AI Policy (`app/api/ai-coach/chat/route.ts`, `app/api/nutrition/analyze-image/route.ts`):**
   - Anonymous guest calls to Gemini AI remain enabled per product policy (bounded by guest IP rate limits of 10/5m and 5/15m). Decide whether to enforce Turnstile/CAPTCHA or require sign-in if Gemini spend spikes.
5. **Missing Web `/forgot-password` and `/reset-password` UI Pages:**
   - API endpoints (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`) and `mobile/app/auth/login.tsx` are implemented, and `lib/email.ts` generates `${baseUrl}/reset-password?token=...`, but the Next.js web App Router does not yet have `/forgot-password` or `/reset-password` pages.

---

## 4. Cost & Provider Alternative Analysis (External Infrastructure)

### 4.1 Distributed Rate Limiting Options

| Option | Pricing / Free Tier | Latency & Integration | Pros / Cons |
|---|---|---|---|
| **Upstash Redis REST (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`)** *(Recommended)* | **Free tier:** `500,000` commands/month (`$0/mo`); **Pay-as-you-go / Pro:** starts around `$0.20 per 100k` requests or fixed plans from `~$10/mo` | Already wired in `lib/rate-limit.ts` via native `fetch` `INCR`+`EXPIRE` pipeline (2s timeout, zero extra npm packages). | Fast edge/serverless HTTP (~5–20ms), automatic TTL expiry, zero DB load, no connection pooling issues. |
| **Neon Postgres `RateLimitEntry` SQL Table (`prisma/proposed_security_readiness.sql` §8)** | **$0 incremental platform cost** (uses existing Neon database compute/storage) | Requires wiring `checkDistributedRateLimit` to an atomic `INSERT ... ON CONFLICT DO UPDATE` SQL query and periodic cleanup of expired `resetAt` rows. | Zero new vendor account needed; slightly higher latency and adds write load to primary Postgres under DDoS/burst traffic. |
| **Process-Local Memory Fallback (Current Default)** | **$0** | Active automatically when Upstash env vars are unset (`backend: "memory"`). | **Not suitable for multi-instance production** (resets on cold starts and does not share counters across Vercel lambdas). |

### 4.2 Outbound Email Provider Options (Password Reset & Transactional Security Mail)

| Option | Pricing / Free Tier | Integration Status (`lib/email.ts`) | Pros / Cons |
|---|---|---|---|
| **Resend (`RESEND_API_KEY` + `EMAIL_FROM`)** *(Recommended)* | **Free tier:** `3,000 emails/month` (`100 emails/day`, `$0/mo`); **Pro:** `$20/mo` for `50,000 emails/month` | Already implemented via native `fetch("https://api.resend.com/emails")` with 5s timeout. | Zero extra npm dependencies, serverless-friendly HTTPS API, modern DKIM/SPF dashboard, generous free tier for early auth traffic. |
| **SendGrid (`SENDGRID_API_KEY` + `EMAIL_FROM`)** | **Paid plans:** Essentials starts around `~$19.95/mo` (legacy free 100/day tier retired for new accounts) | Already implemented via native `fetch("https://api.sendgrid.com/v3/mail/send")`. | Enterprise deliverability and analytics, but no ongoing free tier for new signups. |
| **Existing SMTP Relay (e.g., Google Workspace / SES SMTP)** | `$0` if already paying for Workspace or AWS SES (`~$0.10 / 1,000 emails`) | Not wired in `lib/email.ts` (would require adding `nodemailer`). | Raw TCP SMTP adds cold-start/connection overhead in serverless functions compared to HTTP APIs. |

---

## 5. Explicit STOP-Checkpoint Approval Checklist

Before transitioning NutriFlexs to live production, the engineering/product owner must explicitly review and sign off on each STOP checkpoint below:

- [ ] **STOP-1 — Database Pre-Migration Audit:** Execute `npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/check-pre-migration-duplicates.ts` on staging and production Neon branches; confirm `0` blocking duplicates/negative balances.
- [ ] **STOP-2 — Schema & DDL Approval:** Approve `prisma/proposed_security_readiness.sql` and corresponding `prisma/schema.prisma` updates; apply to staging first, then production.
- [ ] **STOP-3 — Post-Migration Session Revocation Activation:** Once `User.tokenVersion` and `User.isActive` are migrated, update `lib/auth.ts`, `lib/mobile-auth.ts`, and `lib/password-reset.ts` to select `tokenVersion`/`isActive` and increment `tokenVersion` on password reset and admin deactivation.
- [ ] **STOP-4 — External Secret Provisioning:** Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`, `EXPO_PUBLIC_RAZORPAY_KEY_ID`, `UPSTASH_REDIS_REST_*` (or confirm `RateLimitEntry` SQL), `RESEND_API_KEY`/`SENDGRID_API_KEY` + `EMAIL_FROM`, `NEXTAUTH_SECRET`, and `STAFF_CODE_SECRET` in Vercel/EAS.
- [ ] **STOP-5 — Staging Live Razorpay Test-Mode E2E Sign-Off:** Verify web order checkout, `/pass` subscription, consultation booking + `/api/consultations/verify`, mobile wallet top-up + order verify, and `/api/webhooks/razorpay` (`payment.captured`, `payment.failed`, `refund.processed`) end-to-end against Razorpay Test Mode before switching keys to Live Mode (`rzp_live_*`).
- [ ] **STOP-6 — Mobile Release Hardening & Build:** Set `EXPO_PUBLIC_API_URL=https://...`, enforce `usesCleartextTraffic="false"` and `allowBackup="false"` in release Android config, and smoke-test release builds on Android/iOS.
- [ ] **STOP-7 — Product & Dependency Decisions:** Approve plan/timeline for `next@16` + `zod@4` upgrades (`npm audit` 24 vulns), `User.name` login deprecation, `DIETITIAN` invite-code policy, guest AI access policy, and web `/forgot-password` + `/reset-password` UI pages.
