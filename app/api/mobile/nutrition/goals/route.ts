import { NextRequest, NextResponse } from "next/server";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getMobileAuthUser } from "@/lib/mobile-auth";
import { calculateBaselineGoals } from "@/lib/nutrition-baseline";
import { safeErrorResponse } from "@/lib/api-security";

export const dynamic = "force-dynamic";

function parseBoundedNumber(
  raw: unknown,
  min: number,
  max: number,
  fieldName: string,
  integer = false,
  treatZeroAsUnset = false
): { value?: number; error?: string } {
  if (raw === undefined || raw === null || raw === "") return {};
  const num = Number(raw);
  if (treatZeroAsUnset && num === 0) return {};
  if (!Number.isFinite(num) || num < min || num > max) {
    return { error: `${fieldName} must be a finite number between ${min} and ${max}` };
  }
  return { value: integer ? Math.round(num) : Math.round(num * 10) / 10 };
}

function sanitizeStringArray(raw: unknown): { value?: string[]; error?: string } {
  if (raw === undefined) return {};
  const arr = Array.isArray(raw) ? raw : [raw];
  if (arr.length > 20) {
    return { error: "Array exceeds maximum length of 20 items" };
  }
  const cleaned = arr
    .map((item) => String(item ?? "").trim().slice(0, 120))
    .filter(Boolean);
  return { value: cleaned };
}

/**
 * GET /api/mobile/nutrition/goals
 * Fetches the current athlete's nutrition goals and baseline settings.
 */
export async function GET(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = authUser.id;

    let [goal, user] = await withDbRetry(() =>
      Promise.all([
        prisma.nutritionGoal.findUnique({
          where: { userId },
        }),
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            sex: true,
            dateOfBirth: true,
            heightCm: true,
            weightKg: true,
            workoutFrequency: true,
            primaryGoal: true,
            desiredTargetWeightKg: true,
            goalDays: true,
            goalPace: true,
            dietPreference: true,
            barriers: true,
            accomplishments: true,
            dietitianConsulted: true,
            calorieRollover: true,
            notificationsEnabled: true,
            passBalance: true,
            proteinGoalGrams: true,
            customDailyProteinGoal: true,
          },
        }),
      ])
    );

    const baseline = calculateBaselineGoals({
      weightKg: user?.weightKg,
      heightCm: user?.heightCm,
      sex: user?.sex,
      dateOfBirth: user?.dateOfBirth,
      workoutFrequency: user?.workoutFrequency,
      primaryGoal: user?.primaryGoal,
      customDailyProteinGoal: user?.customDailyProteinGoal,
      proteinGoalGrams: user?.proteinGoalGrams,
    });

    if (!goal && user) {
      try {
        goal = await withDbRetry(() =>
          prisma.nutritionGoal.create({
            data: {
              userId,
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
            },
          })
        );
      } catch {
        goal = await withDbRetry(() =>
          prisma.nutritionGoal.findUnique({ where: { userId } })
        );
      }
    }

    const targetCalories =
      goal?.calorieTarget || goal?.dailyCalorieGoal || baseline.dailyCalorieGoal;
    const targetProtein =
      goal?.proteinTarget ||
      goal?.proteinGoal ||
      user?.customDailyProteinGoal ||
      user?.proteinGoalGrams ||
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
      waterGoal: targetWater,
      sugarTarget: goal?.sugarTarget ?? 35,
      addedSugarTarget: goal?.addedSugarTarget ?? 25,
    };

    const goalWithAlias = goal
      ? {
          ...goal,
          focusAreas: goal.accomplishments ?? [],
          waterGoal: goal.waterGoalMl ?? targetWater,
        }
      : null;

    return NextResponse.json({
      success: true,
      goals: goalWithAlias,
      nutritionGoal: goalWithAlias,
      data: goalWithAlias,
      targets,
      user: user
        ? { ...user, focusAreas: user.accomplishments ?? [] }
        : user,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to fetch nutrition goals", 500);
  }
}

/**
 * Handles upserting NutritionGoal and synchronizing User baseline settings.
 */
