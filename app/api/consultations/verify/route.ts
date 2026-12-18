import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  markConsultationPaymentFailedOrCancelled,
  verifyConsultationPayment,
} from "@/services/dietitian.service";
import { z } from "zod";

const verifySchema = z.object({
  consultationId: z.string().min(1, "Consultation ID is required"),
  action: z.enum(["VERIFY", "FAILED", "CANCELLED"]).default("VERIFY"),
  reason: z.string().trim().max(500).optional(),
  razorpayOrderId: z.string().optional(),
  razorpayPaymentId: z.string().optional(),
  razorpaySignature: z.string().optional(),
  razorpay_order_id: z.string().optional(),
  razorpay_payment_id: z.string().optional(),
  razorpay_signature: z.string().optional(),
});

async function resolveSessionUser(session: any) {
  const email = session?.user?.email?.toLowerCase().trim();
  const id = session?.user?.id as string | undefined;
  if (!email && !id) return null;
  return await prisma.user.findUnique({
    where: email ? { email } : { id },
    select: { id: true, role: true },
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: "Authentication required." },
      { status: 401 }
    );
  }

  const dbUser = await resolveSessionUser(session);
  if (!dbUser) {
    return NextResponse.json(
      { success: false, error: "Authenticated user profile not found." },
      { status: 401 }
    );
  }

  try {
    const json = await req.json().catch(() => ({}));
    const parsed = verifySchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.errors.map((e) => e.message).join(", "),
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    if (data.action === "FAILED" || data.action === "CANCELLED") {
      const result = await markConsultationPaymentFailedOrCancelled({
        consultationId: data.consultationId,
        customerId: dbUser.id,
        outcome: data.action,
        reason: data.reason,
      });

      return NextResponse.json({
        success: true,
        consultation: result.consultation,
        updated: result.updated,
      });
    }

    const razorpayOrderId = data.razorpayOrderId || data.razorpay_order_id || "";
    const razorpayPaymentId = data.razorpayPaymentId || data.razorpay_payment_id || "";
    const razorpaySignature = data.razorpaySignature || data.razorpay_signature || "";

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        {
          success: false,
          error: "razorpayOrderId, razorpayPaymentId, and razorpaySignature are required.",
        },
        { status: 400 }
      );
    }

    const result = await verifyConsultationPayment({
      consultationId: data.consultationId,
      customerId: dbUser.id,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    return NextResponse.json({
      success: true,
      consultation: result.consultation,
      alreadyVerified: result.alreadyVerified,
    });
  } catch (error: any) {
    console.error("[API /api/consultations/verify POST] Error:", error);
    const msg = error?.message || "Failed to verify consultation payment.";
    const status = msg.startsWith("Forbidden")
      ? 403
      : msg.includes("not found")
      ? 404
      : msg.includes("not configured")
      ? 503
      : msg.includes("cannot be verified") || msg.includes("changed")
      ? 409
      : 400;

    return NextResponse.json(
      { success: false, error: msg },
      { status }
    );
  }
}
