-- Run the read-only duplicate check before deploying to an existing database.
BEGIN;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT DEFAULT 'RAZORPAY';
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passBalance" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Existing deployments may already have this table from a schema push.
CREATE TABLE IF NOT EXISTS "SubscriptionAuditLog" (
    "id" TEXT PRIMARY KEY,
    "action" TEXT NOT NULL,
    "performedBy" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "SubscriptionAuditLog_targetType_targetId_idx"
    ON "SubscriptionAuditLog"("targetType", "targetId");
CREATE INDEX IF NOT EXISTS "SubscriptionAuditLog_createdAt_idx"
    ON "SubscriptionAuditLog"("createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "SubscriptionAuditLog_wallet_topup_idx"
    ON "SubscriptionAuditLog"("targetId") WHERE "targetType" = 'WALLET_TOPUP';

-- 1. Payment Uniqueness Constraints (Prevent Replay / Duplicate Capture)
-- -----------------------------------------------------------------------------
-- PostgreSQL allows multiple NULLs in a UNIQUE index while enforcing uniqueness
-- on all non-NULL Razorpay order/payment IDs.
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_razorpayOrderId_key"
    ON "Payment"("razorpayOrderId");

CREATE UNIQUE INDEX IF NOT EXISTS "Payment_razorpayPaymentId_key"
    ON "Payment"("razorpayPaymentId");

-- -----------------------------------------------------------------------------
-- 2. Order.walletUsed & User.passBalance Non-Negative CHECK Constraints
-- -----------------------------------------------------------------------------
ALTER TABLE "Order"
    ADD COLUMN IF NOT EXISTS "walletUsed" DOUBLE PRECISION NOT NULL DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'Order_walletUsed_non_negative'
    ) THEN
        ALTER TABLE "Order"
            ADD CONSTRAINT "Order_walletUsed_non_negative"
            CHECK ("walletUsed" >= 0);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'User_passBalance_non_negative'
    ) THEN
        ALTER TABLE "User"
            ADD CONSTRAINT "User_passBalance_non_negative"
            CHECK ("passBalance" >= 0);
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Wallet Ledger (WalletTransaction & WalletTransactionType)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    CREATE TYPE "WalletTransactionType" AS ENUM (
        'TOPUP',
        'ORDER_DEBIT',
        'CONSULTATION_DEBIT',
        'REFUND',
        'ADJUSTMENT',
        'REVERSAL'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "WalletTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "WalletTransactionType" NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "balanceBefore" DOUBLE PRECISION NOT NULL,
    "balanceAfter" DOUBLE PRECISION NOT NULL,
    "referenceType" TEXT NOT NULL,
    "referenceId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "description" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletTransaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WalletTransaction_balanceAfter_non_negative" CHECK ("balanceAfter" >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "WalletTransaction_idempotencyKey_key"
    ON "WalletTransaction"("idempotencyKey");

CREATE INDEX IF NOT EXISTS "WalletTransaction_userId_createdAt_idx"
    ON "WalletTransaction"("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "WalletTransaction_referenceType_referenceId_idx"
    ON "WalletTransaction"("referenceType", "referenceId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'WalletTransaction_userId_fkey'
    ) THEN
        ALTER TABLE "WalletTransaction"
            ADD CONSTRAINT "WalletTransaction_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 4. WebhookEvent Idempotency Ledger
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "WebhookEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'RAZORPAY',
    "eventType" TEXT NOT NULL,
    "payloadHash" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "errorMessage" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WebhookEvent_eventId_key"
    ON "WebhookEvent"("eventId");

CREATE INDEX IF NOT EXISTS "WebhookEvent_provider_eventType_createdAt_idx"
    ON "WebhookEvent"("provider", "eventType", "createdAt");

-- -----------------------------------------------------------------------------
-- 5. Consultation Razorpay Tracking Columns & Active Slot Guard
-- -----------------------------------------------------------------------------
ALTER TABLE "Consultation"
    ADD COLUMN IF NOT EXISTS "razorpayOrderId" TEXT,
    ADD COLUMN IF NOT EXISTS "razorpayPaymentId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Consultation_razorpayOrderId_key"
    ON "Consultation"("razorpayOrderId");

CREATE UNIQUE INDEX IF NOT EXISTS "Consultation_razorpayPaymentId_key"
    ON "Consultation"("razorpayPaymentId");

-- Prevents two CONFIRMED consultations for the same dietitian, date, and slot
CREATE UNIQUE INDEX IF NOT EXISTS "Consultation_confirmed_slot_unique_idx"
    ON "Consultation"("dietitianId", "scheduledDate", "timeSlot")
    WHERE "status" = 'CONFIRMED';

-- -----------------------------------------------------------------------------
-- 6. User Session Revocation & Account Status Columns
-- -----------------------------------------------------------------------------
ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

-- -----------------------------------------------------------------------------
-- 7. PasswordResetToken (Hashed At Rest, Single-Use, Time-Limited)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PasswordResetToken_tokenHash_key"
    ON "PasswordResetToken"("tokenHash");

CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_usedAt_idx"
    ON "PasswordResetToken"("userId", "usedAt");

CREATE INDEX IF NOT EXISTS "PasswordResetToken_expiresAt_idx"
    ON "PasswordResetToken"("expiresAt");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE connamespace = current_schema()::regnamespace AND conname = 'PasswordResetToken_userId_fkey'
    ) THEN
        ALTER TABLE "PasswordResetToken"
            ADD CONSTRAINT "PasswordResetToken_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- Preserve the wallet portion recorded by earlier checkout versions.
UPDATE "Order" SET "walletUsed" = CASE
    WHEN "paymentMethod" = 'WALLET' THEN "totalAmount"
    ELSE split_part("paymentMethod", ':', 2)::double precision
END
WHERE "walletUsed" = 0 AND ("paymentMethod" = 'WALLET'
    OR "paymentMethod" ~ '^PARTIAL_WALLET:[0-9]+([.][0-9]+)?$');

COMMIT;
