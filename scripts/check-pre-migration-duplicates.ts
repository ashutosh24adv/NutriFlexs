/**
 * Read-only pre-migration diagnostic check for security & financial readiness DDL.
 *
 * Detects existing data anomalies before applying UNIQUE / CHECK constraints in
 * prisma/proposed_security_readiness.sql:
 *   1. Duplicate Payment.razorpayOrderId (non-null)
 *   2. Duplicate Payment.razorpayPaymentId (non-null)
 *   3. Duplicate WALLET_TOPUP logs in SubscriptionAuditLog
 *   4. Negative User.passBalance values
 *   5. Duplicate User.name values (case-insensitive, trimmed)
 *   6. Duplicate CONFIRMED Consultation slots (dietitianId + scheduledDate + timeSlot)
 *
 * Strictly READ-ONLY: executes only SELECT queries and never mutates the DB.
 *
 * Usage:
 *   npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/check-pre-migration-duplicates.ts
 */

import { PrismaClient } from "@prisma/client";

interface DuplicateGroup {
  key: string;
  count: number;
  sampleIds?: string[];
}

interface NegativeBalanceRow {
  id: string;
  email: string;
  passBalance: number;
}

function serializeBigInt(value: bigint | number): number {
  return typeof value === "bigint" ? Number(value) : value;
}

