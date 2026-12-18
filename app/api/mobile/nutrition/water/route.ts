import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { safeErrorResponse } from "@/lib/api-security";
import { isValidDateKey } from "@/services/nutrition-goal.service";

export const dynamic = "force-dynamic";

const mobileWaterSchema = z.object({
  amountMl: z.coerce.number().finite().min(-15000).max(15000).optional(),
  amount: z.coerce.number().finite().min(-15000).max(15000).optional(),
  waterMl: z.coerce.number().finite().min(0).max(15000).optional(),
  totalMl: z.coerce.number().finite().min(0).max(15000).optional(),
  dateKey: z.string().trim().max(20).optional(),
  dateStr: z.string().trim().max(20).optional(),
  date: z.string().trim().max(20).optional(),
  action: z.string().trim().max(20).optional(),
  mode: z.string().trim().max(20).optional(),
  isDelta: z.boolean().optional(),
  delta: z.boolean().optional(),
});

function getTodayDateKey(timeZone = "Asia/Kolkata"): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

/**
 * POST /api/mobile/nutrition/water
 * Upserts water intake for a specific date in Neon PostgreSQL.
 * Supports relative increments (+250ml, +500ml) or absolute updates.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = authUser.id;

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const parsed = mobileWaterSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message || "Invalid water intake payload",
        },
        { status: 400 }
      );
    }

    const body = parsed.data;

    const rawDateKey = (body.dateKey || body.dateStr || body.date || "").trim();
    if (rawDateKey && !isValidDateKey(rawDateKey)) {
      return NextResponse.json(
        { success: false, error: "Invalid dateKey format. Expected YYYY-MM-DD." },
        { status: 400 }
      );
    }
    const dateKey = rawDateKey || getTodayDateKey();

    // Check existing water log for date
    const existing = await withDbRetry(() =>
      prisma.waterLog.findUnique({
        where: {
          userId_dateKey: {
            userId,
            dateKey,
          },
        },
      })
    );

    const isExplicitSet =
      body.action === "set" ||
      body.mode === "set" ||
      body.isDelta === false ||
      body.delta === false ||
      typeof body.totalMl === "number";

    let finalAmount = 0;

    if (typeof body.totalMl === "number") {
      finalAmount = Math.round(Math.min(15000, Math.max(0, body.totalMl)));
    } else if (isExplicitSet) {
      const setAmount = body.waterMl ?? body.amountMl ?? body.amount;
      if (setAmount === undefined) {
        return NextResponse.json(
          { success: false, error: "Water amount is required when mode is 'set'" },
          { status: 400 }
        );
      }
      finalAmount = Math.round(Math.min(15000, Math.max(0, setAmount)));
    } else {
      // Treat as delta adjustment (+250ml, +500ml, or negative undo e.g. -250ml), clamped to [0, 15000]
      const deltaAmount = body.amountMl ?? body.amount ?? body.waterMl ?? 250;
      finalAmount = Math.round(
        Math.min(15000, Math.max(0, (existing?.amountMl || 0) + deltaAmount))
      );
    }

    // Upsert WaterLog
    const waterLog = await withDbRetry(() =>
      prisma.waterLog.upsert({
        where: {
          userId_dateKey: {
            userId,
            dateKey,
          },
        },
        create: {
          userId,
          dateKey,
          amountMl: finalAmount,
          loggedAt: new Date(),
        },
        update: {
          amountMl: finalAmount,
          loggedAt: new Date(),
        },
      })
    );

    // Keep DailyHealthMetric hydrationMl synchronized if record exists
    try {
      await withDbRetry(() =>
        prisma.dailyHealthMetric.upsert({
          where: {
            userId_dateKey: {
              userId,
              dateKey,
            },
          },
          create: {
            userId,
            dateKey,
            hydrationMl: finalAmount,
            waterIntakeMl: finalAmount,
            source: "Mobile Hydration Tracker",
          },
          update: {
            hydrationMl: finalAmount,
            waterIntakeMl: finalAmount,
          },
        })
      );
    } catch (syncErr) {
      // Non-fatal telemetry sync error
    }

    return NextResponse.json({
      success: true,
      waterLog: {
        id: waterLog.id,
        userId: waterLog.userId,
        dateKey: waterLog.dateKey,
        amountMl: waterLog.amountMl,
        loggedAt: waterLog.loggedAt.toISOString(),
      },
      totalMl: waterLog.amountMl,
      amountMl: waterLog.amountMl,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update water intake", 500);
  }
}
