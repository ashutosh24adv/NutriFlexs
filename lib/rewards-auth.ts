import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getMobileAuthUser } from "@/lib/mobile-auth";

export interface RewardsAuthUser {
  id: string;
  role: string;
}

/**
 * Resolves the authenticated user for Rewards endpoints from either:
 * 1. Website NextAuth cookie session (`getServerSession`)
 * 2. Mobile Bearer JWT (`getMobileAuthUser`)
 */
export async function resolveRewardsAuthUser(
  request: Request
): Promise<RewardsAuthUser | null> {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as { id?: string; role?: string } | undefined;
  if (sessionUser?.id) {
    return {
      id: sessionUser.id,
      role: (sessionUser.role || "CUSTOMER").toUpperCase(),
    };
  }

  const mobileUser = await getMobileAuthUser(request);
  if (mobileUser?.id && !mobileUser.isGuest) {
    return {
      id: mobileUser.id,
      role: (mobileUser.role || "CUSTOMER").toUpperCase(),
    };
  }

  return null;
}
