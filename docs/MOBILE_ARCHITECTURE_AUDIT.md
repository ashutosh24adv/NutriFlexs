> Historical snapshot. For the December 2026 NutriBooth recheck, see QA-FIX-TRACKER.md in the repository root.

# NutriFlexs Android App — Codebase Discovery & Architecture Audit

> **Audit Scope & Rules:** Investigation-only audit of `mobile/`, `packages/shared/`, `app/api/mobile/*`, `lib/`, and `prisma/schema.prisma`. No application code, dependencies, database schemas, or environment configurations were modified.

---

## 1. Mobile App Technology Stack

- **Framework & Runtime:** **Expo SDK 58 (`~58.0.24`) + React Native (`0.88.1`) + React (`19.3.0`)** with **Expo Router (`~58.0.31`)** file-based routing, **New Architecture** (`"newArchEnabled": true` in [mobile/app.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/app.json#L9)), and **Hermes** (`hermesEnabled=true` in [mobile/android/gradle.properties](file:///Users/ashu/Desktop/NutriFlexs/mobile/android/gradle.properties#L47)).
- **Language:** **TypeScript (`^5.5.4`)** (`strict: true` in [mobile/tsconfig.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/tsconfig.json#L15)), paired with a prebuilt native Android Gradle project (`mobile/android/`).
- **Entry Point:** `"main": "expo-router/entry"` in [mobile/package.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/package.json#L4), rendering [mobile/app/_layout.tsx](file:///Users/ashu/Desktop/NutriFlexs/mobile/app/_layout.tsx) and [mobile/app/index.tsx](file:///Users/ashu/Desktop/NutriFlexs/mobile/app/index.tsx).
- **Build & Run Scripts ([mobile/package.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/package.json#L5-L11)):**
  - `npm start` → `expo start`
  - `npm run android` → `expo run:android`
  - `npm run ios` → `expo run:ios`
  - `npm run web` → `expo start --web`
  - `npm run typecheck` → `tsc --noEmit`
- **Android Build Configuration ([mobile/android/app/build.gradle](file:///Users/ashu/Desktop/NutriFlexs/mobile/android/app/build.gradle)):**
  - `applicationId 'com.nutriflexs.app'`, `minSdkVersion 26`, `versionCode 1`, `versionName "1.0.0"`.
  - `enableMinifyInReleaseBuilds = false` by default.
  - `usesCleartextTraffic: true` in [mobile/app.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/app.json#L32) and [AndroidManifest.xml](file:///Users/ashu/Desktop/NutriFlexs/mobile/android/app/src/main/AndroidManifest.xml#L28).
- **Android Permissions ([mobile/app.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/app.json#L33-L44) & [AndroidManifest.xml](file:///Users/ashu/Desktop/NutriFlexs/mobile/android/app/src/main/AndroidManifest.xml#L2-L19)):**
  - `INTERNET`, `CAMERA`, `POST_NOTIFICATIONS`, `VIBRATE`, `READ_EXTERNAL_STORAGE`/`WRITE_EXTERNAL_STORAGE` (`maxSdkVersion="32"`), `SYSTEM_ALERT_WINDOW`.
  - Health Connect: `READ_STEPS`, `READ_ACTIVE_CALORIES_BURNED`, `READ_TOTAL_CALORIES_BURNED`, `READ_HEART_RATE`, `READ_EXERCISE`, `READ_HYDRATION`, `READ_DISTANCE`, `WRITE_NUTRITION`, `WRITE_STEPS`, `WRITE_EXERCISE`.
- **Key Dependencies ([mobile/package.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/package.json#L12-L42)):**
  - Storage & Edge DB: `expo-secure-store` (`~58.0.3`), `@react-native-async-storage/async-storage` (`2.2.0`), `expo-sqlite` (`~58.0.18`).
  - Health Integrations: `react-native-health-connect` (`^4.1.3`), `react-native-health` (`^1.19.0`), custom Expo config plugin [withHealthConnectPermissionDelegate.js](file:///Users/ashu/Desktop/NutriFlexs/mobile/plugins/withHealthConnectPermissionDelegate.js).
  - Payments & Media: `react-native-razorpay` (`^3.0.0`), `expo-image-picker` (`~58.0.10`).
  - UI & Navigation: `@expo/vector-icons` (`^15.1.1`), `lucide-react-native` (`^1.72.0`), `react-native-svg` (`^15.16.1`), `react-native-safe-area-context` (`5.11.1`), `react-native-screens` (`~4.30.1`), `expo-constants`, `expo-linking`, `expo-status-bar`, `expo-dev-client`.

---

## 2. Complete Mobile Folder Structure

```text
mobile/
├── app/                              # Expo Router file-based screens & layouts
│   ├── _layout.tsx                   # Root SafeAreaView + StatusBar + Slot + init hooks
│   ├── index.tsx                     # Splash screen & cold-start auth/mode router
│   ├── welcome.tsx                   # Dual-mode gateway (Order Food vs Track Calories)
│   ├── cart.tsx                      # Cart & Razorpay/Wallet checkout screen
│   ├── wallet.tsx                    # NutriFlexs Wallet Razorpay top-up screen
│   ├── health-connections.tsx        # Health Connect / Apple Health permissions & sync
│   ├── orders/[id].tsx               # Order live tracker (currently client-side mock timer)
│   ├── auth/
│   │   ├── _authHelpers.ts           # SecureStore/AsyncStorage token helpers, BMR/TDEE math, fetch wrapper
│   │   ├── login.tsx                 # Email/phone + password login screen
│   │   ├── signup.tsx                # Account + body/diet baseline registration screen
│   │   ├── goal-target.tsx           # Target weight, timeline, and pace calibration
│   │   └── plan-ready.tsx            # Hold-to-personalize summary & goal sync
│   ├── (order)/
│   │   ├── _layout.tsx               # DualModeHeader + 4 bottom tabs (Home, Reorder, Orders, Profile)
│   │   ├── index.tsx                 # Food menu, filters, veg toggle, quick reorder strip
│   │   ├── reorder.tsx               # Past-order favorite items reorder screen
│   │   ├── orders.tsx                # Past & active orders list
│   │   ├── checkout.tsx              # Duplicate/embedded checkout screen inside (order)
│   │   └── profile.tsx               # Order-mode profile, wallet quick top-up, notification toggles
│   └── (track)/
│       ├── _layout.tsx               # DualModeHeader + 4 bottom tabs (Today, Activity, Trends, Profile)
│       ├── index.tsx                 # Today nutrition dashboard (budget, macros, diary, water, AI scan)
│       ├── activity.tsx              # Wearable telemetry, Health Connect sync, sync history
│       ├── trends.tsx                # 7-day stacked macro chart & adherence metrics
│       ├── coach.tsx                 # Hurdles/focus check-in & static FAQs (not in tab bar)
│       └── profile.tsx               # Track-mode profile, editable calorie/macro targets & baseline
├── src/
│   ├── components/
│   │   ├── common/DualModeHeader.tsx # Re-export shim to ../DualModeHeader
│   │   ├── health/
│   │   │   ├── MealDiarySection.tsx  # Health-folder diary component
│   │   │   └── WaterTracker.tsx      # Water intake widget (+250ml/+500ml)
│   │   ├── CalorieBudgetCard.tsx     # Daily calorie budget card
│   │   ├── DualModeHeader.tsx        # Top forest-green header, kiosk picker, Order/Track switcher
│   │   ├── FloatingCartBar.tsx       # Sticky bottom cart summary bar
│   │   ├── FolderTabs.tsx            # Folder-style tab component
│   │   ├── FoodCard.tsx              # Food item card
│   │   ├── HeaderBand.tsx            # Header band component
│   │   ├── KioskPickerModal.tsx      # Hardcoded 4-kiosk selector bottom sheet
│   │   ├── MacroBadge.tsx            # Macro pill badge
│   │   ├── MacroRings.tsx            # Circular macro progress rings
│   │   ├── MacroSummaryCard.tsx      # Macro summary card
│   │   ├── MealDiarySection.tsx      # Meal diary list grouped by slot
│   │   ├── MealLoggerModal.tsx       # 2,078-line food search, portion, tadka/ghee & quick-add modal
│   │   ├── MealScannerModal.tsx      # Camera/gallery AI meal scanner modal
│   │   ├── ProductCard.tsx           # Menu product card with add/qty controls
│   │   ├── QuickReorderStrip.tsx     # Horizontal strip of recently ordered items
│   │   ├── StackedBarChart.tsx       # 7-day SVG stacked macro bar chart
│   │   ├── WaterTracker.tsx          # Re-export shim to ./health/WaterTracker
│   │   └── index.ts                  # Component barrel exports
│   ├── config/api.ts                 # PROD_API_URL, LOCAL_LAN_URL, LOCAL_USB_URL, normalizeApiUrl, API_BASE_URL
│   ├── constants/config.ts           # CONFIG, RAZORPAY_KEY_ID, parseNetworkDiagnostic, showDiagnosticAlert
│   ├── data/
│   │   ├── indianFoodCatalog.json    # Bundled 3,000+ Indian & gym food dataset
│   │   └── indianFoodCatalog.ts      # Typed wrapper & in-memory scored searchLocalFoods()
│   ├── hooks/useHealthSync.ts        # Wrapper/duplicate of services/useHealthSync.ts
│   ├── services/
│   │   ├── apiClient.ts              # Unified fetch wrapper, Bearer token injection, 401 redirect
│   │   ├── healthSync.ts             # HealthKit & Health Connect bridge + /api/mobile/health-sync
│   │   ├── useHealthSync.ts          # React hook wrapping healthSyncService
│   │   ├── localFoodDb.ts            # expo-sqlite seeding & <2ms queryFoods() + logFoodItem()
│   │   ├── notifications.ts          # Notification channels, preferences, push token registration
│   │   └── walletService.ts          # Razorpay wallet top-up, coupon validation, wallet checkout
│   ├── shims/empty.js                # Empty module shim for optional/missing native packages
│   ├── store/
│   │   ├── authStore.ts              # Re-export shim to ./useAuthStore
│   │   ├── useAuthStore.ts           # Auth, token, profile, nutritionGoal singleton store
│   │   ├── cartStore.ts              # Cart & kiosk singleton store
│   │   ├── useCartStore.ts           # Re-export shim to ./cartStore
│   │   └── diaryStore.ts             # Daily meals & water singleton store
│   ├── stores/                       # Legacy re-export shims (authStore.ts, cartStore.ts, useCartStore.ts)
│   ├── theme/                        # colors.ts, typography.ts, spacing.ts, radii.ts, shadows.ts, index.ts
│   └── utils/date.ts                 # Local YYYY-MM-DD date utilities
├── plugins/withHealthConnectPermissionDelegate.js # Expo config plugin for MainActivity & Manifest
├── types/                            # Custom .d.ts overrides (react-native, expo-router, health, etc.)
├── android/                          # Native Android Gradle project
├── screenshots/                      # Archive & phone verification screenshots
├── app.json
├── metro.config.js
└── tsconfig.json
```

---

## 3. Important Files and Their Responsibilities

| File | Responsibility |
|---|---|
| [mobile/app/_layout.tsx](file:///Users/ashu/Desktop/NutriFlexs/mobile/app/_layout.tsx) | Root layout (`RootLayout`): mounts `<Slot />`, calls `registerForPushNotificationsAsync()` and `initLocalFoodDatabase()` on launch/auth change. |
| [mobile/app/index.tsx](file:///Users/ashu/Desktop/NutriFlexs/mobile/app/index.tsx) | Splash & routing gateway (`BrandIntroScreen`): awaits `authActions.hydrate()`, fires non-blocking `GET /api/mobile/auth/me`, routes to `/(order)`, `/(track)`, or `/welcome`. |
| [mobile/src/services/apiClient.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/services/apiClient.ts) | `apiRequest()` / `apiClient`: reads Bearer token via `getAuthToken()`, attaches `Authorization` header, handles `401` by clearing tokens and calling `router.replace('/welcome')`, and shows network error alerts. |
| [mobile/src/config/api.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/config/api.ts) | Resolves `API_BASE_URL` from `EXPO_PUBLIC_API_URL` (default `https://nutri-flexs.vercel.app`), auto-corrects `nutriflexs.vercel.app` → `nutri-flexs.vercel.app`, defines `LOCAL_LAN_URL` & `LOCAL_USB_URL`. |
| [mobile/src/store/useAuthStore.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/store/useAuthStore.ts) | Custom module-level singleton store managing `user`, `token`, `nutritionGoal`, `lastMode`, SecureStore/AsyncStorage hydration, `fetchMe()`, and `signOut()`. |
| [mobile/src/store/cartStore.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/store/cartStore.ts) | In-memory singleton store for cart `items`, `autoLogToDiary`, `kioskLocation`, `couponCode`, and `activeOrderId`. |
| [mobile/src/store/diaryStore.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/store/diaryStore.ts) | In-memory singleton store for `meals`, `waterMl`, `waterGoalMl`, and 7-day local history fallback. |
| [mobile/src/services/localFoodDb.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/services/localFoodDb.ts) | Seeds `nutriflex_foods_v1.db` (`expo-sqlite`) with 3,000+ foods from `indianFoodCatalog.json`, runs `queryFoods()`, and posts `logFoodItem()` to `/api/mobile/nutrition/food-log`. |
| [mobile/src/services/healthSync.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/services/healthSync.ts) | Integrates `react-native-health-connect` (Android) and `react-native-health` (iOS) and posts biometric summaries to `/api/mobile/health-sync`. |
| [mobile/src/services/walletService.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/services/walletService.ts) | Implements `createWalletOrder()`, `verifyWalletPayment()`, `executeRazorpayWalletRecharge()`, `validateCoupon()`, and `checkoutWithWallet()`. |
| [mobile/metro.config.js](file:///Users/ashu/Desktop/NutriFlexs/mobile/metro.config.js) | Configures monorepo `watchFolders`, resolves `@nutriflexs/shared` → `packages/shared/src`, deduplicates `react`/`react-native`, and shims missing packages to `src/shims/empty.js`. |

---

## 4. Screen-by-Screen Breakdown

| Screen (`mobile/app/...`) | Purpose | Main Components | APIs Called | Data Source | Navigation |
|---|---|---|---|---|---|
| `index.tsx` (`BrandIntroScreen`) | Animated splash & cold-start session check | `Animated` logo & tagline | `GET /api/mobile/auth/me` | `authActions.hydrate()` (SecureStore/AsyncStorage) + server refresh | `router.replace` → `/(order)`, `/(track)`, or `/welcome` |
| `welcome.tsx` (`WelcomeScreen`) | Mode selection gateway | Header pills + 2 visual cards ("Order Food", "Track Calories") | None | `useAuthStore` (`isAuthenticated`) | `router.replace('/(order)')`, `router.replace('/(track)')`, or `router.push('/auth/signup?redirect=track')` |
| `auth/login.tsx` (`LoginScreen`) | Email/phone + password sign-in | Inputs, password toggle, remember-me | `POST /api/mobile/auth/login` | User input + server response hydrated into `useAuthStore` | Redirects to `/(order)`, `/cart`, or `/(track)` |
| `auth/signup.tsx` (`SignupScreen`) | Account creation + body/diet baseline | Credentials + sex, DOB, height/weight unit toggles, workout/diet/goal selectors | `POST /api/mobile/auth/register` | User input + server response | Continues to `/auth/goal-target` (or target route) |
| `auth/goal-target.tsx` (`GoalTargetScreen`) | Target weight, timeline (30–180d), pace calibration | Unit toggle, timeline pills, pace cards, realism check | `PUT /api/mobile/nutrition/goals` | URL params + `useAuthStore.updateGoals` | Continues to `/auth/plan-ready` |
| `auth/plan-ready.tsx` (`PlanReadyScreen`) | Shows calibrated daily targets + 1.5s hold-to-personalize | Calorie/macro summary, rollover/notification switches, hold button | `PUT /api/mobile/nutrition/goals` | `useAuthStore` / `calculateDailyTargets()` | Routes to `/(track)`, `/(order)`, or `/cart` |
| `(order)/index.tsx` (`OrderHomeScreen`) | Food ordering menu & quick reorder | Search bar, `Pure Veg` switch, filter chips, `QuickReorderStrip`, `ProductCard`, `FloatingCartBar` | `GET /api/mobile/orders` (for Quick Reorder only) | **Hardcoded `MENU_ITEMS` (7 items)** + backend orders for reorder | `FloatingCartBar` → `/cart` |
| `(order)/reorder.tsx` (`ReorderScreen`) | Reorder items from past orders | Past favorite cards with 1-tap add | `GET /api/mobile/orders` (fallback `GET /api/orders`) | Backend orders parsed via `parseOrderItems()` | Adds to `cartStore` → `/cart` |
| `(order)/orders.tsx` (`OrdersScreen`) | Order history & status list | Pull-to-refresh list of past/active orders | `GET /api/mobile/orders` (fallback `GET /api/orders`) | Backend orders | Opens `/orders/[id]` |
| `orders/[id].tsx` (`OrderTrackerScreen`) | Live Express pickup countdown | SVG circular progress ring, 3-step status | **None** | **Mock 300s local timer** (`secondsRemaining = 252`) & hardcoded `"Cult.fit HSR"` | Back → `/(order)/orders` |
| `cart.tsx` & `(order)/checkout.tsx` | Cart summary, coupon, wallet toggle, Razorpay/wallet checkout | Item qty controls, `autoLogToDiary` switch, coupon input, Razorpay/simulated UPI sheet | `POST /api/mobile/coupons/validate`, `POST /api/mobile/orders`, `/verify`, `/wallet-checkout`, `POST /api/nutrition/logs`, fallback `/api/payments/verify` | `cartStore` + `useAuthStore.passBalance` | On success → `/orders/[id]` |
| `wallet.tsx` (`WalletScreen`) | NutriFlexs Wallet Razorpay recharge | Quick-amount pills (`200..2000`), custom input, Razorpay checkout | `POST /api/mobile/wallet/create-order`, `POST /api/mobile/wallet/verify` | `useAuthStore.passBalance` | Back or `/auth/login` if guest |
| `(track)/index.tsx` (`TrackTodayScreen`) | Daily calorie/macro/water/diary dashboard | `CalorieBudgetCard`, `MacroRings`, `WaterTracker`, `MealDiarySection`, `MealLoggerModal`, `MealScannerModal` | `GET /api/mobile/nutrition/summary`, `POST /api/mobile/nutrition/water`, `/food-log`, `/scan-meal` | Backend summary + `useHealthSync()` + `useDiaryStore()` | Opens modals or `/health-connections` |
| `(track)/activity.tsx` (`TrackActivityScreen`) | Wearable telemetry & Health Connect sync | Step/calorie/HR cards, wearable toggles, sync history | `GET/POST /api/mobile/health-sync` | Native `HealthConnect` / `HealthKit` via `useHealthSync` | Opens `/health-connections` or Play Store |
| `health-connections.tsx` (`HealthConnectionsScreen`) | Manage Health Connect / HealthKit permissions & sources | Connection status, detected source apps, data stream metrics, sync history | `GET/POST /api/mobile/health-sync` | `useHealthSync` | Back / device Health settings |
| `(track)/trends.tsx` (`TrackTrendsScreen`) | 7-day macro trends & adherence score | Timeframe pills, `StackedBarChart`, `MealLoggerModal` | `GET /api/mobile/nutrition/summary` | Backend `trends` array with `diaryStore.get7DayHistory()` fallback | Opens `MealLoggerModal` |
| `(track)/coach.tsx` (`TrackCoachScreen`) | Coaching check-in, FAQs, recovery suggestions | Hurdle/focus multi-select chips, FAQ accordion, recovery cards | **None** | **Static `COACH_FAQS`, `KIOSK_RECOVERY_ITEMS`, local state** | Adds recovery items or links to `(order)` |
| `(track)/profile.tsx` & `(order)/profile.tsx` | Account info, goal editor, body metrics, wallet & notifications | Inline editors for calories/macros/metrics/diet, wallet recharge, sign-out | `PUT /api/mobile/nutrition/goals`, wallet endpoints | `useAuthStore` + `useHealthSync` + `notifications.ts` | `/wallet`, `/health-connections`, `/auth/login`, `/welcome` |

---

## 5. Navigation Architecture

- **Expo Router File-Based Routing:**
  - Root `Stack`/`Slot` in [mobile/app/_layout.tsx](file:///Users/ashu/Desktop/NutriFlexs/mobile/app/_layout.tsx) renders full-screen routes (`index`, `welcome`, `auth/*`, `cart`, `wallet`, `health-connections`, `orders/[id]`) without tabs.
  - **Dual-Mode Route Groups:**
    - `/(order)` ([mobile/app/(order)/_layout.tsx](file:///Users/ashu/Desktop/NutriFlexs/mobile/app/(order)/_layout.tsx)) wraps `<Tabs>` with `DualModeHeader activeTab="order"`. Tabs: `index` (Home), `reorder`, `orders`, `profile`. (`checkout` is inside `(order)/` with no explicit `Tabs.Screen` config).
    - `/(track)` ([mobile/app/(track)/_layout.tsx](file:///Users/ashu/Desktop/NutriFlexs/mobile/app/(track)/_layout.tsx)) wraps `<Tabs>` with `DualModeHeader activeTab="track"`. Tabs: `index` (Today), `activity`, `trends`, `profile`. (`coach.tsx` lives inside `(track)/` without a tab entry).
  - **Mode Switching:** `DualModeHeader` provides the segmented pill toggle between **Order Food** (`/(order)`) and **Track Health** (`/(track)`), persisting `lastMode` via `authActions.setLastMode()`.

---

## 6. State Management Architecture

- **No external state library** (`zustand`, `redux`, `@tanstack/react-query` are **not** in `mobile/package.json`; comments referencing Zustand in `(track)/index.tsx` are outdated).
- **Pattern Used:** Custom module-level singleton objects + `Set<(s: State) => void>` listener registries + `useState`/`useEffect` subscription hooks:
  - `useAuthStore` ([mobile/src/store/useAuthStore.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/store/useAuthStore.ts)): Persists session snapshot to `AsyncStorage` (`nutriflex_session`, `nutriflex_user`, `nutriflex_nutrition_goal`, `last_active_mode`) and token to `expo-secure-store` + `AsyncStorage`.
  - `cartStore` ([mobile/src/store/cartStore.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/store/cartStore.ts)): Pure in-memory state (lost on app kill).
  - `diaryStore` ([mobile/src/store/diaryStore.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/store/diaryStore.ts)): Pure in-memory state hydrated from `GET /api/mobile/nutrition/summary` on screen mount.

---

## 7. API Integration Architecture

- **Base URL Configuration ([mobile/src/config/api.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/config/api.ts)):**
  - `API_BASE_URL` resolves `process.env.EXPO_PUBLIC_API_URL` or falls back to `'https://nutri-flexs.vercel.app'`.
  - `LOCAL_LAN_URL = 'http://10.91.111.142:3000'` and `LOCAL_USB_URL = 'http://localhost:3000'` are exported for dev fallbacks.
- **Unified Client vs Actual Usage:**
  - [mobile/src/services/apiClient.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/services/apiClient.ts) provides `apiClient.{get,post,put,delete,patch}`, auto-attaches `Authorization: Bearer <token>`, catches network/`UnknownHostException` errors with `Alert.alert`, and on `401` wipes tokens and calls `router.replace('/welcome')`.
  - **However, most screens bypass `apiClient.ts`:** `(track)/index.tsx`, `(track)/trends.tsx`, `WaterTracker.tsx`, `MealLoggerModal.tsx`, `MealScannerModal.tsx`, `localFoodDb.ts`, `walletService.ts`, `cart.tsx`, `(order)/checkout.tsx`, and `(order)/orders.tsx` call raw `fetch()` directly—often looping sequentially across `[API_BASE_URL, LOCAL_USB_URL, LOCAL_LAN_URL, 'http://localhost:3000']` and duplicating `getAuthToken()`.
- **Image Upload (`MealScannerModal.tsx` → `POST /api/mobile/scan-meal`):**
  - Uses `expo-image-picker` with `base64: true`. `compressMealPhoto()` downsamples via HTML `<canvas>` on web only; on native Android/iOS it passes the raw base64 string as JSON `{ imageBase64, mimeType, portionMultiplier }`.

---

## 8. Authentication Flow

1. **Login (`POST /api/mobile/auth/login`):** [app/api/mobile/auth/login/route.ts](file:///Users/ashu/Desktop/NutriFlexs/app/api/mobile/auth/login/route.ts) validates email/phone + password against `prisma.user` (`verifyPassword`), enforces IP+identifier rate limiting (5 attempts / 15 min), and encodes a `next-auth/jwt` token using `AUTH_SECRET`.
2. **Registration (`POST /api/mobile/auth/register`):** [app/api/mobile/auth/register/route.ts](file:///Users/ashu/Desktop/NutriFlexs/app/api/mobile/auth/register/route.ts) hashes password, creates `User` + initial `NutritionGoal` in a Prisma transaction, and returns `{ token, user, nutritionGoal }`.
3. **Token Persistence & Verification:** Mobile saves the JWT in `expo-secure-store` AND mirrors it into `AsyncStorage` (and `localStorage` on web). Subsequent `/api/mobile/*` requests send `Authorization: Bearer <token>`, verified server-side by `getMobileAuthUser()` in [lib/mobile-auth.ts](file:///Users/ashu/Desktop/NutriFlexs/lib/mobile-auth.ts).
4. **Session Refresh & Expiry:** On cold start (`app/index.tsx`), `GET /api/mobile/auth/me` refreshes user/goals in the background. There is **no refresh-token rotation endpoint**; a `401` signs the user out locally and routes to `/welcome`.

---

## 9. Backend and Database Relationship

Inspected [prisma/schema.prisma](file:///Users/ashu/Desktop/NutriFlexs/prisma/schema.prisma) and `app/api/mobile/*`:

- **Shared Database:** Both website and Android app read/write the **exact same Neon PostgreSQL database** via Prisma (`lib/prisma.ts`).
- **Models Used Indirectly by Mobile:**
  - `User`, `NutritionGoal`, `FoodLog`, `WaterLog`, `DailyHealthMetric`
  - `Order`, `OrderItem`, `Payment`, `Product`, `Outlet`, `Gym`, `Coupon`
- **Models Unused by Mobile (Website-Only Currently):**
  - `Cart`, `CartItem`, `SubscriptionPlan`, `Subscription`, `RewardAccount`, `RewardTransaction`, `RewardCatalogue`, `RewardRedemption`, `DietitianProfile`, `Consultation`, `AIConversation`, `AIMessage`, `BlogPost`, `SavedMeal`, `FavoriteFood`.
- **Parallel Route Tree:** Instead of reusing website `/api/*` endpoints directly, the backend exposes `/api/mobile/*` routes (`auth/*`, `orders/*`, `wallet/*`, `nutrition/*`, `scan-meal`, `health-sync`, `coupons/validate`, `notifications/register-token`). Some endpoints duplicate website logic (e.g., `/api/mobile/scan-meal` vs `/api/nutrition/analyze-image`, `/api/mobile/nutrition/food-log` vs `/api/nutrition/logs`).

---

## 10. Complete `packages/shared/` Breakdown

Configured in [packages/shared/package.json](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/package.json) as `@nutriflexs/shared` (`zod@^3.23.8`, zero browser/server dependencies).

| File Path | Purpose | Key Exports | Website Uses? | Mobile Uses? | Status |
|---|---|---|---|---|---|
| [src/index.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/index.ts) | Barrel entry | Re-exports `constants`, `types`, `schemas` | **No** | **No** | Unutilized |
| [src/constants/gst.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/constants/gst.ts) | India GST rules | `GST_RATES`, `DEFAULT_GST_RATE`, `calculateGst()` | **No** | **No** | Duplicated in checkout |
| [src/constants/pricing.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/constants/pricing.ts) | Bill & currency math | `CURRENCY`, `PICKUP_SLOTS`, `PRICING_RULES`, `calculateBill()`, `formatCurrency()` | **No** | **No** | Duplicated in `cart.tsx`/`checkout.tsx` |
| [src/constants/nutrients.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/constants/nutrients.ts) | BMR/TDEE & macro rules | `DEFAULT_NUTRITION_GOALS`, `ACTIVITY_LEVEL_MULTIPLIERS`, `FITNESS_GOALS`, `calculateBMR()`, `calculateDailyTargets()` | **No** | **No** | Duplicated in `_authHelpers.ts` & `lib/nutrition-baseline.ts` |
| [src/schemas/auth.schema.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/schemas/auth.schema.ts) | Auth Zod schemas | `registerSchema`, `loginSchema`, `refreshTokenSchema`, OTP/OAuth/staff schemas | **No** | **No** | Unutilized |
| [src/schemas/order.schema.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/schemas/order.schema.ts) | Order Zod schemas | `OrderStatusEnum`, `createOrderSchema`, `verifyPaymentSchema`, `validateCouponSchema` | **No** | **No** | Unutilized |
| [src/schemas/nutrition.schema.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/schemas/nutrition.schema.ts) | Nutrition Zod schemas | `MealTypeEnum`, `addFoodLogSchema`, `logWaterSchema`, `updateNutritionGoalSchema` | **No** | **No** | Unutilized |
| [src/schemas/health.schema.ts](file:///Users/ashu/Desktop/NutriFlexs/packages/shared/src/schemas/health.schema.ts) | Health Zod schemas | `HealthPlatformEnum`, `connectHealthSchema`, `syncHealthBatchSchema` | **No** | **No** | Unutilized |
| `src/types/{auth,order,nutrition,health}.ts` | Domain TS interfaces | `UserProfile`, `OrderDetail`, `LiveOrderStatus`, `DailyDiarySummary`, `HealthConnectionState` | **No** | **No** | Unutilized |

*Verified via `grep -rn "@nutriflexs/shared\|packages/shared"` across `app/`, `components/`, `lib/`, `services/`, `mobile/app/`, and `mobile/src/`: **0 imports**.*

---

## 11. Website vs Android Implementation Comparison

| Feature | Website (`app/`) | Android App (`mobile/`) | Alignment |
|---|---|---|---|
| Auth | NextAuth cookie session | JWT Bearer (`next-auth/jwt` via `/api/mobile/auth/*`) | Compatible (same `User` table & `AUTH_SECRET`) |
| Food Menu | Dynamic DB products & categories (`/api/products`, `/api/categories`) | Hardcoded 7-item `MENU_ITEMS` in `(order)/index.tsx` | **Diverged** |
| Gym/Kiosk Selection | DB gyms/outlets (`/api/gyms`) | Hardcoded 4-item `PARTNER_KIOSKS` in `KioskPickerModal.tsx` | **Diverged** |
| Cart | Server-synced `/api/cart` (`Cart`, `CartItem`) | Local in-memory `cartStore.ts` | **Diverged** |
| Checkout Math | Server pricing / `pricing.ts` | Client-side `Math.round(netFood * 0.05) + 15` | **Diverged** |
| Order Tracking | Backend `/api/orders/[id]/status` | Mock 300s countdown in `orders/[id].tsx` | **Diverged** |
| Nutrition Diary & Water | `/api/nutrition/*` | `/api/mobile/nutrition/*` + offline `expo-sqlite` search | Functional (parallel endpoints) |
| AI Meal Scan | `/api/nutrition/analyze-image` | `/api/mobile/scan-meal` | Functional (parallel endpoint) |
| Sugar, Rewards, Pass, Dietitians, AI Coach, Blog | Full pages & APIs | Missing (except static AI Coach tab & wallet balance display) | **Missing on Android** |

---

## 12. Feature Implementation Status

| Feature | Status | Evidence |
|---|---|---|
| Customer Authentication | **Fully Implemented** | `login.tsx`, `signup.tsx`, `index.tsx`, `useAuthStore.ts` |
| Onboarding & Goal Calibration | **Fully Implemented** | `signup.tsx`, `goal-target.tsx`, `plan-ready.tsx` → `/api/mobile/nutrition/goals` |
| Nutrition Tracking & 7-Day Trends | **Fully Implemented** | `(track)/index.tsx`, `(track)/trends.tsx` → `/api/mobile/nutrition/summary` |
| Food Diary & Offline Food Search | **Fully Implemented** | `MealLoggerModal.tsx` + `localFoodDb.ts` (`expo-sqlite`) + `/api/mobile/nutrition/food-log` |
| AI Meal Scanner | **Fully Implemented** | `MealScannerModal.tsx` → `/api/mobile/scan-meal` |
| Water Tracking | **Fully Implemented** | `WaterTracker.tsx` → `/api/mobile/nutrition/water` |
| Health Connect / Wearables | **Fully Implemented** | `(track)/activity.tsx`, `health-connections.tsx`, `healthSync.ts` |
| Order History & Reorder | **Fully Implemented** | `(order)/orders.tsx`, `(order)/reorder.tsx` → `/api/mobile/orders` |
| Razorpay & Wallet Payments | **Implemented (with validation mismatch)** | `cart.tsx`, `checkout.tsx`, `wallet.tsx` (`wallet.tsx` allows ₹10 min; server enforces ₹100–₹10,000) |
| Veg Mode | **Partially Implemented** | Local `pureVegOnly` switch in `(order)/index.tsx` filtering hardcoded items only |
| Cart | **Partially Implemented** | Local `cartStore.ts` only; not synced to `/api/cart` |
| Food Ordering Menu | **UI Only / Dummy Data** | Hardcoded 7 `MENU_ITEMS` in `(order)/index.tsx` |
| Gym / Outlet Selection | **UI Only / Dummy Data** | Hardcoded 4 `PARTNER_KIOSKS` in `KioskPickerModal.tsx` |
| Live Order Tracking | **UI Only / Dummy Data** | Mock 300s `setInterval` in `orders/[id].tsx` |
| AI Coach | **UI Only / Dummy Data** | Static `COACH_FAQS` & `KIOSK_RECOVERY_ITEMS` in `(track)/coach.tsx` |
| Push Notifications | **Implemented but Broken** | `expo-notifications` is missing from `mobile/package.json` & shimmed to `{}` in `metro.config.js` |
| Sugar Tracking, Rewards, NutriFlexs Pass Plans, Health Coaches, Blog | **Not Implemented** | No screens or API calls in `mobile/` |

---

## 13. Code Quality Observations

- **Duplicate Modules & Shims:** `src/store/` vs `src/stores/`, `components/DualModeHeader.tsx` vs `components/common/DualModeHeader.tsx`, `components/WaterTracker.tsx` vs `components/health/WaterTracker.tsx`, `hooks/useHealthSync.ts` vs `services/useHealthSync.ts`, and near-duplicate 1,500-line checkout screens (`cart.tsx` vs `(order)/checkout.tsx`).
- **Repeated API & Token Boilerplate:** Screens bypass `apiClient.ts`, each defining local `getAuthToken()` and 4-URL `fetch()` loops.
- **Oversized Monolithic Files:** `MealLoggerModal.tsx` (2,078 lines), `healthSync.ts` (1,890 lines), `(track)/profile.tsx` (1,832 lines), `cart.tsx` (1,546 lines), `(order)/checkout.tsx` (1,506 lines), `signup.tsx` (1,260 lines).
- **TypeScript Override Masking:** `mobile/tsconfig.json` maps `react-native`, `expo-router`, and `expo-status-bar` to custom `.d.ts` files in `mobile/types/`, masking real library type mismatches.

---

## 14. Security Observations

1. **Unauthenticated IDOR in `app/api/mobile/orders/route.ts` (lines 22–38, 91–97):** When `getMobileAuthUser(request)` returns `null`, `GET` falls back to `?userId=` or `?email=`, and `POST` falls back to `userInfo.email`. Any unauthenticated caller can read another user's order history.
2. **JWT Stored in Plaintext `AsyncStorage` & `localStorage`:** `_authHelpers.ts` (`saveSecureToken`) and `useAuthStore.ts` mirror JWTs into unencrypted `AsyncStorage` (`jwt_token`, `auth_token`, `token`, `nutriflex_token`) alongside `expo-secure-store`.
3. **Cleartext HTTP Allowed:** `usesCleartextTraffic: true` in [mobile/app.json](file:///Users/ashu/Desktop/NutriFlexs/mobile/app.json#L32) and [AndroidManifest.xml](file:///Users/ashu/Desktop/NutriFlexs/mobile/android/app/src/main/AndroidManifest.xml#L28).
4. **Release Build Signed with Debug Keystore:** [mobile/android/app/build.gradle](file:///Users/ashu/Desktop/NutriFlexs/mobile/android/app/build.gradle#L112-L115) configures `signingConfig signingConfigs.debug` on `release`.
5. **Hardcoded Dev IP & Test Razorpay Key Fallback:** `LOCAL_LAN_URL = 'http://10.91.111.142:3000'` in [mobile/src/config/api.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/config/api.ts#L11) and `'rzp_test_nutriflexs_demo'` in [mobile/src/constants/config.ts](file:///Users/ashu/Desktop/NutriFlexs/mobile/src/constants/config.ts#L16).

---

## 15. Performance Observations

- **Sequential 4-URL Fallback Loops:** Failed requests sequentially attempt `API_BASE_URL`, `LOCAL_USB_URL`, `LOCAL_LAN_URL`, and `http://localhost:3000`, multiplying latency on mobile networks.
- **Duplicate Mount Requests:** `DualModeHeader.tsx` and `(track)/index.tsx` both independently call `GET /api/mobile/nutrition/summary` on mount.
- **Large Bundled JSON:** `indianFoodCatalog.json` is bundled directly into JS and seeded into `expo-sqlite` on startup (`RootLayout`).
- **Native Photo Compression Gap:** `compressMealPhoto()` in `MealScannerModal.tsx` only resizes on web (`Platform.OS === 'web'`); native Android sends raw `expo-image-picker` base64 payloads without resizing.

---

## 16. Missing or Incomplete Functionality

- Backend-driven Menu (`/api/products`, `/api/categories`) and Gym/Kiosk selector (`/api/gyms`).
- Real-time order status polling (`/api/orders/[id]/status`) in `orders/[id].tsx`.
- Server-synced Cart (`/api/cart`) and Veg Mode preference (`/api/user/preference`).
- Missing modules: Sugar Tracking, Rewards (`/api/rewards`), NutriFlexs Pass subscriptions (`/api/subscriptions`), AI Coach (`/api/ai-coach/chat`), Health Coaches (`/api/dietitians`, `/api/consultations`), and Blog (`/api/blog`).
- Working `expo-notifications` dependency (currently shimmed to `{}`).

---

## 17. Recommended Development Priorities

1. **P0 — Security Fixes:** Remove unauthenticated `userId`/`email` fallbacks in `app/api/mobile/orders/route.ts`; stop writing JWTs to `AsyncStorage`; restrict `usesCleartextTraffic` to debug builds; configure real release signing in `build.gradle`.
2. **P1 — Networking & Shared Package Consolidation:** Route all mobile HTTP requests through `apiClient.ts` (single `API_BASE_URL`, no production `localhost`/`LAN` loops); adopt `@nutriflexs/shared` for `calculateBill`, `calculateBMR`, `calculateDailyTargets`, Zod schemas, and domain types.
3. **P2 — Replace Mock/Hardcoded Flows:** Wire `(order)/index.tsx` to `/api/products` & `/api/categories`, `KioskPickerModal.tsx` to `/api/gyms`, and `orders/[id].tsx` to `/api/orders/[id]/status`. Unify `cart.tsx` and `(order)/checkout.tsx`.
4. **P3 — Cleanup & Feature Parity:** Remove duplicate `src/stores/`, `components/common|health/`, and `hooks/useHealthSync.ts` shims; split >1,000-line modals/screens; implement Rewards, NutriFlexs Pass, AI Coach, Dietitians, and Sugar Tracking.

