import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getConsultationById,
  updateConsultationStatus,
} from "@/services/dietitian.service";
import { ConsultationStatus } from "@prisma/client";
import { z } from "zod";

const updateConsultationSchema = z.object({
  status: z.nativeEnum(ConsultationStatus),
  reason: z.string().trim().max(500, "Cancellation reason must not exceed 500 characters").optional(),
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

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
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
      { success: false, error: "User profile not found." },
      { status: 401 }
    );
  }

  try {
    const consultation = await getConsultationById(params.id, dbUser.id, dbUser.role);
    if (!consultation) {
      return NextResponse.json(
        { success: false, error: "Consultation not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, consultation });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load consultation." },
      { status: 403 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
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
      { success: false, error: "User profile not found." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const parsed = updateConsultationSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.errors[0]?.message || "Valid consultation status is required." },
        { status: 400 }
      );
    }

    const updated = await updateConsultationStatus(
      params.id,
      dbUser.id,
      dbUser.role,
      parsed.data.status,
      parsed.data.reason
    );

    return NextResponse.json({ success: true, consultation: updated });
  } catch (error: any) {
    const msg = error?.message || "Failed to update consultation status.";
    const status =
      msg.startsWith("Forbidden") || msg.startsWith("Unauthorized")
        ? 403
        : msg.includes("not found")
        ? 404
        : 400;
    return NextResponse.json(
      { success: false, error: msg },
      { status }
    );
  }
}
