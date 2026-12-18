import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getConsultationMessages,
  sendConsultationMessage,
} from "@/services/dietitian.service";
import { z } from "zod";

const isValidImageUrl = (val: string) => {
  if (val.startsWith("/") && !val.startsWith("//") && !val.startsWith("/\\")) {
    return true;
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
};

const messageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(2000, "Message must not exceed 2000 characters"),
  imageUrl: z
    .string()
    .trim()
    .max(2048, "Image URL must not exceed 2048 characters")
    .refine((val) => val === "" || isValidImageUrl(val), {
      message: "Image URL must be an http(s) URL or a relative path",
    })
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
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
      { success: false, error: "Authentication required to view messages." },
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
    const messages = await getConsultationMessages(params.id, dbUser.id, dbUser.role);
    return NextResponse.json({ success: true, messages });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to load messages." },
      { status: 403 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json(
      { success: false, error: "Authentication required to send messages." },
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
    const json = await req.json();
    const parsed = messageSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.errors[0]?.message || "Invalid message." },
        { status: 400 }
      );
    }

    const { content, imageUrl } = parsed.data;

    const message = await sendConsultationMessage({
      consultationId: params.id,
      senderId: dbUser.id,
      senderRole: dbUser.role,
      content,
      imageUrl,
    });

    return NextResponse.json({ success: true, message });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to send message." },
      { status: 403 }
    );
  }
}
