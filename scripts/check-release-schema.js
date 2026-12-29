// Read-only guard for production npm builds. Never migrate from a build worker.
const migration = '20261228190000_security_financial_integrity';

async function verifyReleaseSchema(db) {
  const rows = await db.$queryRaw`
    SELECT migration_name FROM "_prisma_migrations"
    WHERE migration_name = ${migration}
      AND finished_at IS NOT NULL AND rolled_back_at IS NULL
  `;
  if (!rows.length) throw new Error('Missing migration');
  // PostgreSQL resolves every column even for an empty result.
  await db.$queryRaw`
    SELECT u."tokenVersion", u."isActive", u."passBalance", c."razorpayOrderId",
      c."razorpayPaymentId", w."idempotencyKey", e."eventId", r."tokenHash"
    FROM "User" u, "Consultation" c, "WalletTransaction" w,
      "WebhookEvent" e, "PasswordResetToken" r WHERE FALSE
  `;
}

module.exports = { verifyReleaseSchema };
if (require.main === module && (process.env.VERCEL_ENV === 'production' ||
    process.env.CHECK_RELEASE_SCHEMA === '1')) {
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  verifyReleaseSchema(db).catch(() => {
    console.error('Release blocked. Unable to verify required database schema for ' + migration);
    process.exitCode = 1;
  }).finally(() => db.$disconnect());
}
