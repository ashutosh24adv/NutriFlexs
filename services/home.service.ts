import { prisma, withDbRetry, withTimedQuery } from "@/lib/prisma";
import { getLocalDayBounds } from "@/services/nutrition-goal.service";
import {
  getDailyNutritionDiary,
  syncCompletedOrderToNutritionDiary,
} from "@/services/nutrition.service";

export interface HomeDiarySummary {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  goalCalories: number;
  totalItems: number;
}

export interface HomeCustomerStatsPayload {
  user: {
    id: string;
    name: string;
    email: string;
    streakDays: number;
    isVegetarian: boolean;
    weightKg: number | null;
    proteinGoalGrams: number;
    todayConsumedProtein: number;
    nutritionGoal: {
      weightKg: number | null;
      proteinGoal: number;
      completedProtein: number;
      remainingProtein: number;
      progressPercent: number;
      hasWeight: boolean;
      isCustomGoal: boolean;
    };
    recentOrders: any[];
  };
  diarySummary: HomeDiarySummary;
}

/**
 * Fetches authenticated customer dashboard stats, recent orders, nutrition goal,
 * and today's diary summary in a single deduplicated, parallelized pass.
 */
export async function getCustomerHomeStats(params: {
  userId?: string | null;
  email?: string | null;
  timeZone?: string;
  dateStr?: string;
}): Promise<HomeCustomerStatsPayload | null> {
  const { userId, email, timeZone = "Asia/Kolkata", dateStr } = params;
  if (!userId && !email) return null;

  return withTimedQuery("home.getCustomerHomeStats", async () => {
    const user = await withDbRetry(() =>
      prisma.user.findUnique({
        where: userId
          ? { id: userId }
          : { email: email!.toLowerCase().trim() },
        select: {
          id: true,
          name: true,
          email: true,
          streakDays: true,
          weightKg: true,
          customDailyProteinGoal: true,
          proteinGoalGrams: true,
          isVegetarian: true,
        },
      })
    );

    if (!user) return null;

    const { startOfDay, endOfDay, dateStr: targetDateKey } = getLocalDayBounds(
      timeZone,
      dateStr
    );

    // Execute recent orders, completed orders check, and daily diary concurrently
    const [recentOrders, completedOrders, initialDiary] = await Promise.all([
      withDbRetry(() =>
        prisma.order.findMany({
          where: { userId: user.id },
          take: 5,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            orderNumber: true,
            totalAmount: true,
            totalProtein: true,
            totalCalories: true,
            status: true,
            createdAt: true,
            items: {
              take: 1,
              select: {
                id: true,
                quantity: true,
                priceAtPurchase: true,
                product: {
                  select: {
                    id: true,
                    name: true,
                    price: true,
                    protein: true,
                    calories: true,
                    imageUrl: true,
                    isVeg: true,
                  },
                },
              },
            },
          },
        })
      ),
      withDbRetry(() =>
        prisma.order.findMany({
          where: {
            userId: user.id,
            status: "COMPLETED",
            createdAt: {
              gte: startOfDay,
              lte: endOfDay,
            },
          },
          select: { id: true },
        })
      ),
      getDailyNutritionDiary(user.id, targetDateKey),
    ]);

    let diary = initialDiary;
    if (completedOrders.length > 0) {
      await Promise.all(
        completedOrders.map((order) => syncCompletedOrderToNutritionDiary(order.id))
      );
      diary = await getDailyNutritionDiary(user.id, targetDateKey);
    }

    const completedProtein = Math.round(diary.totals.protein * 10) / 10;
    const hasWeight = typeof user.weightKg === "number" && user.weightKg > 0;

    let proteinGoal = 0;
    let isCustomGoal = false;

    if (diary.goals.proteinGoal && diary.goals.proteinGoal > 0) {
      proteinGoal = diary.goals.proteinGoal;
      isCustomGoal = true;
    } else if (user.customDailyProteinGoal && user.customDailyProteinGoal > 0) {
      proteinGoal = user.customDailyProteinGoal;
      isCustomGoal = true;
    } else if (user.proteinGoalGrams && user.proteinGoalGrams > 0) {
      proteinGoal = user.proteinGoalGrams;
      isCustomGoal = false;
    } else if (hasWeight && user.weightKg) {
      proteinGoal = Math.round(user.weightKg * 1.6);
      isCustomGoal = false;
    }

    const remainingProtein = Math.max(
      0,
      Math.round((proteinGoal - completedProtein) * 10) / 10
    );
    const progressPercent =
      proteinGoal > 0
        ? Math.round((completedProtein / proteinGoal) * 10000) / 100
        : 0;

    const mealsRecord = diary.meals || {};
    const totalItems = Object.values(mealsRecord).reduce(
      (acc: number, section: any) => acc + (section.items?.length || 0),
      0
    );

    const nutritionGoal = {
      weightKg: user.weightKg,
      proteinGoal,
      completedProtein,
      remainingProtein,
      progressPercent,
      hasWeight,
      isCustomGoal,
    };

    const diarySummary: HomeDiarySummary = {
      calories: Math.round(diary.totals.calories || 0),
      protein: Math.round((diary.totals.protein || 0) * 10) / 10,
      carbs: Math.round((diary.totals.carbohydrates || 0) * 10) / 10,
      fat: Math.round((diary.totals.fat || 0) * 10) / 10,
      goalCalories: diary.goals?.dailyCalorieGoal || 2000,
      totalItems,
    };

    return {
      user: {
        id: user.id,
        name: user.name || "Member",
        email: user.email,
        streakDays: user.streakDays || 12,
        isVegetarian: Boolean(user.isVegetarian),
        weightKg: nutritionGoal.weightKg,
        proteinGoalGrams: nutritionGoal.proteinGoal,
        todayConsumedProtein: nutritionGoal.completedProtein,
        nutritionGoal,
        recentOrders: recentOrders.map((o) => ({
          ...o,
          createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : o.createdAt,
        })),
      },
      diarySummary,
    };
  });
}