async function handleUpsertGoals(req: NextRequest) {
  try {
    const authUser = await getMobileAuthUser(req);
    if (!authUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const userId = authUser.id;

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON payload" }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: "Request body must be a JSON object" }, { status: 400 });
    }

    const targetObj = body.targets || body.goals || body.nutritionGoal || body;

    const calRes = parseBoundedNumber(
      targetObj.dailyCalorieGoal ?? targetObj.calorieTarget ?? targetObj.calories ?? body.dailyCalorieGoal ?? body.calorieTarget ?? body.calories,
      500, 10000, "dailyCalorieGoal", true, true
    );
    if (calRes.error) return NextResponse.json({ success: false, error: calRes.error }, { status: 400 });
    const dailyCalorieGoal = calRes.value;

    const protRes = parseBoundedNumber(
      targetObj.proteinGoal ?? targetObj.proteinTarget ?? targetObj.proteinGrams ?? targetObj.protein ?? body.proteinGoal ?? body.proteinTarget ?? body.proteinGrams ?? body.protein,
      10, 1000, "proteinGoal", false, true
    );
    if (protRes.error) return NextResponse.json({ success: false, error: protRes.error }, { status: 400 });
    const proteinGoal = protRes.value;

    const carbsRes = parseBoundedNumber(
      targetObj.carbohydrateGoal ?? targetObj.carbsTarget ?? targetObj.carbsGrams ?? targetObj.carbs ?? body.carbohydrateGoal ?? body.carbsTarget ?? body.carbs,
      0, 1500, "carbohydrateGoal"
    );
    if (carbsRes.error) return NextResponse.json({ success: false, error: carbsRes.error }, { status: 400 });

    const fatRes = parseBoundedNumber(
      targetObj.fatGoal ?? targetObj.fatsTarget ?? targetObj.fatGrams ?? targetObj.fat ?? body.fatGoal ?? body.fatsTarget ?? body.fat,
      0, 1000, "fatGoal"
    );
    if (fatRes.error) return NextResponse.json({ success: false, error: fatRes.error }, { status: 400 });

    const waterRes = parseBoundedNumber(
      targetObj.waterGoalMl ?? targetObj.waterGoal ?? targetObj.waterMl ?? targetObj.water ?? body.waterGoalMl ?? body.waterGoal ?? body.waterMl ?? body.water,
      250, 15000, "waterGoalMl", true, true
    );
    if (waterRes.error) return NextResponse.json({ success: false, error: waterRes.error }, { status: 400 });
    const waterGoalMl = waterRes.value;

    // When a client sends all-zero unset placeholders for every macro + water field,
    // avoid overwriting carbohydrateGoal/fatGoal with 0.
    const allTargetsZeroOrUnset =
      dailyCalorieGoal === undefined &&
      proteinGoal === undefined &&
      waterGoalMl === undefined &&
      (carbsRes.value === undefined || carbsRes.value === 0) &&
      (fatRes.value === undefined || fatRes.value === 0);
    const carbohydrateGoal = allTargetsZeroOrUnset ? undefined : carbsRes.value;
    const fatGoal = allTargetsZeroOrUnset ? undefined : fatRes.value;

    const sugarRes = parseBoundedNumber(
      targetObj.sugarTarget ?? body.sugarTarget,
      0, 500, "sugarTarget"
    );
    if (sugarRes.error) return NextResponse.json({ success: false, error: sugarRes.error }, { status: 400 });
    const sugarTarget = sugarRes.value;

    const addedSugarRes = parseBoundedNumber(
      targetObj.addedSugarTarget ?? body.addedSugarTarget,
      0, 500, "addedSugarTarget"
    );
    if (addedSugarRes.error) return NextResponse.json({ success: false, error: addedSugarRes.error }, { status: 400 });
    const addedSugarTarget = addedSugarRes.value;

    const onboardingCompleted =
      body.onboardingCompleted !== undefined
        ? Boolean(body.onboardingCompleted)
        : undefined;

    const sex = body.sex !== undefined && body.sex !== null ? String(body.sex).trim().slice(0, 32) : undefined;

    let dateOfBirth: Date | undefined | null = undefined;
    if (body.dateOfBirth !== undefined || body.dob !== undefined || body.birthDate !== undefined) {
      const rawDob = body.dateOfBirth ?? body.dob ?? body.birthDate;
      if (rawDob) {
        const parsed = new Date(rawDob);
        const year = parsed.getUTCFullYear();
        if (isNaN(parsed.getTime()) || year < 1900 || year > new Date().getUTCFullYear()) {
          return NextResponse.json({ success: false, error: "Invalid dateOfBirth" }, { status: 400 });
        }
        dateOfBirth = parsed;
      } else {
        dateOfBirth = null;
      }
    }

    const heightRes = parseBoundedNumber(body.heightCm, 60, 260, "heightCm");
    if (heightRes.error) return NextResponse.json({ success: false, error: heightRes.error }, { status: 400 });
    const heightCm = heightRes.value;

    const weightRes = parseBoundedNumber(body.weightKg, 20, 350, "weightKg");
    if (weightRes.error) return NextResponse.json({ success: false, error: weightRes.error }, { status: 400 });
    const weightKg = weightRes.value;

    const workoutFrequency =
      body.workoutFrequency !== undefined && body.workoutFrequency !== null
        ? String(body.workoutFrequency).trim().slice(0, 64)
        : undefined;

    const primaryGoal =
      body.primaryGoal !== undefined && body.primaryGoal !== null
        ? String(body.primaryGoal).trim().slice(0, 64)
        : undefined;

    const targetWeightRes = parseBoundedNumber(body.desiredTargetWeightKg, 20, 350, "desiredTargetWeightKg");
    if (targetWeightRes.error) return NextResponse.json({ success: false, error: targetWeightRes.error }, { status: 400 });
    const desiredTargetWeightKg = targetWeightRes.value;

    const goalDaysRes = parseBoundedNumber(body.goalDays, 1, 3650, "goalDays", true);
    if (goalDaysRes.error) return NextResponse.json({ success: false, error: goalDaysRes.error }, { status: 400 });
    const goalDays = goalDaysRes.value;

    const goalPace =
      body.goalPace !== undefined && body.goalPace !== null ? String(body.goalPace).trim().slice(0, 64) : undefined;

    const dietPreference =
      body.dietPreference !== undefined && body.dietPreference !== null ? String(body.dietPreference).trim().slice(0, 64) : undefined;

    const barriersRes = sanitizeStringArray(body.barriers);
    if (barriersRes.error) return NextResponse.json({ success: false, error: barriersRes.error }, { status: 400 });
    const barriers = barriersRes.value;

    const accomplishmentsRes = sanitizeStringArray(
      body.accomplishments !== undefined ? body.accomplishments : body.focusAreas
    );
    if (accomplishmentsRes.error) return NextResponse.json({ success: false, error: accomplishmentsRes.error }, { status: 400 });
    const accomplishments = accomplishmentsRes.value;

    const dietitianConsulted =
      body.dietitianConsulted !== undefined && body.dietitianConsulted !== null ? String(body.dietitianConsulted).trim().slice(0, 64) : undefined;

    const calorieRollover =
      body.calorieRollover !== undefined
        ? Boolean(body.calorieRollover)
        : body.calorieRolloverEnabled !== undefined
        ? Boolean(body.calorieRolloverEnabled)
        : undefined;

    const notificationsEnabled =
      body.notificationsEnabled !== undefined ? Boolean(body.notificationsEnabled) : undefined;

    // Fetch existing user and goal to preserve existing targets on partial updates
    const [existingUser, existingGoal] = await withDbRetry(() =>
      Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            sex: true,
            dateOfBirth: true,
            heightCm: true,
            weightKg: true,
            workoutFrequency: true,
            primaryGoal: true,
            desiredTargetWeightKg: true,
            goalDays: true,
            goalPace: true,
            dietPreference: true,
            barriers: true,
            accomplishments: true,
            dietitianConsulted: true,
            calorieRollover: true,
            notificationsEnabled: true,
            proteinGoalGrams: true,
            customDailyProteinGoal: true,
          },
        }),
        prisma.nutritionGoal.findUnique({
          where: { userId },
        }),
      ])
    );

    const baseline = calculateBaselineGoals({
      weightKg: weightKg ?? existingUser?.weightKg,
      heightCm: heightCm ?? existingUser?.heightCm,
      sex: sex ?? existingUser?.sex,
      dateOfBirth: dateOfBirth ?? existingUser?.dateOfBirth,
      workoutFrequency: workoutFrequency ?? existingUser?.workoutFrequency,
      primaryGoal: primaryGoal ?? existingUser?.primaryGoal,
      customDailyProteinGoal: existingUser?.customDailyProteinGoal,
      proteinGoalGrams: existingUser?.proteinGoalGrams,
    });

    const statsChanged =
      (weightKg !== undefined && weightKg !== existingUser?.weightKg) ||
      (heightCm !== undefined && heightCm !== existingUser?.heightCm) ||
      (sex !== undefined && sex !== existingUser?.sex) ||
      (workoutFrequency !== undefined && workoutFrequency !== existingUser?.workoutFrequency) ||
      (primaryGoal !== undefined && primaryGoal !== existingUser?.primaryGoal);

    const existingHasPositiveTargets = Boolean(
      existingGoal &&
        ((existingGoal.dailyCalorieGoal && existingGoal.dailyCalorieGoal > 0) ||
          (existingGoal.calorieTarget && existingGoal.calorieTarget > 0))
    );

    // Build update object for NutritionGoal
    const goalData: any = {};
    const shouldRecalculate =
      Boolean(body.recalculateGoals) ||
      (dailyCalorieGoal === undefined && (!existingHasPositiveTargets || statsChanged) &&
        (weightKg !== undefined || heightCm !== undefined || sex !== undefined || workoutFrequency !== undefined || primaryGoal !== undefined));

    if (shouldRecalculate) {
      const nextCal = dailyCalorieGoal ?? baseline.dailyCalorieGoal;
      const nextProt = proteinGoal ?? baseline.proteinGoal;
      const nextCarbs = carbohydrateGoal ?? baseline.carbohydrateGoal;
      const nextFat = fatGoal ?? baseline.fatGoal;
      const nextWater = waterGoalMl ?? existingGoal?.waterGoalMl ?? baseline.waterGoalMl;

      goalData.dailyCalorieGoal = nextCal;
      goalData.calorieTarget = nextCal;
      goalData.proteinGoal = nextProt;
      goalData.proteinTarget = nextProt;
      goalData.carbohydrateGoal = nextCarbs;
      goalData.carbsTarget = nextCarbs;
      goalData.fatGoal = nextFat;
      goalData.fatsTarget = nextFat;
      goalData.waterGoalMl = nextWater;
    } else {
      if (dailyCalorieGoal !== undefined) {
        goalData.dailyCalorieGoal = dailyCalorieGoal;
        goalData.calorieTarget = dailyCalorieGoal;
      }
      if (proteinGoal !== undefined) {
        goalData.proteinGoal = proteinGoal;
        goalData.proteinTarget = proteinGoal;
      }
      if (carbohydrateGoal !== undefined) {
        goalData.carbohydrateGoal = carbohydrateGoal;
        goalData.carbsTarget = carbohydrateGoal;
      }
      if (fatGoal !== undefined) {
        goalData.fatGoal = fatGoal;
        goalData.fatsTarget = fatGoal;
      }
      if (waterGoalMl !== undefined) goalData.waterGoalMl = waterGoalMl;
    }
    if (sugarTarget !== undefined) goalData.sugarTarget = sugarTarget;
    if (addedSugarTarget !== undefined) goalData.addedSugarTarget = addedSugarTarget;
    if (onboardingCompleted !== undefined) goalData.onboardingCompleted = onboardingCompleted;
    if (sex !== undefined) goalData.sex = sex;
    if (dateOfBirth !== undefined) goalData.dateOfBirth = dateOfBirth;
    if (heightCm !== undefined) goalData.heightCm = heightCm;
    if (weightKg !== undefined) goalData.weightKg = weightKg;
    if (workoutFrequency !== undefined) goalData.workoutFrequency = workoutFrequency;
    if (primaryGoal !== undefined) goalData.primaryGoal = primaryGoal;
    if (desiredTargetWeightKg !== undefined) goalData.desiredTargetWeightKg = desiredTargetWeightKg;
    if (goalDays !== undefined) goalData.goalDays = goalDays;
    if (goalPace !== undefined) goalData.goalPace = goalPace;
    if (dietPreference !== undefined) goalData.dietPreference = dietPreference;
    if (barriers !== undefined) goalData.barriers = barriers;
    if (accomplishments !== undefined) goalData.accomplishments = accomplishments;
    if (dietitianConsulted !== undefined) goalData.dietitianConsulted = dietitianConsulted;
    if (calorieRollover !== undefined) goalData.calorieRollover = calorieRollover;
    if (notificationsEnabled !== undefined) goalData.notificationsEnabled = notificationsEnabled;

    // Upsert NutritionGoal in Neon Postgres
    const updatedGoal = await withDbRetry(() =>
      prisma.nutritionGoal.upsert({
        where: { userId },
        create: {
          userId,
          dailyCalorieGoal: dailyCalorieGoal ?? baseline.dailyCalorieGoal,
          proteinGoal: proteinGoal ?? baseline.proteinGoal,
          carbohydrateGoal: carbohydrateGoal ?? baseline.carbohydrateGoal,
          fatGoal: fatGoal ?? baseline.fatGoal,
          calorieTarget: dailyCalorieGoal ?? baseline.dailyCalorieGoal,
          proteinTarget: proteinGoal ?? baseline.proteinGoal,
          carbsTarget: carbohydrateGoal ?? baseline.carbohydrateGoal,
          fatsTarget: fatGoal ?? baseline.fatGoal,
          waterGoalMl: waterGoalMl ?? baseline.waterGoalMl,
          sugarTarget: sugarTarget ?? 35,
          addedSugarTarget: addedSugarTarget ?? 25,
          onboardingCompleted: onboardingCompleted ?? true,
          sex: sex ?? existingUser?.sex ?? null,
          dateOfBirth: dateOfBirth ?? existingUser?.dateOfBirth ?? null,
          heightCm: heightCm ?? existingUser?.heightCm ?? null,
          weightKg: weightKg ?? existingUser?.weightKg ?? null,
          workoutFrequency: workoutFrequency ?? existingUser?.workoutFrequency ?? null,
          primaryGoal: primaryGoal ?? existingUser?.primaryGoal ?? null,
          desiredTargetWeightKg: desiredTargetWeightKg ?? existingUser?.desiredTargetWeightKg ?? null,
          goalDays: goalDays ?? existingUser?.goalDays ?? null,
          goalPace: goalPace ?? existingUser?.goalPace ?? null,
          dietPreference: dietPreference ?? existingUser?.dietPreference ?? null,
          barriers: barriers ?? existingUser?.barriers ?? [],
          accomplishments: accomplishments ?? existingUser?.accomplishments ?? [],
          dietitianConsulted: dietitianConsulted ?? existingUser?.dietitianConsulted ?? null,
          calorieRollover: calorieRollover ?? existingUser?.calorieRollover ?? false,
          notificationsEnabled: notificationsEnabled ?? existingUser?.notificationsEnabled ?? true,
        },
        update: goalData,
      })
    );

    // Keep User table in sync
    const userData: any = {};
    if (sex !== undefined) userData.sex = sex;
    if (dateOfBirth !== undefined) userData.dateOfBirth = dateOfBirth;
    if (heightCm !== undefined) userData.heightCm = heightCm;
    if (weightKg !== undefined) userData.weightKg = weightKg;
    if (workoutFrequency !== undefined) userData.workoutFrequency = workoutFrequency;
    if (primaryGoal !== undefined) {
      userData.primaryGoal = primaryGoal;
      userData.primaryNutritionGoal = primaryGoal;
    }
    if (desiredTargetWeightKg !== undefined) userData.desiredTargetWeightKg = desiredTargetWeightKg;
    if (goalDays !== undefined) userData.goalDays = goalDays;
    if (goalPace !== undefined) userData.goalPace = goalPace;
    if (dietPreference !== undefined) userData.dietPreference = dietPreference;
    if (barriers !== undefined) userData.barriers = barriers;
    if (accomplishments !== undefined) userData.accomplishments = accomplishments;
    if (dietitianConsulted !== undefined) userData.dietitianConsulted = dietitianConsulted;
    if (calorieRollover !== undefined) {
      userData.calorieRollover = calorieRollover;
      userData.calorieRolloverEnabled = calorieRollover;
    }
    if (notificationsEnabled !== undefined) userData.notificationsEnabled = notificationsEnabled;
    if (proteinGoal !== undefined && proteinGoal > 0) {
      const roundedProt = Math.round(proteinGoal);
      userData.customDailyProteinGoal = roundedProt;
      userData.proteinGoalGrams = roundedProt;
    }
    if (onboardingCompleted) {
      userData.hasCompletedNutritionOnboarding = true;
      userData.nutritionOnboardingCompletedAt = new Date();
    }

    let updatedUser = null;
    if (Object.keys(userData).length > 0) {
      updatedUser = await withDbRetry(() =>
        prisma.user.update({
          where: { id: userId },
          data: userData,
          select: {
            id: true,
            name: true,
            email: true,
            passBalance: true,
            sex: true,
            dateOfBirth: true,
            heightCm: true,
            weightKg: true,
            workoutFrequency: true,
            primaryGoal: true,
            desiredTargetWeightKg: true,
            goalDays: true,
            goalPace: true,
            dietPreference: true,
            barriers: true,
            accomplishments: true,
            dietitianConsulted: true,
            calorieRollover: true,
            notificationsEnabled: true,
          },
        })
      );
    }

    const targetCalories =
      updatedGoal.calorieTarget || updatedGoal.dailyCalorieGoal || baseline.dailyCalorieGoal;
    const targetProtein =
      updatedGoal.proteinTarget ||
      updatedGoal.proteinGoal ||
      (updatedUser as any)?.customDailyProteinGoal ||
      (updatedUser as any)?.proteinGoalGrams ||
      baseline.proteinGoal;
    const targetCarbs =
      updatedGoal.carbsTarget || updatedGoal.carbohydrateGoal || baseline.carbohydrateGoal;
    const targetFat =
      updatedGoal.fatsTarget || updatedGoal.fatGoal || baseline.fatGoal;
    const targetWater =
      updatedGoal.waterGoalMl || baseline.waterGoalMl;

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
      waterGoal: targetWater,
      sugarTarget: updatedGoal.sugarTarget ?? 35,
      addedSugarTarget: updatedGoal.addedSugarTarget ?? 25,
    };

    const goalWithAlias = {
      ...updatedGoal,
      focusAreas: updatedGoal.accomplishments ?? [],
      waterGoal: updatedGoal.waterGoalMl ?? targetWater,
    };

    return NextResponse.json({
      success: true,
      message: "Nutrition goals updated successfully",
      goals: goalWithAlias,
      nutritionGoal: goalWithAlias,
      data: goalWithAlias,
      targets,
      user: updatedUser
        ? { ...updatedUser, focusAreas: updatedUser.accomplishments ?? [] }
        : updatedUser,
    });
  } catch (error: unknown) {
    return safeErrorResponse(error, "Failed to update nutrition goals", 500);
  }
}

/**
 * PUT /api/mobile/nutrition/goals
 * Updates NutritionGoal and User baseline stats.
 */
export async function PUT(req: NextRequest) {
  return handleUpsertGoals(req);
}

/**
 * POST /api/mobile/nutrition/goals
 * Upserts NutritionGoal and returns the saved record.
 */
export async function POST(req: NextRequest) {
  return handleUpsertGoals(req);
}
