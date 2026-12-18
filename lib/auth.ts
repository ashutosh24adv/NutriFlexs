import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma, withDbRetry } from "@/lib/prisma";
import { verifyPassword, hashPassword } from "@/lib/password";
import {
  checkDistributedRateLimit,
  checkRateLimit,
  getClientIp,
  resetDistributedRateLimit,
  resetRateLimit,
} from "@/lib/rate-limit";

/**
 * Stamps tokenVersion cleanly into JWT claims (defaults to 0 for pre-migration users).
 */
export function stampTokenVersion(
  user?: { tokenVersion?: number | null } | null
): number {
  return typeof user?.tokenVersion === "number" ? user.tokenVersion : 0;
}

/**
 * Runtime-safe revocation check ready for User.tokenVersion & User.isActive post-migration.
 * Does not invalidate existing pre-migration sessions when those columns are absent.
 */
export function isSessionRevoked(
  token: Record<string, unknown> | null | undefined,
  dbUser: { tokenVersion?: number | null; isActive?: boolean | null } | null | undefined
): boolean {
  if (!dbUser) return true;
  if (dbUser.isActive === false) return true;
  if (typeof dbUser.tokenVersion === "number") {
    const tokenVer = typeof token?.tokenVersion === "number" ? token.tokenVersion : 0;
    if (tokenVer !== dbUser.tokenVersion) {
      return true;
    }
  }
  return false;
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "NutriFlexs Account",
      credentials: {
        email: { label: "Email or Username", type: "text", placeholder: "staff@nutriflexs.com" },
        password: { label: "Password", type: "password" },
        portal: { label: "Portal", type: "text" },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const rawIdentifier = credentials.email.trim();
        const normalizedIdentifier = rawIdentifier.toLowerCase();
        const clientIp = typeof getClientIp === "function" ? getClientIp(req as any) : "127.0.0.1";
        // Combine IP + normalized identifier to prevent targeted account lockout DoS
        const rateLimitKey = `login-attempt:${clientIp}:${normalizedIdentifier}`;

        // 1. Sliding window rate limiting: max 5 failed attempts per 15 minutes
        const rateLimit =
          typeof checkDistributedRateLimit === "function"
            ? await checkDistributedRateLimit({
                key: rateLimitKey,
                maxRequests: 5,
                windowMs: 15 * 60 * 1000,
              })
            : checkRateLimit({
                key: rateLimitKey,
                maxRequests: 5,
                windowMs: 15 * 60 * 1000,
              });

        if (!rateLimit.allowed) {
          throw new Error("Too many failed login attempts. Please wait 15 minutes before trying again.");
        }

        // 2. Lookup user by email or username (name)
        const isEmail = normalizedIdentifier.includes("@");
        const user = await withDbRetry(() =>
          isEmail
            ? prisma.user.findUnique({
                where: { email: normalizedIdentifier },
              })
            : prisma.user.findFirst({
                where: {
                  OR: [
                    { email: normalizedIdentifier },
                    { email: `${normalizedIdentifier}@nutriflexs.com` },
                    { name: { equals: rawIdentifier, mode: "insensitive" } },
                  ],
                },
              })
        );

        if (!user || !user.passwordHash) {
          return null;
        }

        // 3. Verify password with timing safety & scrypt
        const isValid = verifyPassword(credentials.password, user.passwordHash);
        if (!isValid) {
          return null;
        }

        // Post-migration active check (safe no-op when User.isActive is not yet migrated)
        if ((user as any).isActive === false) {
          throw new Error("Account Inactive: Your account has been disabled.");
        }

        // 4. Verify account and assigned outlet active status
        if (user.selectedOutletId) {
          try {
            const outlet = await prisma.outlet.findUnique({
              where: { id: user.selectedOutletId },
              select: { isActive: true },
            });
            if (outlet && outlet.isActive === false) {
              throw new Error("Account Inactive: Your assigned kitchen outlet is currently disabled.");
            }
          } catch (err: any) {
            if (err.message?.includes("Account Inactive")) {
              throw err;
            }
            // Non-fatal database retry warning
          }
        }

        // 5. Portal-specific role authorization
        const requestedPortal = (credentials as any)?.portal?.toLowerCase()?.trim();
        if (requestedPortal === "kitchen") {
          if (user.role === "CUSTOMER") {
            throw new Error("Access Denied: Customer accounts cannot access the Kitchen Workspace.");
          }
          if (user.role === "TRAINER") {
            throw new Error("Access Denied: Trainer accounts cannot access the Kitchen Workspace.");
          }
          if (user.role !== "KITCHEN" && user.role !== "ADMIN") {
            throw new Error("Access Denied: Your account does not have Kitchen Staff authorization.");
          }
        }

        // Reset rate limit counter on successful credentials verification
        if (typeof resetDistributedRateLimit === "function") {
          await resetDistributedRateLimit(rateLimitKey);
        } else {
          resetRateLimit(rateLimitKey);
        }

        // Seamlessly upgrade legacy plaintext password to scrypt hash if applicable
        if (!user.passwordHash.startsWith("scrypt:")) {
          try {
            await prisma.user.update({
              where: { id: user.id },
              data: { passwordHash: hashPassword(credentials.password) },
            });
          } catch (err) {
            console.error("Non-fatal: Failed to upgrade legacy password hash", err);
          }
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatar: user.avatar,
          selectedGymId: user.selectedGymId,
          selectedOutletId: user.selectedOutletId,
          tokenVersion: stampTokenVersion(user as { tokenVersion?: number | null }),
        } as any;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = (user as any).role || "CUSTOMER";
        token.selectedGymId = (user as any).selectedGymId;
        token.selectedOutletId = (user as any).selectedOutletId;
        token.tokenVersion = stampTokenVersion(user as { tokenVersion?: number | null });
      }
      if (trigger === "update" && session) {
        try {
          const dbUser = token.id
            ? await prisma.user.findUnique({
                where: { id: token.id as string },
                select: {
                  role: true,
                  selectedGymId: true,
                  selectedOutletId: true,
                },
              })
            : null;

          if (dbUser) {
            if (isSessionRevoked(token, dbUser as any)) {
              (token as any).revoked = true;
              return token;
            }

            token.role = dbUser.role;

            if (dbUser.role === "ADMIN") {
              if (typeof session.selectedOutletId === "string" && session.selectedOutletId.trim()) {
                const validOutlet = await prisma.outlet.findFirst({
                  where: { id: session.selectedOutletId.trim(), isActive: true },
                  select: { id: true },
                });
                if (validOutlet) {
                  token.selectedOutletId = validOutlet.id;
                }
              } else if (session.selectedOutletId === null) {
                token.selectedOutletId = null;
              } else {
                token.selectedOutletId = dbUser.selectedOutletId;
              }

              if (typeof session.selectedGymId === "string" && session.selectedGymId.trim()) {
                const validGym = await prisma.gym.findFirst({
                  where: { id: session.selectedGymId.trim(), isActive: true },
                  select: { id: true },
                });
                if (validGym) {
                  token.selectedGymId = validGym.id;
                }
              } else if (session.selectedGymId === null) {
                token.selectedGymId = null;
              } else {
                token.selectedGymId = dbUser.selectedGymId;
              }
            } else {
              // Non-admin users cannot override selectedOutletId or selectedGymId via client session update()
              token.selectedOutletId = dbUser.selectedOutletId;
              token.selectedGymId = dbUser.selectedGymId;
            }
          }
        } catch (err) {
          console.error("[Auth] Failed to validate session update against DB:", err);
        }
      }
      return token;
    },
    async session({ session, token }) {
      if ((token as any)?.revoked) {
        return { ...session, user: undefined as any };
      }
      if (session.user) {
        (session.user as any).id = token.id as string;
        (session.user as any).role = token.role as string;
        (session.user as any).selectedGymId = token.selectedGymId as string | null;
        (session.user as any).selectedOutletId = token.selectedOutletId as string | null;
        (session.user as any).tokenVersion = stampTokenVersion(token as { tokenVersion?: number | null });
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  useSecureCookies: process.env.NODE_ENV === "production",
  secret:
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET ||
    (process.env.NODE_ENV === "production"
      ? undefined
      : "nutriflexs_super_secret_auth_key_2026_jwt"),
};
