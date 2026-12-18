import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function getLocalDateString(date = new Date(), timeZone = "Asia/Kolkata"): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date);
}

/**
 * Zod schema for health telemetry payload.
 * Explicitly allows 0 for all numeric telemetry values with bounded physiological limits.
 */
const healthSyncSchema = z.object({
  date: z.string().trim().max(64).optional(),
  dateKey: z.string().trim().max(64).optional(),
  syncedAt: z.string().trim().max(64).optional(),
  steps: z.coerce
    .number({ invalid_type_error: "steps must be a number" })
    .finite()
    .min(0, "steps cannot be negative")
    .max(200000, "steps exceeds daily maximum")
    .default(0),
  activeCalories: z.coerce
    .number({ invalid_type_error: "activeCalories must be a number" })
    .finite()
    .min(0, "activeCalories cannot be negative")
    .max(20000, "activeCalories exceeds daily maximum")
    .default(0),
  heartRate: z.coerce
    .number({ invalid_type_error: "heartRate must be a number" })
    .finite()
    .min(0, "heartRate cannot be negative")
    .max(250, "heartRate exceeds physiological maximum")
    .default(0),
  distanceMeters: z.coerce
    .number({ invalid_type_error: "distanceMeters must be a number" })
    .finite()
    .min(0, "distanceMeters cannot be negative")
    .max(500000, "distanceMeters exceeds daily maximum")
    .default(0),
  restingCalories: z.coerce
    .number({ invalid_type_error: "restingCalories must be a number" })
    .finite()
    .min(0, "restingCalories cannot be negative")
    .max(10000, "restingCalories exceeds daily maximum")
    .optional()
    .default(0),
  totalCalories: z.coerce
    .number({ invalid_type_error: "totalCalories must be a number" })
    .finite()
    .min(0, "totalCalories cannot be negative")
    .max(30000, "totalCalories exceeds daily maximum")
    .optional(),
  avgHeartRate: z.coerce
    .number({ invalid_type_error: "avgHeartRate must be a number" })
    .finite()
    .min(0, "avgHeartRate cannot be negative")
    .max(250, "avgHeartRate exceeds physiological maximum")
    .optional(),
  workoutsCount: z.coerce
    .number({ invalid_type_error: "workoutsCount must be a number" })
    .finite()
    .min(0, "workoutsCount cannot be negative")
    .max(100, "workoutsCount exceeds daily maximum")
    .optional()
    .default(0),
  hydrationMl: z.coerce
    .number({ invalid_type_error: "hydrationMl must be a number" })
    .finite()
    .min(0, "hydrationMl cannot be negative")
    .max(20000, "hydrationMl exceeds daily maximum")
    .optional()
    .default(0),
  source: z.string().trim().max(100).optional().default("Native Health Bridge"),
});

const batchHealthSyncSchema = z.object({
  summaries: z.array(healthSyncSchema).min(1).max(30),
});

function normalizeHealthPayload(raw: any) {
  if (!raw || typeof raw !== "object") return {};
  // Strip any client-supplied userId/id; identity is always derived from verified auth token
  const { userId: _ignoredUserId, id: _ignoredId, ...safeRaw } = raw;
  return {
    ...safeRaw,
    steps: safeRaw.steps ?? safeRaw.stepCount ?? 0,
    activeCalories:
      safeRaw.activeCalories ?? safeRaw.activeCals ?? safeRaw.activeBurn ?? 0,
    heartRate:
      safeRaw.heartRate ?? safeRaw.avgHeartRate ?? safeRaw.bpm ?? 0,
    distanceMeters: safeRaw.distanceMeters ?? safeRaw.distance ?? 0,
    date: safeRaw.date ?? safeRaw.dateKey ?? safeRaw.syncedAt,
  };
}

function resolveDateKey(input: { date?: string; dateKey?: string }): string {
  const rawDate = input.date || input.dateKey;
  if (rawDate && /^\d{4}-\d{2}-\d{2}/.test(String(rawDate))) {
    return String(rawDate).substring(0, 10);
  }
  return getLocalDateString();
}

type HealthSyncInput = z.infer<typeof healthSyncSchema>;

/**
 * GET /api/mobile/health-sync?date=YYYY-MM-DD
 * Retrieves the latest synced health telemetry stored for the current user in Neon Postgres.
 */
