import { NextRequest, NextResponse } from "next/server";
import { customerSession } from "@/lib/customer-session";
import { prisma } from "@/lib/prisma";
import {
  bookConsultation,
  getCustomerConsultations,
  getDietitianConsultations,
} from "@/services/dietitian.service";
import { ConsultationType } from "@prisma/client";
import { z } from "zod";

const bookConsultationSchema = z.object({
  dietitianId: z.string().min(1, "Dietitian ID is required"),
  scheduledDate: z.string().refine((val) => !isNaN(Date.parse(val)), "Valid date is required"),
  timeSlot: z.string().min(1, "Time slot is required"),
  consultationType: z.nativeEnum(ConsultationType).default(ConsultationType.ONLINE),
  primaryConcern: z
    .string()
    .trim()
    .min(5, "Please describe your primary health goal or concern (min 5 chars)")
    .max(1000, "Primary concern is too long"),
  healthNotes: z.string().trim().max(1000).optional(),
  paymentMethod: z.enum(["RAZORPAY", "WALLET"]).default("RAZORPAY"),
});

async function resolveSessionUser(session: any) {
  const email = session?.user?.email?.toLowerCase().trim();
  const id = session?.user?.id as string | undefined;
  if (!email && !id) return null;
  return await prisma.user.findUnique({
    where: email ? { email } : { id },
    select: { id: true, role: true, passBalance: true },
  });
}

export async function GET(req: Request) {
  const session = await customerSession(req);
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: "Authentication required to view consultations." },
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
    if (dbUser.role === "DIETITIAN") {
      const consultations = await getDietitianConsultations(dbUser.id);
      return NextResponse.json({
        success: true,
        consultations,
        walletBalance: dbUser.passBalance ?? 0,
      });
    } else {
      const consultations = await getCustomerConsultations(dbUser.id);
      return NextResponse.json({
        success: true,
        consultations,
        walletBalance: dbUser.passBalance ?? 0,
      });
    }
  } catch (error: any) {
    console.error("[API /api/consultations GET] Error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to load consultations." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const session = await customerSession(req);
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: "Please sign in to your NutriBooth account to book an appointment." },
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
    const json = await req.json();
    const parsed = bookConsultationSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.errors.map((e) => e.message).join(", "),
        },
        { status: 400 }
      );
    }

    const {
      dietitianId,
      scheduledDate,
      timeSlot,
      consultationType,
      primaryConcern,
      healthNotes,
      paymentMethod,
    } = parsed.data;

    const result = await bookConsultation({
      customerId: dbUser.id,
      dietitianId,
      scheduledDate: new Date(scheduledDate),
      timeSlot,
      consultationType,
      primaryConcern,
      healthNotes,
      paymentMethod,
    });

    return NextResponse.json({
      success: true,
      consultation: result.consultation,
      paymentMethod: result.paymentMethod,
      razorpay: result.razorpay,
    });
  } catch (error: any) {
    console.error("[API /api/consultations POST] Error:", error);
    const msg = error?.message || "Failed to book consultation.";
    const isConflict =
      msg.includes("already been booked") ||
      msg.includes("reserved") ||
      msg.includes("conflict");
    const isGatewayUnavailable = msg.includes("not configured");

    return NextResponse.json(
      { success: false, error: isConflict ? "Slot already reserved" : isGatewayUnavailable ? "Payment unavailable" : "Check your consultation date and slot" },
      { status: isConflict ? 409 : isGatewayUnavailable ? 503 : 400 }
    );
  }
}
