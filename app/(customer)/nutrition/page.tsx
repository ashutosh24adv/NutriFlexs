import React, { Suspense } from "react";
import { Metadata } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma, withDbRetry } from "@/lib/prisma";
import { getDailyNutritionDiary, getLocalDateKey } from "@/services/nutrition.service";
import { getActiveDietPlanForCustomer } from "@/services/dietitian.service";
import { NutritionDashboard } from "@/components/nutrition/nutrition-dashboard";
import { NutritionShellSkeleton } from "@/components/nutrition/nutrition-shell-skeleton";

export const metadata: Metadata = {
  title: "My Nutrition & Food Diary | NutriFlexs",
  description: "Track your daily calories, protein, carbs, and fats from NutriFlexs meals, homemade food, and custom dishes.",
};

export const dynamic = "force-dynamic";

async function NutritionDashboardStream({ userId }: { userId: string }) {
  const todayKey = getLocalDateKey("Asia/Kolkata");

  const [diaryResult, dietPlanResult] = await Promise.allSettled([
    getDailyNutritionDiary(userId, todayKey),
    getActiveDietPlanForCustomer(userId),
  ]);

  const initialDiary = diaryResult.status === "fulfilled" ? diaryResult.value : null;
  const initialActiveDietPlan = dietPlanResult.status === "fulfilled" ? dietPlanResult.value : null;

  return (
    <NutritionDashboard
      initialDiary={initialDiary}
      initialActiveDietPlan={initialActiveDietPlan}
    />
  );
}

export default async function NutritionPage() {
  const session = await getServerSession(authOptions);
  const userId = (session?.user as any)?.id;

  // 1. Server-side authentication guard: Unauthenticated visitors MUST be redirected to login
  if (!session || !userId) {
    redirect("/login?callbackUrl=" + encodeURIComponent("/nutrition"));
  }

  // 2. Lean 1-column onboarding completion check (avoids loading large onboarding JSON blob)
  const user = await withDbRetry(() =>
    prisma.user.findUnique({
      where: { id: userId },
      select: { hasCompletedNutritionOnboarding: true },
    })
  );

  if (!user || !user.hasCompletedNutritionOnboarding) {
    redirect("/nutrition/onboarding");
  }

  // 3. Stream the dashboard inside Suspense so the page shell renders immediately
  return (
    <Suspense fallback={<NutritionShellSkeleton />}>
      <NutritionDashboardStream userId={userId} />
    </Suspense>
  );
}
