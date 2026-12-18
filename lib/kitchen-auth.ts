import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export interface KitchenAuthContext {
  userId: string;
  userEmail: string;
  userName: string;
  role: "KITCHEN" | "ADMIN";
  outletId: string;
  outletName: string;
  isAllOutletsPermitted: boolean;
}

/**
 * Validates that current session belongs to KITCHEN staff or ADMIN.
 * Resolves their assigned outlet, ensuring outlet-level isolation.
 */
export async function getKitchenAuthContext(requestedOutletId?: string | null): Promise<{
  error?: string;
  status?: number;
  context?: KitchenAuthContext;
}> {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return { error: "Authentication required to access Kitchen Operations.", status: 401 };
  }

  const userEmail = session.user.email?.toLowerCase().trim() || "";
  const sessionUserId = (session.user as any)?.id as string | undefined;

  if (!userEmail && !sessionUserId) {
    return { error: "Authentication required to access Kitchen Operations.", status: 401 };
  }

  const dbUser = await prisma.user.findUnique({
    where: userEmail ? { email: userEmail } : { id: sessionUserId },
    select: { id: true, email: true, name: true, selectedOutletId: true, role: true },
  });

  if (!dbUser) {
    return { error: "User profile not found in system.", status: 401 };
  }

  if (dbUser.role !== "KITCHEN" && dbUser.role !== "ADMIN") {
    return { error: "Unauthorized. Kitchen staff or Admin privileges required.", status: 403 };
  }

  let staffOutletId = dbUser.selectedOutletId;

  // If Admin, they can view requestedOutletId or fallback to first active outlet
  if (dbUser.role === "ADMIN") {
    let targetOutletId = requestedOutletId || staffOutletId;
    if (!targetOutletId) {
      const firstOutlet = await prisma.outlet.findFirst({
        where: { isActive: true },
        select: { id: true, name: true },
      });
      targetOutletId = firstOutlet?.id || null;
    }

    if (!targetOutletId) {
      return { error: "No active kitchen outlets configured.", status: 404 };
    }

    const outlet = await prisma.outlet.findFirst({
      where: { id: targetOutletId, isActive: true },
      select: { id: true, name: true },
    });

    if (!outlet) {
      return { error: "Selected kitchen outlet is invalid or inactive.", status: 404 };
    }

    return {
      context: {
        userId: dbUser.id,
        userEmail: dbUser.email,
        userName: dbUser.name,
        role: "ADMIN",
        outletId: outlet.id,
        outletName: outlet.name || "All Outlets (HQ)",
        isAllOutletsPermitted: true,
      },
    };
  }

  // If KITCHEN staff, they must have an assigned outlet (dev auto-assignment only in non-production)
  if (!staffOutletId) {
    if (process.env.NODE_ENV !== "production") {
      const defaultOutlet = await prisma.outlet.findFirst({
        where: { isActive: true },
        select: { id: true, name: true },
      });
      if (defaultOutlet) {
        staffOutletId = defaultOutlet.id;
        await prisma.user.update({
          where: { id: dbUser.id },
          data: { selectedOutletId: defaultOutlet.id },
        });
      }
    }

    if (!staffOutletId) {
      return { error: "Unauthorized: Kitchen staff has no assigned kiosk outlet.", status: 403 };
    }
  }

  // Prevent cross-outlet access for KITCHEN role
  if (requestedOutletId && requestedOutletId !== staffOutletId) {
    return {
      error: "Unauthorized: Kitchen staff can only manage their assigned kiosk outlet.",
      status: 403,
    };
  }

  const outlet = await prisma.outlet.findFirst({
    where: { id: staffOutletId, isActive: true },
    select: { id: true, name: true },
  });

  if (!outlet) {
    return { error: "Unauthorized: Assigned kitchen outlet is invalid or inactive.", status: 403 };
  }

  return {
    context: {
      userId: dbUser.id,
      userEmail: dbUser.email,
      userName: dbUser.name,
      role: "KITCHEN",
      outletId: outlet.id,
      outletName: outlet.name || "Kiosk Kitchen",
      isAllOutletsPermitted: false,
    },
  };
}
