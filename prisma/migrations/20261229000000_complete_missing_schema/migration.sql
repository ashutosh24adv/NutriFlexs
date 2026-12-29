-- CreateEnum
CREATE TYPE "SubscriptionPlanType" AS ENUM ('FOOD_PASS', 'NUTRITION_PASS', 'ALL_ACCESS_PASS', 'LEGACY');

-- CreateEnum
CREATE TYPE "KitchenMovementType" AS ENUM ('STOCK_RECEIVED', 'ORDER_RESERVED', 'ORDER_CONSUMED', 'RESERVATION_RELEASED', 'WASTAGE', 'MANUAL_ADJUSTMENT', 'RETURN');

-- CreateEnum
CREATE TYPE "ContactStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'RESOLVED');

-- CreateEnum
CREATE TYPE "RewardTransactionType" AS ENUM ('EARNED', 'REDEEMED', 'REVERSED', 'ADJUSTED');

-- CreateEnum
CREATE TYPE "RewardActivityType" AS ENUM ('DAILY_CHECK_IN', 'MEAL_LOGGING', 'WATER_GOAL', 'FOOD_PURCHASE');

-- CreateEnum
CREATE TYPE "RewardRedemptionStatus" AS ENUM ('ACTIVE', 'USED', 'EXPIRED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'CONFIRMED';

-- AlterEnum
ALTER TYPE "SubscriptionStatus" ADD VALUE 'UPGRADED';

-- AlterTable
ALTER TABLE "Coupon" ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "DietitianProfile" ALTER COLUMN "languages" DROP DEFAULT,
ALTER COLUMN "specializations" DROP DEFAULT;

-- AlterTable
ALTER TABLE "FoodItem" ADD COLUMN     "addedSugar" DOUBLE PRECISION,
ADD COLUMN     "brand" TEXT,
ADD COLUMN     "cuisine" TEXT,
ADD COLUMN     "dataSource" TEXT DEFAULT 'ICMR-NIN / IFCT',
ADD COLUMN     "fiber" DOUBLE PRECISION DEFAULT 0,
ADD COLUMN     "hasVariants" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isVerified" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "saturatedFat" DOUBLE PRECISION DEFAULT 0,
ADD COLUMN     "servingUnits" JSONB,
ADD COLUMN     "sodium" DOUBLE PRECISION DEFAULT 0,
ADD COLUMN     "sourceId" TEXT,
ADD COLUMN     "subCategory" TEXT,
ADD COLUMN     "sugar" DOUBLE PRECISION DEFAULT 0,
ADD COLUMN     "totalSugar" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "FoodLog" ADD COLUMN     "addedSugar" DOUBLE PRECISION,
ADD COLUMN     "foodVariantId" TEXT,
ADD COLUMN     "gramsCalculated" DOUBLE PRECISION,
ADD COLUMN     "hasSugarData" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "servingUnitSnapshot" TEXT,
ADD COLUMN     "totalSugar" DOUBLE PRECISION,
ADD COLUMN     "variantNameSnapshot" TEXT;

-- AlterTable
ALTER TABLE "InventoryItem" ADD COLUMN     "batchNumber" TEXT,
ADD COLUMN     "category" TEXT DEFAULT 'General',
ADD COLUMN     "expiryDate" TIMESTAMP(3),
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxStockThreshold" DOUBLE PRECISION,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "purchasePricePerUnit" DOUBLE PRECISION DEFAULT 0,
ADD COLUMN     "reservedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "storageLocation" TEXT DEFAULT 'Main Storage',
ADD COLUMN     "supplier" TEXT;

-- AlterTable
ALTER TABLE "NutritionGoal" ADD COLUMN     "accomplishments" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "addedSugarTarget" DOUBLE PRECISION DEFAULT 25,
ADD COLUMN     "barriers" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "calorieRollover" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "calorieTarget" INTEGER,
ADD COLUMN     "carbsTarget" DOUBLE PRECISION,
ADD COLUMN     "dateOfBirth" TIMESTAMP(3),
ADD COLUMN     "desiredTargetWeightKg" DOUBLE PRECISION,
ADD COLUMN     "dietPreference" TEXT,
ADD COLUMN     "dietitianConsulted" TEXT,
ADD COLUMN     "fatsTarget" DOUBLE PRECISION,
ADD COLUMN     "goalDays" INTEGER,
ADD COLUMN     "goalPace" TEXT,
ADD COLUMN     "heightCm" DOUBLE PRECISION,
ADD COLUMN     "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "primaryGoal" TEXT,
ADD COLUMN     "proteinTarget" DOUBLE PRECISION,
ADD COLUMN     "sex" TEXT,
ADD COLUMN     "sugarTarget" DOUBLE PRECISION DEFAULT 35,
ADD COLUMN     "waterGoalMl" INTEGER DEFAULT 3000,
ADD COLUMN     "weightKg" DOUBLE PRECISION,
ADD COLUMN     "workoutFrequency" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "addedSugar" DOUBLE PRECISION,
ADD COLUMN     "totalSugar" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "ProductIngredient" ADD COLUMN     "isOptional" BOOLEAN DEFAULT false,
ADD COLUMN     "prepNotes" TEXT,
ADD COLUMN     "quantityRequired" DOUBLE PRECISION DEFAULT 1,
ADD COLUMN     "unit" TEXT DEFAULT 'g';

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "aiScansUsed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "autoRenew" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "billingPeriod" TEXT NOT NULL DEFAULT 'MONTHLY',
ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "upgradedToId" TEXT,
ALTER COLUMN "remainingCredits" SET DEFAULT 0;

-- AlterTable
ALTER TABLE "SubscriptionPlan" ADD COLUMN     "aiScanAllowance" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "annualPrice" DOUBLE PRECISION,
ADD COLUMN     "badgeText" TEXT,
ADD COLUMN     "displayOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "flaggedForReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "foodDiscountPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "hasAdvancedInsights" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "hasAiScan" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "hasFoodBenefits" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "hasNutritionBenefits" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "planType" "SubscriptionPlanType" NOT NULL DEFAULT 'LEGACY',
ADD COLUMN     "promotionalPrice" DOUBLE PRECISION,
ADD COLUMN     "quarterlyPrice" DOUBLE PRECISION,
ADD COLUMN     "slug" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "accomplishments" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "activityLevel" TEXT,
ADD COLUMN     "barriers" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "birthDate" TIMESTAMP(3),
ADD COLUMN     "calorieRollover" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "calorieRolloverEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "dateOfBirth" TIMESTAMP(3),
ADD COLUMN     "desiredTargetWeightKg" DOUBLE PRECISION,
ADD COLUMN     "dietPreference" TEXT,
ADD COLUMN     "dietitianConsulted" TEXT,
ADD COLUMN     "expoPushToken" TEXT,
ADD COLUMN     "gender" TEXT,
ADD COLUMN     "goalDays" INTEGER,
ADD COLUMN     "goalPace" TEXT,
ADD COLUMN     "hasCompletedNutritionOnboarding" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "heightCm" DOUBLE PRECISION,
ADD COLUMN     "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "nutritionOnboardingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "nutritionOnboardingData" JSONB,
ADD COLUMN     "nutritionOnboardingStep" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "primaryGoal" TEXT,
ADD COLUMN     "primaryNutritionGoal" TEXT,
ADD COLUMN     "sex" TEXT,
ADD COLUMN     "workoutFrequency" TEXT;

-- CreateTable
CREATE TABLE "SubscriptionPayment" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "razorpayOrderId" TEXT,
    "razorpayPaymentId" TEXT,
    "razorpaySignature" TEXT,
    "idempotencyKey" TEXT,
    "billingPeriod" TEXT NOT NULL DEFAULT 'MONTHLY',
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionUsageRecord" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionUsageRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenInventoryMovement" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "movementType" "KitchenMovementType" NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "previousStock" DOUBLE PRECISION NOT NULL,
    "newStock" DOUBLE PRECISION NOT NULL,
    "orderId" TEXT,
    "reason" TEXT,
    "userId" TEXT,
    "batchNumber" TEXT,
    "cost" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KitchenInventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenWastage" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "cost" DOUBLE PRECISION,
    "notes" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KitchenWastage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenPurchaseReceipt" (
    "id" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "receivedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KitchenPurchaseReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenPurchaseReceiptItem" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "costPerUnit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "batchNumber" TEXT,
    "expiryDate" TIMESTAMP(3),

    CONSTRAINT "KitchenPurchaseReceiptItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderInventoryReservation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "outletId" TEXT NOT NULL,
    "inventoryItemId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderInventoryReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FoodVariant" (
    "id" TEXT NOT NULL,
    "foodItemId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "variantType" TEXT NOT NULL DEFAULT 'BALANCED',
    "description" TEXT,
    "caloriesPer100g" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "protein" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "carbohydrates" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fat" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalSugar" DOUBLE PRECISION,
    "addedSugar" DOUBLE PRECISION,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "servingConversions" JSONB,
    "preparationMethod" TEXT,
    "nutritionSource" TEXT DEFAULT 'IFCT / ICMR-NIN & Recipe Analysis',
    "confidenceLevel" TEXT DEFAULT 'ESTIMATED',
    "imageUrl" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FoodVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaterLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "amountMl" INTEGER NOT NULL DEFAULT 0,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaterLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaterEntry" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "amountMl" INTEGER NOT NULL,
    "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaterEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DailyHealthMetric" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "steps" INTEGER NOT NULL DEFAULT 0,
    "activeCalories" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "restingCalories" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCalories" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avgHeartRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "waterIntakeMl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "workoutsCount" INTEGER NOT NULL DEFAULT 0,
    "hydrationMl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "distanceMeters" DOUBLE PRECISION DEFAULT 0,
    "source" TEXT DEFAULT 'Native Health Bridge',
    "rawPayload" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyHealthMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BlogPost" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "coverImage" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "authorName" TEXT NOT NULL DEFAULT 'NutriFlexs Nutrition Team',
    "authorRole" TEXT DEFAULT 'Sports Nutritionist',
    "authorAvatar" TEXT,
    "readTimeMinutes" INTEGER NOT NULL DEFAULT 4,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "BlogPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FavoriteFood" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "foodItemId" TEXT,
    "foodVariantId" TEXT,
    "productId" TEXT,
    "foodNameSnapshot" TEXT NOT NULL,
    "variantNameSnapshot" TEXT,
    "category" TEXT,
    "caloriesPer100g" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "protein" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "carbohydrates" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fat" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "defaultServingSize" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "defaultServingUnit" TEXT NOT NULL DEFAULT 'serving',
    "servingWeightGrams" DOUBLE PRECISION DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FavoriteFood_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedMeal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedMeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedMealItem" (
    "id" TEXT NOT NULL,
    "savedMealId" TEXT NOT NULL,
    "foodItemId" TEXT,
    "foodVariantId" TEXT,
    "productId" TEXT,
    "foodName" TEXT NOT NULL,
    "variantNameSnapshot" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "calories" DOUBLE PRECISION NOT NULL,
    "protein" DOUBLE PRECISION NOT NULL,
    "carbohydrates" DOUBLE PRECISION NOT NULL,
    "fat" DOUBLE PRECISION NOT NULL,
    "caloriesPer100g" DOUBLE PRECISION DEFAULT 0,
    "servingWeightGrams" DOUBLE PRECISION DEFAULT 100,

    CONSTRAINT "SavedMealItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactSubmission" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "category" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "orderId" TEXT,
    "status" "ContactStatus" NOT NULL DEFAULT 'NEW',
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Fitness & Nutrition Coaching',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AIConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "availableBalance" INTEGER NOT NULL DEFAULT 0,
    "lifetimeEarned" INTEGER NOT NULL DEFAULT 0,
    "lifetimeRedeemed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "RewardTransactionType" NOT NULL,
    "points" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "sourceReference" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "performedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardRule" (
    "id" TEXT NOT NULL,
    "activityType" "RewardActivityType" NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "dailyLimit" INTEGER,
    "configuration" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardCatalogue" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "pointsRequired" INTEGER NOT NULL,
    "discountAmount" INTEGER NOT NULL,
    "minimumOrderValue" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "expiryDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardCatalogue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardRedemption" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "pointsSpent" INTEGER NOT NULL,
    "discountAmount" INTEGER NOT NULL,
    "couponCode" TEXT NOT NULL,
    "couponId" TEXT,
    "status" "RewardRedemptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cart" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "outletId" TEXT,
    "couponCode" TEXT,
    "trainerCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_razorpayOrderId_key" ON "SubscriptionPayment"("razorpayOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_razorpayPaymentId_key" ON "SubscriptionPayment"("razorpayPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_idempotencyKey_key" ON "SubscriptionPayment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_userId_idx" ON "SubscriptionPayment"("userId");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_status_idx" ON "SubscriptionPayment"("status");

-- CreateIndex
CREATE INDEX "SubscriptionUsageRecord_subscriptionId_feature_idx" ON "SubscriptionUsageRecord"("subscriptionId", "feature");

-- CreateIndex
CREATE INDEX "SubscriptionUsageRecord_userId_feature_idx" ON "SubscriptionUsageRecord"("userId", "feature");

-- CreateIndex
CREATE INDEX "KitchenInventoryMovement_outletId_movementType_idx" ON "KitchenInventoryMovement"("outletId", "movementType");

-- CreateIndex
CREATE INDEX "KitchenInventoryMovement_inventoryItemId_idx" ON "KitchenInventoryMovement"("inventoryItemId");

-- CreateIndex
CREATE INDEX "KitchenInventoryMovement_createdAt_idx" ON "KitchenInventoryMovement"("createdAt");

-- CreateIndex
CREATE INDEX "KitchenWastage_outletId_createdAt_idx" ON "KitchenWastage"("outletId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "KitchenPurchaseReceipt_receiptNumber_key" ON "KitchenPurchaseReceipt"("receiptNumber");

-- CreateIndex
CREATE INDEX "KitchenPurchaseReceipt_outletId_createdAt_idx" ON "KitchenPurchaseReceipt"("outletId", "createdAt");

-- CreateIndex
CREATE INDEX "KitchenPurchaseReceiptItem_receiptId_idx" ON "KitchenPurchaseReceiptItem"("receiptId");

-- CreateIndex
CREATE INDEX "OrderInventoryReservation_outletId_status_idx" ON "OrderInventoryReservation"("outletId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OrderInventoryReservation_orderId_inventoryItemId_key" ON "OrderInventoryReservation"("orderId", "inventoryItemId");

-- CreateIndex
CREATE INDEX "FoodVariant_foodItemId_isActive_idx" ON "FoodVariant"("foodItemId", "isActive");

-- CreateIndex
CREATE INDEX "FoodVariant_variantType_idx" ON "FoodVariant"("variantType");

-- CreateIndex
CREATE INDEX "WaterLog_userId_dateKey_idx" ON "WaterLog"("userId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "WaterLog_userId_dateKey_key" ON "WaterLog"("userId", "dateKey");

-- CreateIndex
CREATE INDEX "WaterEntry_userId_dateKey_idx" ON "WaterEntry"("userId", "dateKey");

-- CreateIndex
CREATE INDEX "WaterEntry_userId_loggedAt_idx" ON "WaterEntry"("userId", "loggedAt");

-- CreateIndex
CREATE INDEX "DailyHealthMetric_userId_dateKey_idx" ON "DailyHealthMetric"("userId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "DailyHealthMetric_userId_dateKey_key" ON "DailyHealthMetric"("userId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "BlogPost_slug_key" ON "BlogPost"("slug");

-- CreateIndex
CREATE INDEX "BlogPost_slug_idx" ON "BlogPost"("slug");

-- CreateIndex
CREATE INDEX "BlogPost_category_isPublished_idx" ON "BlogPost"("category", "isPublished");

-- CreateIndex
CREATE INDEX "BlogPost_publishedAt_idx" ON "BlogPost"("publishedAt");

-- CreateIndex
CREATE INDEX "FavoriteFood_userId_idx" ON "FavoriteFood"("userId");

-- CreateIndex
CREATE INDEX "FavoriteFood_foodItemId_idx" ON "FavoriteFood"("foodItemId");

-- CreateIndex
CREATE INDEX "FavoriteFood_foodVariantId_idx" ON "FavoriteFood"("foodVariantId");

-- CreateIndex
CREATE INDEX "FavoriteFood_productId_idx" ON "FavoriteFood"("productId");

-- CreateIndex
CREATE INDEX "SavedMeal_userId_idx" ON "SavedMeal"("userId");

-- CreateIndex
CREATE INDEX "SavedMealItem_savedMealId_idx" ON "SavedMealItem"("savedMealId");

-- CreateIndex
CREATE INDEX "SavedMealItem_foodVariantId_idx" ON "SavedMealItem"("foodVariantId");

-- CreateIndex
CREATE INDEX "ContactSubmission_email_idx" ON "ContactSubmission"("email");

-- CreateIndex
CREATE INDEX "ContactSubmission_status_idx" ON "ContactSubmission"("status");

-- CreateIndex
CREATE INDEX "ContactSubmission_createdAt_idx" ON "ContactSubmission"("createdAt");

-- CreateIndex
CREATE INDEX "ContactSubmission_userId_idx" ON "ContactSubmission"("userId");

-- CreateIndex
CREATE INDEX "AIConversation_userId_updatedAt_idx" ON "AIConversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "AIMessage_conversationId_createdAt_idx" ON "AIMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RewardAccount_userId_key" ON "RewardAccount"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RewardTransaction_idempotencyKey_key" ON "RewardTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "RewardTransaction_userId_createdAt_idx" ON "RewardTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "RewardTransaction_userId_source_sourceReference_idx" ON "RewardTransaction"("userId", "source", "sourceReference");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRule_activityType_key" ON "RewardRule"("activityType");

-- CreateIndex
CREATE INDEX "RewardCatalogue_enabled_pointsRequired_idx" ON "RewardCatalogue"("enabled", "pointsRequired");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRedemption_couponCode_key" ON "RewardRedemption"("couponCode");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRedemption_couponId_key" ON "RewardRedemption"("couponId");

-- CreateIndex
CREATE INDEX "RewardRedemption_userId_status_idx" ON "RewardRedemption"("userId", "status");

-- CreateIndex
CREATE INDEX "RewardRedemption_userId_createdAt_idx" ON "RewardRedemption"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "Cart"("userId");

-- CreateIndex
CREATE INDEX "CartItem_cartId_idx" ON "CartItem"("cartId");

-- CreateIndex
CREATE INDEX "CartItem_productId_idx" ON "CartItem"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_productId_key" ON "CartItem"("cartId", "productId");

-- CreateIndex
CREATE INDEX "Coupon_userId_idx" ON "Coupon"("userId");

-- CreateIndex
CREATE INDEX "FoodItem_brand_idx" ON "FoodItem"("brand");

-- CreateIndex
CREATE INDEX "FoodItem_cuisine_idx" ON "FoodItem"("cuisine");

-- CreateIndex
CREATE INDEX "FoodItem_isVerified_idx" ON "FoodItem"("isVerified");

-- CreateIndex
CREATE INDEX "FoodLog_foodVariantId_idx" ON "FoodLog"("foodVariantId");

-- CreateIndex
CREATE INDEX "InventoryItem_outletId_category_idx" ON "InventoryItem"("outletId", "category");

-- CreateIndex
CREATE INDEX "InventoryItem_outletId_isActive_idx" ON "InventoryItem"("outletId", "isActive");

-- CreateIndex
CREATE INDEX "Referral_trainerId_createdAt_idx" ON "Referral"("trainerId", "createdAt");

-- CreateIndex
CREATE INDEX "Referral_customerId_idx" ON "Referral"("customerId");

-- CreateIndex
CREATE INDEX "Subscription_userId_status_idx" ON "Subscription"("userId", "status");

-- CreateIndex
CREATE INDEX "TrainerReward_trainerId_createdAt_idx" ON "TrainerReward"("trainerId", "createdAt");

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionUsageRecord" ADD CONSTRAINT "SubscriptionUsageRecord_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionUsageRecord" ADD CONSTRAINT "SubscriptionUsageRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenInventoryMovement" ADD CONSTRAINT "KitchenInventoryMovement_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenInventoryMovement" ADD CONSTRAINT "KitchenInventoryMovement_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenInventoryMovement" ADD CONSTRAINT "KitchenInventoryMovement_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenInventoryMovement" ADD CONSTRAINT "KitchenInventoryMovement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenInventoryMovement" ADD CONSTRAINT "KitchenInventoryMovement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenWastage" ADD CONSTRAINT "KitchenWastage_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenWastage" ADD CONSTRAINT "KitchenWastage_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenWastage" ADD CONSTRAINT "KitchenWastage_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenWastage" ADD CONSTRAINT "KitchenWastage_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenPurchaseReceipt" ADD CONSTRAINT "KitchenPurchaseReceipt_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenPurchaseReceipt" ADD CONSTRAINT "KitchenPurchaseReceipt_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenPurchaseReceiptItem" ADD CONSTRAINT "KitchenPurchaseReceiptItem_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "KitchenPurchaseReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenPurchaseReceiptItem" ADD CONSTRAINT "KitchenPurchaseReceiptItem_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenPurchaseReceiptItem" ADD CONSTRAINT "KitchenPurchaseReceiptItem_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderInventoryReservation" ADD CONSTRAINT "OrderInventoryReservation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderInventoryReservation" ADD CONSTRAINT "OrderInventoryReservation_outletId_fkey" FOREIGN KEY ("outletId") REFERENCES "Outlet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderInventoryReservation" ADD CONSTRAINT "OrderInventoryReservation_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderInventoryReservation" ADD CONSTRAINT "OrderInventoryReservation_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodVariant" ADD CONSTRAINT "FoodVariant_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "FoodItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FoodLog" ADD CONSTRAINT "FoodLog_foodVariantId_fkey" FOREIGN KEY ("foodVariantId") REFERENCES "FoodVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaterLog" ADD CONSTRAINT "WaterLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaterEntry" ADD CONSTRAINT "WaterEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DailyHealthMetric" ADD CONSTRAINT "DailyHealthMetric_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FavoriteFood" ADD CONSTRAINT "FavoriteFood_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FavoriteFood" ADD CONSTRAINT "FavoriteFood_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "FoodItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FavoriteFood" ADD CONSTRAINT "FavoriteFood_foodVariantId_fkey" FOREIGN KEY ("foodVariantId") REFERENCES "FoodVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FavoriteFood" ADD CONSTRAINT "FavoriteFood_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedMeal" ADD CONSTRAINT "SavedMeal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedMealItem" ADD CONSTRAINT "SavedMealItem_savedMealId_fkey" FOREIGN KEY ("savedMealId") REFERENCES "SavedMeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedMealItem" ADD CONSTRAINT "SavedMealItem_foodItemId_fkey" FOREIGN KEY ("foodItemId") REFERENCES "FoodItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedMealItem" ADD CONSTRAINT "SavedMealItem_foodVariantId_fkey" FOREIGN KEY ("foodVariantId") REFERENCES "FoodVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedMealItem" ADD CONSTRAINT "SavedMealItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactSubmission" ADD CONSTRAINT "ContactSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIConversation" ADD CONSTRAINT "AIConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIMessage" ADD CONSTRAINT "AIMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardAccount" ADD CONSTRAINT "RewardAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_rewardId_fkey" FOREIGN KEY ("rewardId") REFERENCES "RewardCatalogue"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "DietitianAvailability_dietitianProfileId_dayOfWeek_startTime_ke" RENAME TO "DietitianAvailability_dietitianProfileId_dayOfWeek_startTim_key";
