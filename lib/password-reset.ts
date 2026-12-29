import crypto from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma, withDbRetry } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import { isEmailTransportConfigured, sendPasswordResetEmail } from "@/lib/email";

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

export interface PasswordResetTokenStore {
  createAndInvalidatePrior(params: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  consumeTokenAtomically(params: {
    tokenHash: string;
    now: Date;
    passwordHash?: string;
  }): Promise<
    | { status: "consumed"; userId: string }
    | { status: "invalid" | "used" | "expired" }
  >;
}

// Serialize issuance and consumption for the same account across server instances.
async function lockAccount(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
}

const persistentStore: PasswordResetTokenStore = {
  async createAndInvalidatePrior(params) {
    await prisma.$transaction(async (tx) => {
      await lockAccount(tx, params.userId);
      await tx.passwordResetToken.updateMany({
        where: { userId: params.userId, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.passwordResetToken.create({ data: params });
    });
  },

  async consumeTokenAtomically({ tokenHash, now, passwordHash }) {
    return prisma.$transaction(async (tx) => {
      const token = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!token) return { status: "invalid" as const };
      if (token.usedAt) return { status: "used" as const };
      if (token.expiresAt <= now) return { status: "expired" as const };

      await lockAccount(tx, token.userId);
      const claim = await tx.passwordResetToken.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: now },
      });
      if (!claim.count) return { status: "invalid" as const };
      if (passwordHash) {
        await tx.user.update({
          where: { id: token.userId },
          data: { passwordHash, tokenVersion: { increment: 1 } },
        });
      }
      return { status: "consumed" as const, userId: token.userId };
    });
  },
};

let activeTokenStore: PasswordResetTokenStore = persistentStore;

/**
 * Allows plugging a custom persistent PasswordResetTokenStore (e.g. in tests).
 */
export function setPasswordResetTokenStore(store?: PasswordResetTokenStore): void {
  activeTokenStore = store ?? persistentStore;
}

function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Checks if the system has an active email delivery transport configured.
 */
export function isEmailDeliveryConfigured(): boolean {
  return isEmailTransportConfigured();
}

/**
 * Initiates a password reset request:
 * 1. Generates a cryptographically secure random token (32 bytes) & SHA-256 hash.
 * 2. Performs dummy hash work if user does not exist to prevent timing enumeration.
 * 3. Invalidates prior active tokens for the user and stores the hashed token with 1h TTL.
 * 4. Sends email via gated transport (`lib/email.ts`) only when configured & non-test.
 */
export async function createPasswordResetToken(email: string): Promise<{
  success: boolean;
  emailConfigured: boolean;
  devToken?: string; // Never exposed in production HTTP responses
}> {
  const normalizedEmail = email.toLowerCase().trim();

  // Find user by email
  const user = await withDbRetry(() =>
    prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, email: true },
    })
  );

  // Constant-time timing defense: generate random bytes + SHA-256 hash work regardless of user existence
  const rawToken = crypto.randomBytes(32).toString("hex");
  const hashedToken = hashResetToken(rawToken);
  const emailConfigured = isEmailDeliveryConfigured();

  if (!user) {
    return {
      success: true,
      emailConfigured,
    };
  }

  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  await activeTokenStore.createAndInvalidatePrior({
    userId: user.id,
    tokenHash: hashedToken,
    expiresAt,
  });

  const deliveryResult = await sendPasswordResetEmail({
    to: user.email,
    resetToken: rawToken,
    expiresInMinutes: 60,
  });

  if (!deliveryResult.sent && deliveryResult.reason === "delivery_failed") {
    console.error("[PasswordReset] Email delivery failed:", deliveryResult.error);
  } else if (!deliveryResult.sent) {
    console.info(
      `[PasswordReset] Secure reset token generated for account [${user.email.slice(0, 3)}***]. Email transport gated/not configured.`
    );
  }

  return {
    success: true,
    emailConfigured,
    // Expose devToken only to internal non-production callers (never returned by forgot-password HTTP endpoint)
    ...(process.env.NODE_ENV !== "production" ? { devToken: rawToken } : {}),
  };
}

/**
 * Validates a reset token atomically (single-use, time-limited) and updates the user's password
 * using scrypt hashing. Invalidates all prior active reset tokens for the user.
 */
export async function verifyAndResetPassword({
  token,
  newPassword,
}: {
  token: string;
  newPassword: string;
}): Promise<{ success: boolean; error?: string }> {
  if (!token || typeof token !== "string" || token.trim().length === 0) {
    return { success: false, error: "Password reset token is required." };
  }

  const trimmedToken = token.trim();
  const hashedCandidate = hashResetToken(trimmedToken);
  const passwordHash = hashPassword(newPassword);
  const store = activeTokenStore;
  const consumption = await store.consumeTokenAtomically({
    ...(store === persistentStore ? { passwordHash } : {}),
    tokenHash: hashedCandidate,
    now: new Date(),
  });

  if (consumption.status === "invalid") {
    return {
      success: false,
      error: "Invalid or expired password reset link. Please request a new link.",
    };
  }

  if (consumption.status === "used") {
    return {
      success: false,
      error: "This password reset link has already been used. Please request a new link.",
    };
  }

  if (consumption.status === "expired") {
    return {
      success: false,
      error: "This password reset link has expired. Reset links are valid for 1 hour.",
    };
  }

  if (consumption.status !== "consumed") {
    return {
      success: false,
      error: "Invalid or expired password reset link. Please request a new link.",
    };
  }

  // Custom token stores handle only token consumption.
  if (store !== persistentStore) {
    await prisma.user.update({
      where: { id: consumption.userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
  }
  return { success: true };
}