export async function GET(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    let user = null;

    if (authUser) {
      user = await withDbRetry(() =>
        prisma.user.findUnique({
          where: { id: authUser.id },
          select: { id: true, name: true, email: true },
        })
      );
    }

    if (!user) {
      const session = await getServerSession(authOptions);
      const email = session?.user?.email;
      if (email) {
        user = await withDbRetry(() =>
          prisma.user.findUnique({
            where: { email: email.toLowerCase().trim() },
            select: { id: true, name: true, email: true },
          })
        );
      }
    }

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const dateParam = searchParams.get("date");
    const daysParam = Number(searchParams.get("days") || 0);
    const historyDays = Number.isFinite(daysParam) && daysParam > 0
      ? Math.min(30, Math.floor(daysParam))
      : 0;
    const todayStr = getLocalDateString();
    const targetDateKey =
      dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
        ? dateParam
        : todayStr;

    // Fetch metric (and optional lookback history) from Neon Postgres
    const [metric, history] = await withDbRetry(() =>
      Promise.all([
        prisma.dailyHealthMetric.findFirst({
          where: {
            userId: user.id,
            ...(dateParam ? { dateKey: targetDateKey } : {}),
          },
          orderBy: { dateKey: "desc" },
        }),
        historyDays > 0
          ? prisma.dailyHealthMetric.findMany({
              where: { userId: user.id },
              orderBy: { dateKey: "desc" },
              take: historyDays,
              select: {
                dateKey: true,
                steps: true,
                activeCalories: true,
                restingCalories: true,
                totalCalories: true,
                avgHeartRate: true,
                distanceMeters: true,
                workoutsCount: true,
                hydrationMl: true,
                source: true,
                syncedAt: true,
              },
            })
          : Promise.resolve([]),
      ])
    );

    return NextResponse.json({
      success: true,
      metric,
      ...(historyDays > 0 ? { history } : {}),
      user: {
        id: user.id,
        name: user.name,
      },
      latestTelemetry: metric
        ? {
            date: metric.dateKey,
            dateKey: metric.dateKey,
            steps: metric.steps,
            activeCalories: metric.activeCalories,
            restingCalories: metric.restingCalories,
            totalCalories: metric.totalCalories,
            heartRate: metric.avgHeartRate,
            avgHeartRate: metric.avgHeartRate,
            distanceMeters: metric.distanceMeters ?? 0,
            workoutsCount: metric.workoutsCount,
            hydrationMl: metric.hydrationMl,
            source: metric.source,
            syncedAt: metric.syncedAt,
          }
        : {
            date: targetDateKey,
            dateKey: targetDateKey,
            steps: 0,
            activeCalories: 0,
            restingCalories: 0,
            totalCalories: 0,
            heartRate: 0,
            avgHeartRate: 0,
            distanceMeters: 0,
            workoutsCount: 0,
            hydrationMl: 0,
            source: "Native Health Bridge",
            syncedAt: null,
          },
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to retrieve health telemetry", 500);
  }
}

/**
 * POST /api/mobile/health-sync
 * Accepts { date, steps, activeCalories, heartRate, distanceMeters } (explicitly allowing 0 in Zod validation),
 * upserts DailyHealthMetric in Neon Postgres for authenticated userId and date, and returns { success: true, metric }.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Authenticate via Bearer JWT (lib/mobile-auth.ts)
    const authUser = await getMobileAuthUser(req);
    let targetUser = null;

    if (authUser) {
      targetUser = await withDbRetry(() =>
        prisma.user.findUnique({
          where: { id: authUser.id },
          select: { id: true, name: true, email: true },
        })
      );
    }

    if (!targetUser) {
      const session = await getServerSession(authOptions);
      const email = session?.user?.email;
      if (email) {
        targetUser = await withDbRetry(() =>
          prisma.user.findUnique({
            where: { email: email.toLowerCase().trim() },
            select: { id: true, name: true, email: true },
          })
        );
      }
    }

    if (!targetUser) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    // 2. Parse and validate request body (supports single summary or batch summaries[])
    let rawBody: any;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { success: false, error: "Health sync payload must be a JSON object" },
        { status: 400 }
      );
    }
    if (JSON.stringify(rawBody).length > 32768) {
      return NextResponse.json(
        { success: false, error: "Health sync payload exceeds maximum size" },
        { status: 413 }
      );
    }

    if (Array.isArray(rawBody?.summaries)) {
      const normalizedSummaries = rawBody.summaries.map(normalizeHealthPayload);
      const batchParsed = batchHealthSyncSchema.safeParse({
        summaries: normalizedSummaries,
      });
      if (!batchParsed.success) {
        return NextResponse.json(
          {
            success: false,
            error: "Invalid batch health sync payload",
            details: batchParsed.error.flatten(),
          },
          { status: 400 }
        );
      }

      const syncedAt = new Date();
      const upsertedMetrics = await withDbRetry(() =>
        prisma.$transaction(
          batchParsed.data.summaries.map((item) => {
            const dateKey = resolveDateKey(item);
            const totalCalories =
              item.totalCalories ?? (item.activeCalories + (item.restingCalories ?? 0));
            const sanitizedMeta = JSON.stringify({
              dateKey,
              source: item.source || "Native Health Bridge",
              syncedAt: item.syncedAt || syncedAt.toISOString(),
            });

            return prisma.dailyHealthMetric.upsert({
              where: {
                userId_dateKey: {
                  userId: targetUser.id,
                  dateKey,
                },
              },
              create: {
                userId: targetUser.id,
                dateKey,
                steps: Math.round(item.steps),
                activeCalories: item.activeCalories,
                restingCalories: item.restingCalories ?? 0,
                totalCalories,
                avgHeartRate: item.heartRate,
                distanceMeters: item.distanceMeters,
                workoutsCount: Math.round(item.workoutsCount ?? 0),
                hydrationMl: item.hydrationMl ?? 0,
                source: item.source || "Native Health Bridge",
                rawPayload: sanitizedMeta,
                syncedAt,
              },
              update: {
                steps: Math.round(item.steps),
                activeCalories: item.activeCalories,
                restingCalories: item.restingCalories ?? 0,
                totalCalories,
                avgHeartRate: item.heartRate,
                distanceMeters: item.distanceMeters,
                workoutsCount: Math.round(item.workoutsCount ?? 0),
                hydrationMl: item.hydrationMl ?? 0,
                source: item.source || "Native Health Bridge",
                rawPayload: sanitizedMeta,
                syncedAt,
              },
            });
          })
        )
      );

      return NextResponse.json({
        success: true,
        syncedCount: upsertedMetrics.length,
        metrics: upsertedMetrics,
      });
    }

    const normalizedBody = normalizeHealthPayload(rawBody);
    const parseResult = healthSyncSchema.safeParse(normalizedBody);
    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid health sync payload",
          details: parseResult.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      steps,
      activeCalories,
      heartRate,
      distanceMeters,
      restingCalories,
      workoutsCount,
      hydrationMl,
      source,
    } = parseResult.data;

    const totalCalories =
      parseResult.data.totalCalories ??
      (activeCalories + (restingCalories ?? 0));

    const dateKey = resolveDateKey(parseResult.data);
    const sanitizedMeta = JSON.stringify({
      dateKey,
      source: source || "Native Health Bridge",
      syncedAt: parseResult.data.syncedAt || new Date().toISOString(),
    });

    const boundedRawPayload = JSON.stringify(parseResult.data);

    // 3. Upsert DailyHealthMetric in Neon Postgres for authenticated userId and date
    const metric = await withDbRetry(() =>
      prisma.dailyHealthMetric.upsert({
        where: {
          userId_dateKey: {
            userId: targetUser.id,
            dateKey,
          },
        },
        create: {
          userId: targetUser.id,
          dateKey,
          steps: Math.round(steps),
          activeCalories,
          restingCalories: restingCalories ?? 0,
          totalCalories,
          avgHeartRate: heartRate,
          distanceMeters,
          workoutsCount: Math.round(workoutsCount ?? 0),
          hydrationMl: hydrationMl ?? 0,
          source: source || "Native Health Bridge",
          rawPayload: sanitizedMeta,
          syncedAt: new Date(),
        },
        update: {
          steps: Math.round(steps),
          activeCalories,
          restingCalories: restingCalories ?? 0,
          totalCalories,
          avgHeartRate: heartRate,
          distanceMeters,
          workoutsCount: Math.round(workoutsCount ?? 0),
          hydrationMl: hydrationMl ?? 0,
          source: source || "Native Health Bridge",
          rawPayload: sanitizedMeta,
          syncedAt: new Date(),
        },
      })
    );

    // 4. Return { success: true, metric }
    return NextResponse.json({
      success: true,
      metric,
      telemetry: {
        date: metric.dateKey,
        dateKey: metric.dateKey,
        steps: metric.steps,
        activeCalories: metric.activeCalories,
        heartRate: metric.avgHeartRate,
        avgHeartRate: metric.avgHeartRate,
        distanceMeters: metric.distanceMeters ?? 0,
        restingCalories: metric.restingCalories,
        totalCalories: metric.totalCalories,
        workoutsCount: metric.workoutsCount,
        hydrationMl: metric.hydrationMl,
        source: metric.source,
        syncedAt: metric.syncedAt,
      },
      message: `Successfully synced ${steps.toLocaleString()} steps and ${activeCalories} kcal active burn for ${dateKey} to Neon Postgres`,
    });
  } catch (error: unknown) {
    return safeErrorResponse(
      error,
      "Failed to persist health telemetry to Neon Postgres",
      500
    );
  }
}
