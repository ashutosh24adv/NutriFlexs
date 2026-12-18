import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveAuthUser } from "@/lib/rewards-auth";
import { updateKitchenOrderStatusWithInventory } from "@/services/kitchen-orders.service";
import { OrderStatus } from "@prisma/client";

async function resolveDbOrderUser(request: Request) {
  const authUser = await resolveAuthUser(request);
  if (!authUser) {
    return {
      error: NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      ),
    };
  }

  const email = authUser.email?.toLowerCase().trim();
  const dbUser = (authUser.id || email)
    ? await prisma.user.findUnique({
        where: authUser.id ? { id: authUser.id } : { email },
        select: { id: true, role: true, selectedOutletId: true },
      })
    : null;

  if (!dbUser) {
    return {
      error: NextResponse.json(
        { success: false, error: "User profile not found" },
        { status: 401 }
      ),
    };
  }

  return { dbUser };
}

function mapStatusError(error: any) {
  console.error("Order status update error:", error);
  const msg = error?.message || "Failed to update order status";
  const statusCode =
    msg.startsWith("Unauthorized") || msg.startsWith("Forbidden")
      ? 403
      : msg.includes("not found")
      ? 404
      : msg.startsWith("Cannot ") || msg.includes("concurrently") || msg.startsWith("Invalid")
      ? 400
      : 500;
  return NextResponse.json({ success: false, error: msg }, { status: statusCode });
}

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const resolved = await resolveDbOrderUser(request);
    if (resolved.error) return resolved.error;
    const { dbUser } = resolved;

    const order = await prisma.order.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        orderNumber: true,
        userId: true,
        outletId: true,
        status: true,
        paymentStatus: true,
        estimatedPrepMinutes: true,
        updatedAt: true,
        createdAt: true,
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    const isOwner = order.userId === dbUser.id;
    const isAdmin = dbUser.role === "ADMIN";
    const isKitchenAuthorized =
      dbUser.role === "KITCHEN" &&
      Boolean(dbUser.selectedOutletId && order.outletId === dbUser.selectedOutletId);

    if (!isOwner && !isAdmin && !isKitchenAuthorized) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You are not authorized to view this order" },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      estimatedPrepMinutes: order.estimatedPrepMinutes,
      updatedAt: order.updatedAt,
      createdAt: order.createdAt,
    });
  } catch (error: any) {
    return mapStatusError(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const resolved = await resolveDbOrderUser(request);
    if (resolved.error) return resolved.error;
    const { dbUser } = resolved;

    const body = await request.json().catch(() => null);
    const { status, reason } = body || {};
    if (!status || !Object.values(OrderStatus).includes(status as OrderStatus)) {
      return NextResponse.json(
        { success: false, error: "Invalid order status value" },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { id: params.id },
      select: { id: true, userId: true, outletId: true, status: true },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    if (dbUser.role === "KITCHEN" || dbUser.role === "ADMIN") {
      if (dbUser.role === "KITCHEN") {
        const staffOutletId = dbUser.selectedOutletId;
        if (!staffOutletId || order.outletId !== staffOutletId) {
          return NextResponse.json(
            {
              success: false,
              error: "Unauthorized: Kitchen staff can only update orders for their assigned outlet.",
            },
            { status: 403 }
          );
        }
      }

      const result = await updateKitchenOrderStatusWithInventory({
        orderId: params.id,
        newStatus: status as OrderStatus,
        outletId: order.outletId,
        userId: dbUser.id,
        reason,
      });

      return NextResponse.json({ success: true, order: result.order });
    }

    // Customer ownership check for mobile/web customer cancellation
    if (order.userId !== dbUser.id) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You are not authorized to update this order" },
        { status: 403 }
      );
    }

    if (status !== OrderStatus.CANCELLED) {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Kitchen or Admin role required." },
        { status: 403 }
      );
    }

    if (order.status !== OrderStatus.ORDER_PLACED) {
      return NextResponse.json(
        { success: false, error: "Cannot cancel order after kitchen preparation has started" },
        { status: 400 }
      );
    }

    const result = await updateKitchenOrderStatusWithInventory({
      orderId: params.id,
      newStatus: OrderStatus.CANCELLED,
      outletId: order.outletId,
      userId: dbUser.id,
      reason: typeof reason === "string" ? reason : "Cancelled by customer",
    });

    return NextResponse.json({ success: true, order: result.order });
  } catch (error: any) {
    return mapStatusError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const resolved = await resolveDbOrderUser(request);
    if (resolved.error) return resolved.error;
    const { dbUser } = resolved;

    if (dbUser.role !== "KITCHEN" && dbUser.role !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: "Unauthorized. Kitchen or Admin role required." },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => null);
    const { status, reason } = body || {};
    if (!status || !Object.values(OrderStatus).includes(status as OrderStatus)) {
      return NextResponse.json(
        { success: false, error: "Invalid order status value" },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { id: params.id },
      select: { id: true, outletId: true },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    // Server-side outlet authorization for Kitchen staff using authoritative DB assignment
    if (dbUser.role === "KITCHEN") {
      const staffOutletId = dbUser.selectedOutletId;

      if (!staffOutletId || order.outletId !== staffOutletId) {
        return NextResponse.json(
          {
            success: false,
            error: "Unauthorized: Kitchen staff can only update orders for their assigned outlet.",
          },
          { status: 403 }
        );
      }
    }

    // Use transaction-safe inventory reservation and consumption lifecycle
    const result = await updateKitchenOrderStatusWithInventory({
      orderId: params.id,
      newStatus: status as OrderStatus,
      outletId: order.outletId,
      userId: dbUser.id,
      reason,
    });

    return NextResponse.json({ success: true, order: result.order });
  } catch (error: any) {
    return mapStatusError(error);
  }
}
