# NutriBooth Mobile Architecture

**Brand:** NutriBooth  
**Tagline:** Eat Smart. Live Strong.

## 1. Unified Navigation & Header

- **Bottom Tabs (`mobile/app/(tabs)/_layout.tsx`):** `Home | Kitchen | Track | Active`
- **Global Header (`mobile/src/components/ui/AppHeader.tsx`):**
  - Upper-left: `FuelPointsBadge` (real available balance via `/api/rewards?summary=balance`, opens `/rewards`)
  - Center: `NutriBoothLogo`
  - Upper-right: `ProfileAvatar` (opens `/profile`)
- **Legacy Deep-Link Compatibility:** `mobile/app/(order)/*` and `mobile/app/(track)/*` routes remain intact.

## 2. Three Primary Modules

1. **NutriBooth Kitchen (`mobile/app/(tabs)/kitchen.tsx` → `mobile/app/(order)/index.tsx`):**
   - Live `/api/products` catalogue, kiosk picker, cart (`cartStore`), Razorpay & wallet checkout, subscriptions, order tracking (`mobile/app/orders/[id].tsx`), and 1-tap reorder.
   - Order Tracker includes user-confirmed **"Confirm & Log to Track"** with portion multipliers (`0.5x`–`2x`) and duplicate prevention (`clientEventId` + local flag).
2. **NutriBooth Track (`mobile/app/(tabs)/track.tsx` → `mobile/app/(track)/index.tsx`):**
   - Daily calorie/macro tracking (`diaryStore`), 3,000+ offline SQLite food DB (`localFoodDb.ts`), offline pending meal queue (`offlineMealDb.ts` + `mealSyncService.ts`), water intake, AI photo scan, and contextual **Nutrition AI** (`/(track)/coach`).
3. **NutriBooth Active (`mobile/app/(tabs)/active.tsx` → `mobile/app/(track)/activity.tsx`):**
   - Android Health Connect integration (`healthSync.ts` + `useHealthSync.ts`), steps, active calories, workouts, permission management, and contextual **Fitness Coach** (`/(track)/coach`).

## 3. Design System (`mobile/src/theme/colors.ts`)

- Supports Light and Dark mode via `useThemeColors()`.
- Palette: Forest green (`#174A33`), Fresh green (`#A6D86E`), Background (`#F6F9F3`), Primary text (`#18251E`), Secondary text (`#718272`), Rewards gold (`#D4A43B`).
