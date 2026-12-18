import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { verifyAndCompletePayment } from "@/services/payment.service";
import { safeErrorResponse, stripSensitiveFields } from "@/lib/api-security";
import { getMobileAuthUser } from "@/lib/mobile-auth";

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    let currentUser = session?.user as any;
    if (!currentUser) {
      const mobileUser = await getMobileAuthUser(request);
      if (mobileUser) {
        currentUser = mobileUser;
      }
    }

    if (!currentUser) {
      return NextResponse.json(
        { success: false, error: "Authentication required to verify payment" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const orderId = body.orderId || body.order_id;
    const razorpayOrderId = body.razorpayOrderId || body.razorpay_order_id;
    const razorpayPaymentId = body.razorpayPaymentId || body.razorpay_payment_id;
    const razorpaySignature = body.razorpaySignature || body.razorpay_signature;

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        {
          success: false,
          error:
            "orderId, razorpayOrderId, razorpayPaymentId, and razorpaySignature are required",
        },
        { status: 400 }
      );
    }

    // Authorization & Ownership Verification
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        userId: true,
        payment: {
          select: { razorpayOrderId: true },
        },
      },
    });

    if (!order) {
      return NextResponse.json(
        { success: false, error: "Order not found" },
        { status: 404 }
      );
    }

    const currentUserId = currentUser?.id;
    const currentUserRole = currentUser?.role;
    const isOwner = Boolean(currentUserId && order.userId === currentUserId);
    const isAdmin = currentUserRole === "ADMIN" || currentUserRole === "SUPER_ADMIN";

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { success: false, error: "Forbidden: You are not authorized to verify this payment" },
        { status: 403 }
      );
    }

    if (
      !order.payment?.razorpayOrderId ||
      razorpayOrderId !== order.payment.razorpayOrderId
    ) {
      return NextResponse.json(
        { success: false, error: "Razorpay order ID mismatch for this order" },
        { status: 400 }
      );
    }

    const result = await verifyAndCompletePayment({
      orderId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    return NextResponse.json({ success: true, ...stripSensitiveFields(result) });
  } catch (error: any) {
    return safeErrorResponse(error, "Payment verification could not be completed", 400);
  }
}
