import { getUserActiveSubscription } from "@/services/subscription-entitlement.service";
import { NextRequest, NextResponse } from "next/server";
import { encode } from "next-auth/jwt";
import { prisma, withDbRetry } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { AUTH_SECRET, stampMobileTokenVersion } from "@/lib/mobile-auth";
import { calculateBaselineGoals } from "@/lib/nutrition-baseline";
import {
  checkDistributedRateLimit,
  getClientIp,
  resetDistributedRateLimit,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/mobile/auth/login
 * Authenticates athlete using email or phone and password.
 * Returns JWT token + user profile with goals and passBalance.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const rawIdentifier = (body.email || body.emailOrPhone || body.phone || body.username || "").trim();
    const password = body.password || "";

    const clientIp = getClientIp(req);
    const rateLimitKey = `mobile-login:${clientIp}:${rawIdentifier.toLowerCase()}`;
    const rateLimit = await checkDistributedRateLimit({
      key: rateLimitKey,
      maxRequests: 5,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many login attempts. Please wait 15 minutes." },
        {
          status: 429,
          headers: { "Retry-After": Math.ceil(rateLimit.resetMs / 1000).toString() },
        }
      );
    }

    if (!rawIdentifier) {
      return NextResponse.json(
        { success: false, error: "Email or phone number is required" },
        { status: 400 }
      );
    }

    if (!password) {
      return NextResponse.json(
        { success: false, error: "Password is required" },
        { status: 400 }
      );
    }

    const email = (body.email ? String(body.email) : rawIdentifier).trim().toLowerCase();
    const phone = rawIdentifier;

    // Find user in Prisma
    const user = await withDbRetry(() =>
      prisma.user.findFirst({
        where: {
          OR: [
            { email },
            { phone },
          ],
        },
        include: {
          nutritionGoal: true,
          selectedOutlet: {
            select: {
              id: true,
              name: true,
              address: true,
            },
          },
        },
      })
    );

    if (!user || !user.passwordHash) {
      return NextResponse.json(
        { success: false, error: "Invalid email/phone or password" },
        { status: 401 }
      );
    }

    const isValid = verifyPassword(password, user.passwordHash);

    if (!isValid) {
      return NextResponse.json(
        { success: false, error: "Invalid email/phone or password" },
        { status: 401 }
      );
    }

    if ((user as any).isActive === false) {
      return NextResponse.json(
        { success: false, error: "This account has been deactivated. Please contact support." },
        { status: 403 }
      );
    }

    await resetDistributedRateLimit(rateLimitKey);

    if (!AUTH_SECRET) {
      return NextResponse.json(
        { success: false, error: "Server authentication secret is not configured" },
        { status: 500 }
      );
    }

    // Generate JWT token with tokenVersion stamped for future revocation support
    const token = await encode({
      token: {
        id: user.id,
        sub: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tokenVersion: stampMobileTokenVersion(user as { tokenVersion?: number | null }),
      },
      secret: AUTH_SECRET,
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    const nameParts = (user.name || "Nutri Member").trim().split(" ");
    const avatarInitials =
      nameParts.length >= 2
        ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
        : (user.name || user.email || "NF").substring(0, 2).toUpperCase();

    let goal = user.nutritionGoal;
    const baseline = calculateBaselineGoals({
      weightKg: user.weightKg,
      heightCm: user.heightCm,
      sex: user.sex,
      dateOfBirth: user.dateOfBirth,
      workoutFrequency: user.workoutFrequency,
      primaryGoal: user.primaryGoal,
      customDailyProteinGoal: user.customDailyProteinGoal,
      proteinGoalGrams: user.proteinGoalGrams,
    });

    if (!goal) {
      // Calculate and persist baseline nutrition goals in Neon Postgres if not yet saved
      try {
        goal = await withDbRetry(() =>
          prisma.nutritionGoal.create({
            data: {
              userId: user.id,
              dailyCalorieGoal: baseline.dailyCalorieGoal,
              proteinGoal: baseline.proteinGoal,
              carbohydrateGoal: baseline.carbohydrateGoal,
              fatGoal: baseline.fatGoal,
              calorieTarget: baseline.dailyCalorieGoal,
              proteinTarget: baseline.proteinGoal,
              carbsTarget: baseline.carbohydrateGoal,
              fatsTarget: baseline.fatGoal,
              waterGoalMl: baseline.waterGoalMl,
              onboardingCompleted: true,
              sex: user.sex,
              dateOfBirth: user.dateOfBirth,
              heightCm: user.heightCm,
              weightKg: user.weightKg,
              workoutFrequency: user.workoutFrequency,
              primaryGoal: user.primaryGoal,
              desiredTargetWeightKg: user.desiredTargetWeightKg,
              goalDays: user.goalDays,
              goalPace: user.goalPace,
              dietPreference: user.dietPreference,
              barriers: user.barriers,
              accomplishments: user.accomplishments,
              dietitianConsulted: user.dietitianConsulted,
              calorieRollover: user.calorieRollover,
              notificationsEnabled: user.notificationsEnabled,
            },
          })
        );
      } catch {
        // Fallback: fetch again in case created concurrently
        goal = await withDbRetry(() =>
          prisma.nutritionGoal.findUnique({ where: { userId: user.id } })
        );
      }
    }

    const targetCalories =
      goal?.calorieTarget || goal?.dailyCalorieGoal || baseline.dailyCalorieGoal;
    const targetProtein =
      goal?.proteinTarget ||
      goal?.proteinGoal ||
      user.customDailyProteinGoal ||
      user.proteinGoalGrams ||
      baseline.proteinGoal;
    const targetCarbs =
      goal?.carbsTarget || goal?.carbohydrateGoal || baseline.carbohydrateGoal;
    const targetFat =
      goal?.fatsTarget || goal?.fatGoal || baseline.fatGoal;
    const targetWater =
      goal?.waterGoalMl || baseline.waterGoalMl;

    const targets = {
      calories: targetCalories,
      calorieTarget: targetCalories,
      dailyCalorieGoal: targetCalories,
      protein: targetProtein,
      proteinTarget: targetProtein,
      proteinGrams: targetProtein,
      proteinGoal: targetProtein,
      carbs: targetCarbs,
      carbsTarget: targetCarbs,
      carbsGrams: targetCarbs,
      carbohydrateGoal: targetCarbs,
      fat: targetFat,
      fatsTarget: targetFat,
      fatGrams: targetFat,
      fatGoal: targetFat,
      waterMl: targetWater,
      waterGoalMl: targetWater,
    };

    return NextResponse.json({
      success: true,
      token,
      jwt: token,
      nutritionGoal: goal,
      goals: goal,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone || null,
        membershipTier: (await getUserActiveSubscription(user.id))?.plan.planType || "MEMBER",
        homeKiosk: user.selectedOutlet?.name ?? null,
        selectedGymId: user.selectedGymId || null,
        selectedOutletId: user.selectedOutletId || null,
        passBalance: user.passBalance ?? 0,
        memberCode: `NF-${user.id.substring(0, 6).toUpperCase()}`,
        avatarInitials,
        sex: user.sex,
        dateOfBirth: user.dateOfBirth,
        heightCm: user.heightCm,
        weightKg: user.weightKg,
        workoutFrequency: user.workoutFrequency,
        primaryGoal: user.primaryGoal,
        desiredTargetWeightKg: user.desiredTargetWeightKg,
        goalDays: user.goalDays,
        goalPace: user.goalPace,
        dietPreference: user.dietPreference,
        barriers: user.barriers,
        accomplishments: user.accomplishments,
        dietitianConsulted: user.dietitianConsulted,
        calorieRollover: user.calorieRollover,
        notificationsEnabled: user.notificationsEnabled,
        expoPushToken: user.expoPushToken || null,
        targets,
        goals: goal,
        nutritionGoal: goal,
      },
    });
  } catch (error: any) {
    console.error("[Mobile Auth Login Error]:", error);
    return NextResponse.json(
      { success: false, error: "Failed to authenticate" },
      { status: 500 }
    );
  }
}
