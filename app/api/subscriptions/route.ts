import { NextResponse } from "next/server";
import { customerSession } from "@/lib/customer-session";
import { prisma } from "@/lib/prisma";
import { safeErrorResponse } from "@/lib/api-security";
import { getSubscriptionPlans } from "@/services/subscription.service";
import {
  getUserActiveSubscription,
  getUserEntitlements,
} from "@/services/subscription-entitlement.service";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const startMs = Date.now();
  try {
    const [session, plans] = await Promise.all([
      customerSession(req),
      getSubscriptionPlans(),
    ]);

    let activeSubscription: any = null;
    let entitlements = null;

    const sessionUser = session?.user as { id?: string; email?: string | null } | undefined;
    let userId = sessionUser?.id;

    if (!userId && sessionUser?.email) {
      const user = await prisma.user.findUnique({
        where: { email: sessionUser.email.toLowerCase().trim() },
        select: { id: true },
      });
      userId = user?.id;
    }

    if (userId) {
      const [sub, ent] = await Promise.all([
        getUserActiveSubscription(userId),
        getUserEntitlements(userId),
      ]);
      activeSubscription = sub;
      entitlements = ent;
    }

    const durationMs = Date.now() - startMs;
    if (durationMs > 500) {
      console.warn(`[API /api/subscriptions] Slow response: ${durationMs}ms`);
    }

    return NextResponse.json(
      {
        success: true,
        plans,
        activeSubscription,
        entitlements,
      },
      {
        headers: {
          "Cache-Control": userId || req?.headers?.has("authorization")
            ? "private, no-store, max-age=0"
            : "public, s-maxage=120, stale-while-revalidate=300",
        },
      }
    );
  } catch (error) {
    return safeErrorResponse(error, "Failed to load subscription passes", 500);
  }
}
