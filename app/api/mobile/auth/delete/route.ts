import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { customerSession } from "@/lib/customer-session";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { checkDistributedRateLimit } from "@/lib/rate-limit";

function fail(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}

export async function POST(req: Request) {
  if (!req.headers.get("authorization")?.startsWith("Bearer ")) return fail("Sign in again.", 401);
  const session = await customerSession(req);
  const id = session?.user && "id" in session.user ? session.user.id : null;
  if (!id) return fail("Sign in again.", 401);
  const limit = await checkDistributedRateLimit({ key: "delete-account:" + id, maxRequests: 5, windowMs: 900000 });
  if (!limit.allowed) return fail("Try again in 15 minutes.", 429);
  const body = await req.json().catch(() => null);
  if (body?.confirmation !== "DELETE" || typeof body.password !== "string" || body.password.length > 128)
    return fail("Enter your password and type DELETE.", 400);

  try {
    return await prisma.$transaction(async tx => {
      const user = await tx.user.findUnique({ where: { id } });
      if (!user?.isActive || user.role !== "CUSTOMER" || !verifyPassword(body.password, user.passwordHash))
        return fail("Check your password. Only customer accounts can use this option.", 403);
      const activeOrder = await tx.order.findFirst({ where: {
        userId: id, status: { notIn: ["CANCELLED", "COMPLETED"] }, paymentStatus: "PAID",
      } });
      const appointment = await tx.consultation.findFirst({ where: {
        customerId: id, status: { in: ["PENDING", "CONFIRMED"] }, paymentStatus: "PAID",
      } });
      if (activeOrder || appointment || user.passBalance !== 0)
        return fail("Finish paid orders and appointments and settle your wallet balance before deleting your account.", 409);

      // Preserve the opaque account key for accounting, chargebacks and referential integrity.
      await tx.user.update({ where: { id }, data: {
        isActive: false, tokenVersion: { increment: 1 }, passwordHash: null,
        email: id + "@deleted.invalid", name: "Deleted customer", phone: null, avatar: null,
        selectedGymId: null, selectedOutletId: null, expoPushToken: null, notificationsEnabled: false,
        nutritionOnboardingData: Prisma.DbNull, nutritionOnboardingCompletedAt: null,
        hasCompletedNutritionOnboarding: false, nutritionOnboardingStep: 1,
        weightKg: null, heightCm: null, birthDate: null, gender: null, sex: null, dateOfBirth: null,
        workoutFrequency: null, activityLevel: null, primaryNutritionGoal: null, primaryGoal: null,
        desiredTargetWeightKg: null, goalDays: null, goalPace: null, dietPreference: null,
        barriers: [], accomplishments: [], dietitianConsulted: null, customDailyProteinGoal: null,
        proteinGoalGrams: 120, streakDays: 0, isVegetarian: false, calorieRollover: false, calorieRolloverEnabled: false,
      } });
      const where = { userId: id };
      await tx.passwordResetToken.deleteMany({ where });
      await tx.subscription.updateMany({ where, data: { autoRenew: false, cancellationReason: null } });
      await tx.contactSubmission.deleteMany({ where });
      await tx.cart.deleteMany({ where });
      await tx.foodLog.deleteMany({ where });
      await tx.dailyHealthMetric.deleteMany({ where });
      await tx.waterEntry.deleteMany({ where });
      await tx.waterLog.deleteMany({ where });
      await tx.nutritionGoal.deleteMany({ where });
      await tx.favoriteFood.deleteMany({ where });
      await tx.savedMeal.deleteMany({ where });
      await tx.foodItem.deleteMany({ where: { createdById: id, isCustom: true } });
      await tx.aIConversation.deleteMany({ where });
      const customer = { customerId: id };
      await tx.dietPlan.deleteMany({ where: customer });
      await tx.dietitianReview.deleteMany({ where: customer });
      await tx.consultationMessage.deleteMany({ where: { consultation: customer } });
      await tx.consultation.updateMany({ where: customer, data: {
        primaryConcern: "Deleted", healthNotes: null, meetingLink: null, location: null, cancelledReason: null,
      } });
      return NextResponse.json({ success: true });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
  } catch {
    return fail("Account deletion could not be completed. Please try again.", 503);
  }
}
