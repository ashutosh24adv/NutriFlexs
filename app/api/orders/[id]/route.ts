import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getOrderById } from "@/services/order.service";
import { safeErrorResponse, stripSensitiveFields } from "@/lib/api-security";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { success: false, error: "Authentication required to view order details" },
        { status: 401 }
      );
    }

    const order = await getOrderById(params.id);
    if (!order) {
      return NextResponse.json({ success: false, error: "Order not found" }, { status: 404 });
    }

    const sessionEmail = session.user.email?.toLowerCase().trim();
    const sessionUserId = (session.user as any)?.id as string | undefined;
    const dbUser = (sessionEmail || sessionUserId)
      ? await prisma.user.findUnique({
          where: sessionEmail ? { email: sessionEmail } : { id: sessionUserId },
          select: { id: true, role: true, selectedOutletId: true },
        })
      : null;

    if (!dbUser) {
      return NextResponse.json(
        { success: false, error: "User profile not found" },
        { status: 401 }
      );
    }

    const isOwner = order.userId === dbUser.id;
    const isAdmin = dbUser.role === "ADMIN";
    const isKitchenAuthorized =
      dbUser.role === "KITCHEN" && Boolean(dbUser.selectedOutletId && order.outletId === dbUser.selectedOutletId);

    if (!isOwner && !isAdmin && !isKitchenAuthorized) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You are not authorized to view this order" },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true, order: stripSensitiveFields(order) });
  } catch (error: any) {
    return safeErrorResponse(error, "Failed to retrieve order details", 500);
  }
}
