import crypto from "crypto";
import { Prisma } from "@prisma/client";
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
  }): Promise<
    | { status: "consumed"; userId: string }
    | { status: "invalid" | "used" | "expired" }
  >;
}

interface StoredResetToken {
  hashedToken: string;
  userId: string;
  expiresAt: number; // epoch ms
  used: boolean;
}

// In-memory single-use token vault (fallback when PasswordResetToken table is not yet migrated)
const tokenStore = new Map<string, StoredResetToken>();
let warnedInMemoryFallback = false;

// Periodic cleanup of expired tokens every 5 minutes
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of tokenStore.entries()) {
      if (record.expiresAt < now || record.used) {
        tokenStore.delete(key);
      }
    }
  }, 5 * 60 * 1000).unref?.();
}

function warnMemoryFallbackOnce(reason: string): void {
  if (!warnedInMemoryFallback) {
    warnedInMemoryFallback = true;
    console.warn(
      `[PasswordReset] ${reason} Falling back to in-memory token store (not shared across multiple server instances).`
    );
  }
}

const memoryTokenStore: PasswordResetTokenStore = {
  async createAndInvalidatePrior({ userId, tokenHash, expiresAt }) {
    // Invalidate all prior active reset tokens for this user
    for (const [existingHash, record] of tokenStore.entries()) {
      if (record.userId === userId && !record.used) {
        record.used = true;
        tokenStore.delete(existingHash);
      }
    }

    tokenStore.set(tokenHash, {
      hashedToken: tokenHash,
      userId,
      expiresAt: expiresAt.getTime(),
      used: false,
    });
  },

  async consumeTokenAtomically({ tokenHash, now }) {
    // Synchronous check-and-mark before any await prevents concurrent double-use
    const stored = tokenStore.get(tokenHash);
    if (!stored) {
      return { status: "invalid" };
    }

    if (stored.used) {
      return { status: "used" };
    }

    if (now.getTime() > stored.expiresAt) {
      tokenStore.delete(tokenHash);
      return { status: "expired" };
    }

    // Atomically mark used and invalidate all other active tokens for this user
    stored.used = true;
    for (const [otherHash, record] of tokenStore.entries()) {
      if (record.userId === stored.userId && otherHash !== tokenHash) {
        record.used = true;
        tokenStore.delete(otherHash);
      }
    }

    return { status: "consumed", userId: stored.userId };
  },
};

function isMissingModelOrTableError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  if (code === "P2021" || code === "P2022") return true;
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("does not exist") ||
    message.includes("passwordResetToken") ||
    message.includes("PasswordResetToken")
  );
}

function getPrismaTokenDelegate(): any | null {
  const delegate = (prisma as any)?.passwordResetToken;
  if (
    delegate &&
    typeof delegate.updateMany === "function" &&
    typeof delegate.create === "function" &&
    typeof delegate.findUnique === "function"
  ) {
    return delegate;
  }
  return null;
}

const persistentOrFallbackStore: PasswordResetTokenStore = {
  async createAndInvalidatePrior(params) {
    const delegate = getPrismaTokenDelegate();
    if (!delegate) {
      warnMemoryFallbackOnce("PasswordResetToken model is not yet migrated in Prisma schema.");
      return memoryTokenStore.createAndInvalidatePrior(params);
    }

    try {
      const now = new Date();
      await withDbRetry(() =>
        prisma.$transaction(async (tx: any) => {
          await tx.passwordResetToken.updateMany({
            where: { userId: params.userId, usedAt: null },
            data: { usedAt: now },
          });
          await tx.passwordResetToken.create({
            data: {
              userId: params.userId,
              tokenHash: params.tokenHash,
              expiresAt: params.expiresAt,
            },
          });
        })
      );
    } catch (error) {
      if (isMissingModelOrTableError(error)) {
        warnMemoryFallbackOnce("PasswordResetToken DB table is not migrated yet.");
        return memoryTokenStore.createAndInvalidatePrior(params);
      }
      throw error;
    }
  },

  async consumeTokenAtomically(params) {
    const delegate = getPrismaTokenDelegate();
    if (!delegate) {
      warnMemoryFallbackOnce("PasswordResetToken model is not yet migrated in Prisma schema.");
      return memoryTokenStore.consumeTokenAtomically(params);
    }

    try {
      return await withDbRetry(() =>
        prisma.$transaction(async (tx: any) => {
          // Atomic conditional update: only one concurrent caller can transition usedAt from null -> now
          const claimed = await tx.passwordResetToken.updateMany({
            where: {
              tokenHash: params.tokenHash,
              usedAt: null,
              expiresAt: { gt: params.now },
            },
            data: { usedAt: params.now },
          });

          if (claimed.count === 1) {
            const row = await tx.passwordResetToken.findUnique({
              where: { tokenHash: params.tokenHash },
              select: { userId: true },
            });
            if (!row) {
              return { status: "invalid" as const };
            }
            // Invalidate any other prior active tokens for this user
            await tx.passwordResetToken.updateMany({
              where: {
                userId: row.userId,
                usedAt: null,
              },
              data: { usedAt: params.now },
            });
            return { status: "consumed" as const, userId: row.userId as string };
          }

          const existing = await tx.passwordResetToken.findUnique({
            where: { tokenHash: params.tokenHash },
            select: { usedAt: true, expiresAt: true },
          });
          if (!existing) {
            return { status: "invalid" as const };
          }
          if (existing.usedAt) {
            return { status: "used" as const };
          }
          if (new Date(existing.expiresAt).getTime() <= params.now.getTime()) {
            return { status: "expired" as const };
          }
          return { status: "invalid" as const };
        })
      );
    } catch (error) {
      if (isMissingModelOrTableError(error)) {
        warnMemoryFallbackOnce("PasswordResetToken DB table is not migrated yet.");
        return memoryTokenStore.consumeTokenAtomically(params);
      }
      throw error;
    }
  },
};

let activeTokenStore: PasswordResetTokenStore = persistentOrFallbackStore;

/**
 * Allows plugging a custom persistent PasswordResetTokenStore (e.g. in tests).
 */
export function setPasswordResetTokenStore(store?: PasswordResetTokenStore): void {
  activeTokenStore = store ?? persistentOrFallbackStore;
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
  const consumption = await activeTokenStore.consumeTokenAtomically({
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

  const targetUserId = consumption.userId;

  // Hash new password using scrypt
  const hashedPassword = hashPassword(newPassword);

  // Check if User.tokenVersion exists in the generated Prisma schema so unmigrated DBs don't crash
  const scalarEnum = (Prisma as any)?.UserScalarFieldEnum as Record<string, string> | undefined;
  const supportsTokenVersion = Boolean(scalarEnum && "tokenVersion" in scalarEnum);

  await withDbRetry(() =>
    prisma.user.update({
      where: { id: targetUserId },
      data: {
        passwordHash: hashedPassword,
        ...(supportsTokenVersion ? { tokenVersion: { increment: 1 } } : {}),
      } as any,
    })
  );

  return { success: true };
}