async function runDiagnostics() {
  if (!process.env.DATABASE_URL) {
    console.error("[Pre-Migration Check] DATABASE_URL environment variable is not set.");
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient({
    log: ["error"],
  });

  try {
    console.log("=== NutriFlexs Pre-Migration Read-Only Duplicate & Integrity Check ===\n");

    // 1. Duplicate Payment.razorpayOrderId
    const dupOrderIds = await prisma.$queryRaw<Array<{ value: string; cnt: bigint }>>`
      SELECT "razorpayOrderId" AS value, COUNT(*) AS cnt
      FROM "Payment"
      WHERE "razorpayOrderId" IS NOT NULL AND TRIM("razorpayOrderId") <> ''
      GROUP BY "razorpayOrderId"
      HAVING COUNT(*) > 1
      ORDER BY cnt DESC
      LIMIT 100
    `;

    // 2. Duplicate Payment.razorpayPaymentId
    const dupPaymentIds = await prisma.$queryRaw<Array<{ value: string; cnt: bigint }>>`
      SELECT "razorpayPaymentId" AS value, COUNT(*) AS cnt
      FROM "Payment"
      WHERE "razorpayPaymentId" IS NOT NULL AND TRIM("razorpayPaymentId") <> ''
      GROUP BY "razorpayPaymentId"
      HAVING COUNT(*) > 1
      ORDER BY cnt DESC
      LIMIT 100
    `;

    // 3. Duplicate WALLET_TOPUP logs in SubscriptionAuditLog
    const dupWalletTopups = await prisma.$queryRaw<Array<{ value: string; cnt: bigint }>>`
      SELECT "targetId" AS value, COUNT(*) AS cnt
      FROM "SubscriptionAuditLog"
      WHERE "targetType" = 'WALLET_TOPUP'
      GROUP BY "targetId"
      HAVING COUNT(*) > 1
      ORDER BY cnt DESC
      LIMIT 100
    `;

    // 4. Negative User.passBalance
    const negativeBalances = await prisma.$queryRaw<NegativeBalanceRow[]>`
      SELECT "id", "email", "passBalance"
      FROM "User"
      WHERE "passBalance" < 0
      ORDER BY "passBalance" ASC
      LIMIT 100
    `;

    // 5. Duplicate User.name (case-insensitive, trimmed)
    const dupUserNames = await prisma.$queryRaw<Array<{ value: string; cnt: bigint }>>`
      SELECT LOWER(TRIM("name")) AS value, COUNT(*) AS cnt
      FROM "User"
      WHERE "name" IS NOT NULL AND TRIM("name") <> ''
      GROUP BY LOWER(TRIM("name"))
      HAVING COUNT(*) > 1
      ORDER BY cnt DESC
      LIMIT 100
    `;

    // 6. Duplicate CONFIRMED Consultation slots
    const dupConfirmedSlots = await prisma.$queryRaw<
      Array<{ dietitianId: string; scheduledDate: Date; timeSlot: string; cnt: bigint }>
    >`
      SELECT "dietitianId", "scheduledDate", "timeSlot", COUNT(*) AS cnt
      FROM "Consultation"
      WHERE "status" = 'CONFIRMED'
      GROUP BY "dietitianId", "scheduledDate", "timeSlot"
      HAVING COUNT(*) > 1
      ORDER BY cnt DESC
      LIMIT 100
    `;

    const report = {
      duplicatePaymentRazorpayOrderIds: dupOrderIds.map(
        (r): DuplicateGroup => ({ key: r.value, count: serializeBigInt(r.cnt) })
      ),
      duplicatePaymentRazorpayPaymentIds: dupPaymentIds.map(
        (r): DuplicateGroup => ({ key: r.value, count: serializeBigInt(r.cnt) })
      ),
      duplicateWalletTopupLogs: dupWalletTopups.map(
        (r): DuplicateGroup => ({ key: r.value, count: serializeBigInt(r.cnt) })
      ),
      negativeUserPassBalances: negativeBalances,
      duplicateUserNames: dupUserNames.map(
        (r): DuplicateGroup => ({ key: r.value, count: serializeBigInt(r.cnt) })
      ),
      duplicateConfirmedConsultationSlots: dupConfirmedSlots.map((r) => ({
        dietitianId: r.dietitianId,
        scheduledDate: r.scheduledDate.toISOString(),
        timeSlot: r.timeSlot,
        count: serializeBigInt(r.cnt),
      })),
    };

    const printSection = (title: string, items: unknown[], blocking = true) => {
      const statusLabel = items.length === 0 ? "PASS (0)" : blocking ? `FAIL (${items.length})` : `WARN (${items.length})`;
      console.log(`[${statusLabel}] ${title}`);
      if (items.length > 0) {
        console.log(JSON.stringify(items, null, 2));
      }
    };

    printSection("1. Duplicate Payment.razorpayOrderId", report.duplicatePaymentRazorpayOrderIds, true);
    printSection("2. Duplicate Payment.razorpayPaymentId", report.duplicatePaymentRazorpayPaymentIds, true);
    printSection("3. Duplicate WALLET_TOPUP Audit Logs", report.duplicateWalletTopupLogs, true);
    printSection("4. Negative User.passBalance", report.negativeUserPassBalances, true);
    printSection("5. Duplicate User.name (case-insensitive)", report.duplicateUserNames, false);
    printSection("6. Duplicate CONFIRMED Consultation Slots", report.duplicateConfirmedConsultationSlots, true);

    const blockingIssues =
      report.duplicatePaymentRazorpayOrderIds.length +
      report.duplicatePaymentRazorpayPaymentIds.length +
      report.duplicateWalletTopupLogs.length +
      report.negativeUserPassBalances.length +
      report.duplicateConfirmedConsultationSlots.length;

    console.log("\n=== Summary ===");
    console.log(`Blocking constraint violations: ${blockingIssues}`);
    console.log(`Advisory duplicate User.name groups: ${report.duplicateUserNames.length}`);

    if (blockingIssues > 0) {
      console.error("\nAction required: resolve blocking duplicates/negative balances before applying proposed_security_readiness.sql.");
      process.exitCode = 1;
    } else {
      console.log("\nAll blocking pre-migration checks passed cleanly.");
    }
  } finally {
    await prisma.$disconnect();
  }
}

runDiagnostics().catch((err) => {
  console.error("[Pre-Migration Check] Unexpected error:", err);
  process.exitCode = 1;
});
