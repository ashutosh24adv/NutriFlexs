import { NextResponse } from "next/server";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { prisma } from "@/lib/prisma";

// tokenVersion is account-wide, so this revokes sessions on all devices.
export async function POST(req: Request) {
  if (!req.headers.get("authorization")?.startsWith("Bearer ")) {
    return NextResponse.json({ success: false }, { status: 401 });
  }
  const user = await getMobileAuthUser(req);
  if (!user) return NextResponse.json({ success: false }, { status: 401 });
  await prisma.user.update({ where: { id: user.id }, data: { tokenVersion: { increment: 1 } } });
  return NextResponse.json({ success: true });
}
