"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Flame,
  Target,
  Plus,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Trash2,
  Info,
  Clock,
  Sparkles,
  Utensils,
  Coffee,
  Sun,
  Sunrise,
  Moon,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Apple,
  Camera,
  Stethoscope,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MealType } from "@prisma/client";
import dynamic from "next/dynamic";
import { DailyNutritionSummary, MealDiarySection } from "@/services/nutrition.service";
import { WaterIntakeCard } from "@/components/nutrition/water-intake-card";
import { SugarTrackerCard } from "@/components/nutrition/sugar-tracker-card";

// Lazy-load heavy dialog modals so initial dashboard page bundle stays lean & fast
const FoodSearchModal = dynamic(
  () => import("@/components/nutrition/food-search-modal").then((m) => m.FoodSearchModal),
  { ssr: false }
);
const CustomFoodModal = dynamic(
  () => import("@/components/nutrition/custom-food-modal").then((m) => m.CustomFoodModal),
  { ssr: false }
);
const EditLogModal = dynamic(
  () => import("@/components/nutrition/edit-log-modal").then((m) => m.EditLogModal),
  { ssr: false }
);
const NutritionGoalsModal = dynamic(
  () => import("@/components/nutrition/nutrition-goals-modal").then((m) => m.NutritionGoalsModal),
  { ssr: false }
);
const AIMealScannerModal = dynamic(
  () => import("@/components/nutrition/ai-meal-scanner-modal").then((m) => m.AIMealScannerModal),
  { ssr: false }
);
import {
  getGuestDailyNutritionSummary,
  hasGuestDataToMigrate,
  getGuestDataForMigration,
  clearGuestData,
  dismissGuestMigration,
} from "@/lib/guest-nutrition";

const MEAL_ICONS: Record<string, any> = {
  BREAKFAST: Sunrise,
  LUNCH: Sun,
  SNACKS: Coffee,
  DINNER: Moon,
};

const MEAL_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  BREAKFAST: { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  LUNCH: { bg: "bg-nutri-green-light/60", text: "text-nutri-green", border: "border-nutri-border" },
  SNACKS: { bg: "bg-orange-50", text: "text-orange-700", border: "border-orange-200" },
  DINNER: { bg: "bg-indigo-50", text: "text-indigo-700", border: "border-indigo-200" },
};

function getLocalTodayDateKey(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split("T")[0];
}

function formatHumanDate(dateKey: string): { label: string; sublabel: string; isToday: boolean } {
  const todayKey = getLocalTodayDateKey();
  const isToday = dateKey === todayKey;

  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));

  const options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  };
  const formatted = date.toLocaleDateString("en-US", options);

  if (isToday) {
    return { label: "Today", sublabel: formatted, isToday: true };
  }
  const yesterdayKey = shiftDateKey(todayKey, -1);
  if (dateKey === yesterdayKey) {
    return { label: "Yesterday", sublabel: formatted, isToday: false };
  }
  const tomorrowKey = shiftDateKey(todayKey, 1);
  if (dateKey === tomorrowKey) {
    return { label: "Tomorrow", sublabel: formatted, isToday: false };
  }
  return { label: formatted, sublabel: dateKey, isToday: false };
}

export interface NutritionDashboardProps {
  onRetakeOnboarding?: () => void;
  initialDiary?: DailyNutritionSummary | null;
  initialActiveDietPlan?: any | null;
}

export function NutritionDashboard({
  onRetakeOnboarding,
  initialDiary = null,
  initialActiveDietPlan,
}: NutritionDashboardProps = {}) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const isAuthenticated =
    status === "authenticated" || (status === "loading" && Boolean(initialDiary));

  const [currentDateKey, setCurrentDateKey] = useState<string>(
    () => initialDiary?.dateKey || getLocalTodayDateKey()
  );
  const [diary, setDiary] = useState<DailyNutritionSummary | null>(initialDiary);
  const [loading, setLoading] = useState(!initialDiary);
  const lastFocusSyncRef = useRef<number>(0);
  const diaryAbortRef = useRef<AbortController | null>(null);
  const dateDiaryCacheRef = useRef<Map<string, DailyNutritionSummary>>(
    initialDiary ? new Map([[initialDiary.dateKey, initialDiary]]) : new Map()
  );
  const hasHydratedInitialDiaryRef = useRef<boolean>(Boolean(initialDiary));
  const [error, setError] = useState<string | null>(null);

  // Guest migration state
  const [hasGuestData, setHasGuestData] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationNotice, setMigrationNotice] = useState<string | null>(null);

  // Modals state
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [searchModalMealType, setSearchModalMealType] = useState<"BREAKFAST" | "LUNCH" | "SNACKS" | "DINNER">("BREAKFAST");
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [scannerMealType, setScannerMealType] = useState<MealType>(MealType.LUNCH);
  const [customFoodModalOpen, setCustomFoodModalOpen] = useState(false);
  const [editLogModalOpen, setEditLogModalOpen] = useState(false);
  const [selectedLogItem, setSelectedLogItem] = useState<any | null>(null);
  const [goalsModalOpen, setGoalsModalOpen] = useState(false);

  // Active dietitian plan
  const [activeDietPlan, setActiveDietPlan] = useState<any | null>(initialActiveDietPlan ?? null);

  // Check for guest data and active dietitian plan when user is authenticated
  useEffect(() => {
    if (isAuthenticated) {
      setHasGuestData(hasGuestDataToMigrate());
      if (initialActiveDietPlan === undefined) {
        fetch("/api/diet-plans")
          .then((res) => res.json())
          .then((data) => {
            if (data.success && data.activePlan) {
              setActiveDietPlan(data.activePlan);
            }
          })
          .catch(() => {});
      }
    }
  }, [isAuthenticated, initialActiveDietPlan]);

  // Initial mount for guests only: load localStorage diary immediately
  useEffect(() => {
    if (initialDiary || isAuthenticated) return;
    if (typeof window !== "undefined") {
      try {
        const initialSummary = getGuestDailyNutritionSummary(currentDateKey);
        setDiary(initialSummary);
      } catch {
        // Ignore initial SSR read
      }
    }
  }, [currentDateKey, initialDiary, isAuthenticated]);

  // Fetch diary data for currentDateKey with AbortController & date cache
  const fetchDiary = useCallback(
    async (targetDateKey: string, options?: { bypassCache?: boolean }) => {
      // Authenticated users: fetch from PostgreSQL API
      if (isAuthenticated) {
        const cached = !options?.bypassCache ? dateDiaryCacheRef.current.get(targetDateKey) : undefined;
        if (cached) {
          setDiary(cached);
          setLoading(false);
        } else {
          setLoading(true);
        }

        diaryAbortRef.current?.abort();
        const controller = new AbortController();
        diaryAbortRef.current = controller;

        setError(null);
        try {
          const res = await fetch(`/api/nutrition/diary?date=${encodeURIComponent(targetDateKey)}`, {
            cache: "no-store",
            signal: controller.signal,
          });
          const data = await res.json();
          if (controller.signal.aborted) return;
          if (data.success && data.diary) {
            dateDiaryCacheRef.current.set(targetDateKey, data.diary);
            setDiary(data.diary);
          } else {
            setError(data.error || "Failed to load nutrition diary.");
          }
        } catch (err: any) {
          if (err?.name !== "AbortError") {
            console.error("Diary fetch error", err);
            setError("Network error fetching food diary.");
          }
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
        return;
      }

      // Guest mode: Read directly from localStorage with zero unauthorized API calls
      try {
        const guestSummary = getGuestDailyNutritionSummary(targetDateKey);
        setDiary(guestSummary);
      } catch (err) {
        console.error("Guest diary error", err);
        setError("Failed to load local food diary.");
      } finally {
        setLoading(false);
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    if (status === "loading" && !initialDiary) return;

    // Skip redundant mount fetch when SSR already hydrated today's diary
    if (hasHydratedInitialDiaryRef.current && currentDateKey === initialDiary?.dateKey) {
      hasHydratedInitialDiaryRef.current = false;
      setLoading(false);
    } else {
      fetchDiary(currentDateKey);
    }

    const handleSync = () => {
      dateDiaryCacheRef.current.delete(currentDateKey);
      fetchDiary(currentDateKey, { bypassCache: true });
    };

    const handleThrottledFocusSync = () => {
      const now = Date.now();
      if (now - lastFocusSyncRef.current < 15000) return;
      lastFocusSyncRef.current = now;
      fetchDiary(currentDateKey, { bypassCache: true });
    };

    window.addEventListener("nutriflexs:nutrition-updated", handleSync);
    window.addEventListener("focus", handleThrottledFocusSync);
    window.addEventListener("storage", handleSync);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        handleThrottledFocusSync();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      diaryAbortRef.current?.abort();
      window.removeEventListener("nutriflexs:nutrition-updated", handleSync);
      window.removeEventListener("focus", handleThrottledFocusSync);
      window.removeEventListener("storage", handleSync);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [currentDateKey, status, initialDiary, fetchDiary]);

  // Migration handlers
  const handleMigrateGuestData = async () => {
    setMigrating(true);
    setError(null);
    setMigrationNotice(null);
    try {
      const dataToMigrate = getGuestDataForMigration();
      const res = await fetch("/api/nutrition/migrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dataToMigrate),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Failed to sync guest data");
      }

      clearGuestData();
      setHasGuestData(false);
      setMigrationNotice(
        `Successfully merged ${data.migratedLogsCount || 0} meal log(s)${
          data.skippedDuplicatesCount ? ` (${data.skippedDuplicatesCount} duplicate(s) skipped)` : ""
        } and your goals into your account!`
      );
      fetchDiary(currentDateKey);
    } catch (err: any) {
      console.error("Migration error", err);
      setError(err.message || "Failed to sync guest food logs.");
    } finally {
      setMigrating(false);
    }
  };

  const handleDismissMigration = () => {
    dismissGuestMigration();
    setHasGuestData(false);
  };

  const handlePrevDay = () => setCurrentDateKey((prev) => shiftDateKey(prev, -1));
  const handleNextDay = () => setCurrentDateKey((prev) => shiftDateKey(prev, 1));
  const handleJumpToday = () => setCurrentDateKey(getLocalTodayDateKey());

  const handleOpenSearchModal = (mealType: "BREAKFAST" | "LUNCH" | "SNACKS" | "DINNER") => {
    setSearchModalMealType(mealType);
    setSearchModalOpen(true);
  };

  const handleOpenScannerModal = (mealType: MealType = MealType.LUNCH) => {
    setScannerMealType(mealType);
    setScannerModalOpen(true);
  };

  const handleOpenEditModal = (item: any, mealType: "BREAKFAST" | "LUNCH" | "SNACKS" | "DINNER") => {
    setSelectedLogItem({ ...item, mealType });
    setEditLogModalOpen(true);
  };

  const humanDate = formatHumanDate(currentDateKey);
  const totals = diary?.totals || { calories: 0, protein: 0, carbohydrates: 0, fat: 0 };
  const goals = diary?.goals || {
    dailyCalorieGoal: null,
    proteinGoal: null,
    carbohydrateGoal: null,
    fatGoal: null,
    remainingCalories: null,
    calorieProgressPercent: 0,
    remainingProtein: null,
    proteinProgressPercent: 0,
    remainingCarbs: null,
    carbsProgressPercent: 0,
    remainingFat: null,
    fatProgressPercent: 0,
    waterGoalMl: 3000,
    sugarTarget: 35,
    addedSugarTarget: 25,
  };
  const water = diary?.water || {
    totalMl: 0,
    waterGoalMl: goals.waterGoalMl || 3000,
    progressPercent: 0,
    remainingMl: goals.waterGoalMl || 3000,
    entries: [],
  };
  const sugar = diary?.sugar || {
    totalSugar: 0,
    addedSugar: 0,
    naturalSugar: 0,
    sugarTarget: goals.sugarTarget || 35,
    addedSugarTarget: goals.addedSugarTarget || 25,
    sugarProgressPercent: 0,
    addedSugarProgressPercent: 0,
    hasAnySugarData: false,
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Migration Success Notice */}
      {migrationNotice && (
        <div className="p-4 bg-nutri-green-light border border-nutri-border text-nutri-charcoal text-xs sm:text-sm rounded-2xl flex items-center justify-between animate-fade-in shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-nutri-green" />
            <span>{migrationNotice}</span>
          </div>
          <button
            onClick={() => setMigrationNotice(null)}
            className="text-xs font-bold text-nutri-green hover:text-nutri-green-dark cursor-pointer px-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Active Dietitian Prescribed Plan Banner */}
      {isAuthenticated && activeDietPlan && (
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#EAF4E3] to-[#F3F7EE] border border-[#2F7D16]/30 rounded-3xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 bg-nutri-green text-white rounded-2xl shrink-0 mt-0.5">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-[#2F7D16] text-white text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5">
                  Coach Assigned Targets
                </Badge>
                <span className="text-xs text-nutri-secondary font-medium">
                  Assigned by {activeDietPlan.dietitian?.name || "Your Health Coach"}
                </span>
              </div>
              <h4 className="font-heading font-extrabold text-sm sm:text-base text-nutri-charcoal mt-1">
                {activeDietPlan.title}
              </h4>
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs">
                <span className="font-bold text-nutri-green">
                  {activeDietPlan.dailyCalorieTarget} kcal
                </span>
                <span className="text-neutral-300">•</span>
                <span className="text-nutri-charcoal font-semibold">
                  {activeDietPlan.proteinTargetGrams}g Protein
                </span>
                <span className="text-neutral-300">•</span>
                <span className="text-nutri-charcoal font-semibold">
                  {activeDietPlan.carbsTargetGrams}g Carbs
                </span>
                <span className="text-neutral-300">•</span>
                <span className="text-nutri-charcoal font-semibold">
                  {activeDietPlan.fatsTargetGrams}g Fat
                </span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
            <Link
              href="/consultations"
              className="px-4 py-2 rounded-xl bg-white border border-[#2F7D16]/30 hover:bg-[#EAF4E3] text-[#2F7D16] font-bold text-xs shadow-2xs transition-colors flex items-center gap-1.5"
            >
              <span>View Diet Plan &amp; Meals</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}

      {/* Guest Data Sync Banner for Logged-In User */}
      {isAuthenticated && hasGuestData && (
        <div className="p-4 sm:p-5 bg-nutri-green-light border border-nutri-green/30 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fade-in shadow-xs">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-nutri-green text-white rounded-2xl shrink-0 mt-0.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-heading font-extrabold text-sm sm:text-base text-nutri-charcoal">
                Sync Guest Calorie &amp; Meal Data
              </h4>
              <p className="text-xs text-nutri-secondary mt-0.5">
                We detected locally stored food logs and goals from your guest browsing session. Would you like to merge them with your account?
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <Button
              size="sm"
              variant="primary"
              onClick={handleMigrateGuestData}
              disabled={migrating}
              className="bg-nutri-green hover:bg-nutri-green-dark text-white font-bold text-xs rounded-xl shadow-xs"
            >
              {migrating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
              )}
              Sync to Account
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleDismissMigration}
              disabled={migrating}
              className="bg-white border-nutri-border text-nutri-secondary hover:text-nutri-charcoal font-semibold text-xs rounded-xl"
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {/* Guest Mode Informative Notice */}
      {!isAuthenticated && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 bg-amber-50/90 border border-amber-200/90 rounded-2xl text-xs text-amber-900 shadow-xs">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Guest Mode Active:</strong> Meals &amp; goals are saved locally in this browser. Clearing browser data or switching devices will reset this history.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
            <Link
              href="/login?callbackUrl=/nutrition"
              className="text-[11px] font-bold text-nutri-secondary hover:text-nutri-charcoal underline"
            >
              Sign In
            </Link>
            <span>·</span>
            <Link
              href="/signup?callbackUrl=/nutrition"
              className="text-[11px] font-bold text-nutri-green hover:underline"
            >
              Create Account to Sync →
            </Link>
          </div>
        </div>
      )}

      {/* Top Banner & Date Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-4 sm:p-6 rounded-3xl border border-nutri-border shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-2xl bg-nutri-green-light text-nutri-green">
              <Flame className="w-5 h-5 fill-nutri-green" />
            </span>
            <h1 className="font-heading font-extrabold text-xl sm:text-2xl text-nutri-charcoal tracking-tight">
              Daily Nutrition Tracker
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-nutri-secondary mt-1 ml-1">
            Log your NutriFlexs kiosk orders, homemade meals, and custom foods with exact macros.
          </p>
        </div>

        {/* Date Selector Navigation */}
        <div className="flex items-center gap-2 self-start sm:self-auto bg-nutri-bg p-1.5 rounded-2xl border border-nutri-border">
          <button
            type="button"
            onClick={handlePrevDay}
            className="p-2 rounded-xl text-nutri-secondary hover:text-nutri-green hover:bg-white transition-all cursor-pointer shadow-none hover:shadow-xs"
            aria-label="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="relative flex items-center gap-1.5 px-3 py-1 cursor-pointer">
            <Calendar className="w-4 h-4 text-nutri-green" />
            <div className="text-center">
              <span className="font-heading font-bold text-xs sm:text-sm text-nutri-charcoal block leading-none">
                {humanDate.label}
              </span>
              <span className="text-[10px] text-nutri-secondary block leading-tight">
                {humanDate.sublabel}
              </span>
            </div>
            {/* Native calendar date picker overlay */}
            <input
              type="date"
              value={currentDateKey}
              onChange={(e) => {
                if (e.target.value) setCurrentDateKey(e.target.value);
              }}
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              title="Jump to date"
            />
          </div>

          <button
            type="button"
            onClick={handleNextDay}
            className="p-2 rounded-xl text-nutri-secondary hover:text-nutri-green hover:bg-white transition-all cursor-pointer shadow-none hover:shadow-xs"
            aria-label="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {!humanDate.isToday && (
            <button
              type="button"
              onClick={handleJumpToday}
              className="px-2.5 py-1 text-[11px] font-bold rounded-xl bg-nutri-green text-white hover:bg-nutri-green-dark transition-colors cursor-pointer"
            >
              Today
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm rounded-2xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => fetchDiary(currentDateKey, { bypassCache: true })}
            className="text-xs font-bold underline hover:text-rose-900 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Top Nutrition Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Calories Card */}
        <Card className="p-5 bg-white border border-nutri-border rounded-3xl shadow-xs space-y-3 relative overflow-hidden md:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-nutri-secondary flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-orange-500 fill-orange-500" /> Calories
            </span>
            <button
              type="button"
              onClick={() => setGoalsModalOpen(true)}
              className="text-[11px] font-bold text-nutri-green hover:underline cursor-pointer flex items-center gap-1"
            >
              <Target className="w-3.5 h-3.5" />
              {goals.dailyCalorieGoal ? "Edit Goal" : "+ Set Goal"}
            </button>
          </div>

          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="font-heading font-extrabold text-3xl sm:text-4xl text-nutri-charcoal">
                {totals.calories}
              </span>
              <span className="text-xs font-bold text-nutri-secondary">
                {goals.dailyCalorieGoal ? `/ ${goals.dailyCalorieGoal} kcal` : "kcal"}
              </span>
            </div>

            {goals.dailyCalorieGoal ? (
              <div className="mt-2 space-y-1.5">
                <div className="w-full bg-nutri-bg rounded-full h-2.5 overflow-hidden border border-nutri-border-light">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      goals.calorieProgressPercent > 100 ? "bg-rose-500" : "bg-nutri-green"
                    }`}
                    style={{ width: `${Math.min(100, goals.calorieProgressPercent)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold">
                  {goals.remainingCalories !== null && goals.remainingCalories >= 0 ? (
                    <span className="text-nutri-green">
                      {goals.remainingCalories} kcal remaining
                    </span>
                  ) : (
                    <span className="text-rose-600">
                      +{Math.abs(goals.remainingCalories || 0)} kcal over goal
                    </span>
                  )}
                  <span className="text-nutri-secondary">{goals.calorieProgressPercent}%</span>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-nutri-muted mt-2">
                No goal set yet. Tap &apos;+ Set Goal&apos; to target daily calories.
              </p>
            )}
          </div>
        </Card>

        {/* Protein Macro Card */}
        <Card className="p-5 bg-white border border-nutri-border rounded-3xl shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-nutri-secondary flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-nutri-green" /> Protein
            </span>
            {goals.proteinGoal && (
              <span className="text-[10px] font-bold text-nutri-green bg-nutri-green-light px-2 py-0.5 rounded-md border border-nutri-border-light">
                Goal: {goals.proteinGoal}g
              </span>
            )}
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="font-heading font-extrabold text-2xl sm:text-3xl text-nutri-charcoal">
                {totals.protein}
              </span>
              <span className="text-xs font-bold text-nutri-secondary">g</span>
            </div>
            {goals.proteinGoal ? (
              <div className="mt-2 space-y-1">
                <div className="w-full bg-nutri-bg rounded-full h-2 overflow-hidden border border-nutri-border-light">
                  <div
                    className="h-full bg-nutri-green rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, goals.proteinProgressPercent)}%` }}
                  />
                </div>
                <span className="text-[10px] text-nutri-secondary block text-right font-bold">
                  {goals.proteinProgressPercent}% of goal
                </span>
              </div>
            ) : (
              <span className="text-[11px] text-nutri-muted block mt-2">Muscle repair &amp; recovery</span>
            )}
          </div>
        </Card>

        {/* Carbohydrates Macro Card */}
        <Card className="p-5 bg-white border border-nutri-border rounded-3xl shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-nutri-secondary flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Carbohydrates
            </span>
            {goals.carbohydrateGoal && (
              <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md">
                Goal: {goals.carbohydrateGoal}g
              </span>
            )}
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="font-heading font-extrabold text-2xl sm:text-3xl text-nutri-charcoal">
                {totals.carbohydrates}
              </span>
              <span className="text-xs font-bold text-nutri-secondary">g</span>
            </div>
            {goals.carbohydrateGoal ? (
              <div className="mt-2 space-y-1">
                <div className="w-full bg-nutri-bg rounded-full h-2 overflow-hidden border border-nutri-border-light">
                  <div
                    className="h-full bg-amber-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, goals.carbsProgressPercent)}%` }}
                  />
                </div>
                <span className="text-[10px] text-nutri-secondary block text-right font-bold">
                  {goals.carbsProgressPercent}% of goal
                </span>
              </div>
            ) : (
              <span className="text-[11px] text-nutri-muted block mt-2">Daily workout fuel</span>
            )}
          </div>
        </Card>

        {/* Fat Macro Card */}
        <Card className="p-5 bg-white border border-nutri-border rounded-3xl shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-nutri-secondary flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Healthy Fats
            </span>
            {goals.fatGoal && (
              <span className="text-[10px] font-bold text-indigo-800 bg-indigo-50 px-2 py-0.5 rounded-md">
                Goal: {goals.fatGoal}g
              </span>
            )}
          </div>
          <div>
            <div className="flex items-baseline gap-1">
              <span className="font-heading font-extrabold text-2xl sm:text-3xl text-nutri-charcoal">
                {totals.fat}
              </span>
              <span className="text-xs font-bold text-nutri-secondary">g</span>
            </div>
            {goals.fatGoal ? (
              <div className="mt-2 space-y-1">
                <div className="w-full bg-nutri-bg rounded-full h-2 overflow-hidden border border-nutri-border-light">
                  <div
                    className="h-full bg-indigo-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, goals.fatProgressPercent)}%` }}
                  />
                </div>
                <span className="text-[10px] text-nutri-secondary block text-right font-bold">
                  {goals.fatProgressPercent}% of goal
                </span>
              </div>
            ) : (
              <span className="text-[11px] text-nutri-muted block mt-2">Hormonal balance</span>
            )}
          </div>
        </Card>
      </div>

      {/* Water Intake & Sugar Tracking Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <WaterIntakeCard
          dateKey={currentDateKey}
          water={water}
          isAuthenticated={isAuthenticated}
          onUpdate={() => fetchDiary(currentDateKey)}
        />
        <SugarTrackerCard
          sugar={sugar}
          isAuthenticated={isAuthenticated}
          onUpdate={() => fetchDiary(currentDateKey)}
        />
      </div>

      {/* Primary Action: Prominent Scan Your Meal Section */}
      <section
        aria-label="Scan Your Meal"
        className="bg-[#EAF4E3]/75 border border-[#2F7D16]/25 rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#2F7D16] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Camera className="w-6 h-6 sm:w-7 sm:h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="font-heading font-extrabold text-base sm:text-lg text-[#111111] leading-tight">
                Scan Your Meal
              </h2>
              <p className="text-xs sm:text-sm text-[#4B5563] leading-snug">
                Snap a photo of your meal and let AI estimate its calories, protein, carbs and fats.
              </p>
              <p className="text-[11px] font-medium text-[#2F7D16]">
                Upload a photo or take one using your camera.
              </p>
            </div>
          </div>

          <div className="shrink-0 w-full md:w-auto">
            <Button
              type="button"
              onClick={() => handleOpenScannerModal(MealType.LUNCH)}
              className="w-full md:w-auto bg-[#2F7D16] hover:bg-[#24630F] text-white font-extrabold text-sm px-6 py-3 h-auto rounded-2xl shadow-xs cursor-pointer transition-colors"
            >
              <Camera className="w-4 h-4 mr-2" />
              Scan My Meal
            </Button>
          </div>
        </div>
      </section>

      {/* Secondary Actions & Kiosk Sync Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white border border-nutri-border rounded-2xl">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-nutri-green shrink-0" />
          <span className="text-xs text-nutri-secondary leading-snug">
            Completed NutriFlexs express kiosk orders are synced automatically.
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleOpenSearchModal("BREAKFAST")}
            className="text-xs font-bold border-nutri-border text-nutri-charcoal hover:bg-nutri-green-soft cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 mr-1" /> Add Food
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCustomFoodModalOpen(true)}
            className="text-xs font-bold border-nutri-border text-nutri-charcoal hover:bg-nutri-green-soft cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 mr-1.5 text-amber-600" /> Custom Food
          </Button>
        </div>
      </div>

      {/* 4 Meal Diary Categories */}
      <div className="space-y-5">
        {(["BREAKFAST", "LUNCH", "SNACKS", "DINNER"] as const).map((mealType) => {
          const section: MealDiarySection = diary?.meals?.[mealType] || {
            mealType,
            label: mealType === "BREAKFAST" ? "Breakfast" : mealType === "LUNCH" ? "Lunch" : mealType === "SNACKS" ? "Evening Snacks" : "Dinner",
            items: [],
            totals: { calories: 0, protein: 0, carbohydrates: 0, fat: 0 },
          };

          const IconComponent = MEAL_ICONS[mealType] || Utensils;
          const colors = MEAL_COLORS[mealType] || MEAL_COLORS.LUNCH;

          return (
            <Card
              key={mealType}
              className="bg-white border border-nutri-border rounded-3xl p-5 shadow-xs overflow-hidden transition-all"
            >
              {/* Meal Section Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-nutri-border-light">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-2xl ${colors.bg} ${colors.border} border flex items-center justify-center ${colors.text}`}>
                    <IconComponent className="w-5 h-5 stroke-[2.2]" />
                  </div>
                  <div>
                    <h3 className="font-heading font-extrabold text-base sm:text-lg text-nutri-charcoal">
                      {section.label}
                    </h3>
                    <div className="flex items-center gap-3 text-xs text-nutri-secondary mt-0.5">
                      <span className="font-bold text-nutri-green">
                        {section.totals.calories} kcal
                      </span>
                      <span>·</span>
                      <span>P: <strong>{section.totals.protein}g</strong></span>
                      <span>·</span>
                      <span>C: <strong>{section.totals.carbohydrates}g</strong></span>
                      <span>·</span>
                      <span>F: <strong>{section.totals.fat}g</strong></span>
                    </div>
                    {mealType === "SNACKS" && (
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-orange-800 bg-orange-100/80 border border-orange-200/90 px-2 py-0.5 rounded-full">
                          Miscellaneous Snacks
                        </span>
                        <span className="text-[10px] text-nutri-muted font-medium hidden sm:inline">
                          Biscuits, namkeen, chips, sandwiches, popcorn & makhana
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenScannerModal(mealType as MealType)}
                    className="text-xs font-bold border-nutri-green/40 text-nutri-green hover:bg-nutri-green-light py-1.5 px-3 rounded-xl cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 mr-1" /> Scan Meal
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenSearchModal(mealType)}
                    className="text-xs font-bold border-nutri-green text-nutri-green hover:bg-nutri-green-light py-1.5 px-3 rounded-xl cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Add Food
                  </Button>
                </div>
              </div>

              {/* Items List */}
              <div className="pt-3">
                {loading ? (
                  <div className="py-6 flex items-center justify-center text-xs text-nutri-muted space-x-2">
                    <Loader2 className="w-4 h-4 animate-spin text-nutri-green" />
                    <span>Loading diary...</span>
                  </div>
                ) : section.items.length === 0 ? (
                  <div className="py-6 text-center text-xs text-nutri-muted space-y-1">
                    <p>No items logged for {section.label.toLowerCase()} yet.</p>
                    {mealType === "SNACKS" && (
                      <p className="text-[11px] text-nutri-secondary">
                        Log biscuits, namkeen, chips, sandwiches, popcorn, or custom snacks.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-nutri-border-light">
                    {section.items.map((item) => (
                      <div
                        key={item.id}
                        className="py-3 flex items-center justify-between gap-3 hover:bg-nutri-bg/50 px-2 rounded-xl transition-colors group"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-heading font-bold text-xs sm:text-sm text-nutri-charcoal">
                              {item.name}
                            </span>
                            {item.isAutoLoggedFromOrder && (
                              <Badge className="bg-nutri-green-light text-nutri-green border-none text-[10px] font-bold py-0.5 px-2">
                                NutriFlexs Kiosk
                              </Badge>
                            )}
                            {(mealType === "SNACKS" || item.category === "Miscellaneous Snacks" || item.category?.toLowerCase().includes("snack")) && !item.isAutoLoggedFromOrder && (
                              <span className="inline-flex items-center text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-orange-50 text-orange-700 border border-orange-200/70">
                                Snack
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-nutri-secondary mt-0.5">
                            {item.quantity} {item.unit}
                            {(item as any).grams ? ` (~${(item as any).grams}g)` : ""}
                          </p>
                        </div>

                        {/* Nutrition details badge */}
                        <div className="text-right shrink-0">
                          <span className="font-heading font-extrabold text-xs sm:text-sm text-nutri-green block">
                            {item.calories} kcal
                          </span>
                          <span className="text-[10px] text-nutri-muted font-medium block">
                            P: {item.protein}g · C: {item.carbohydrates}g · F: {item.fat}g
                          </span>
                          <span className="text-[10px] font-semibold block text-amber-800">
                            {item.hasSugarData && item.totalSugar !== null && item.totalSugar !== undefined
                              ? `Sugar: ${item.totalSugar}g${item.addedSugar !== null && item.addedSugar !== undefined ? ` (${item.addedSugar}g added)` : ""}`
                              : "Sugar: Not available"}
                          </span>
                        </div>

                        {/* Edit & Delete actions */}
                        <div className="flex items-center gap-1 shrink-0 pl-1">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(item, mealType)}
                            className="p-1.5 rounded-lg text-nutri-muted hover:text-nutri-charcoal hover:bg-nutri-border-light transition-colors cursor-pointer"
                            title="Edit entry"
                            aria-label={`Edit ${item.name}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {/* General Disclaimer */}
      <div className="text-center p-4 text-[11px] text-nutri-muted max-w-xl mx-auto space-y-1">
        <p>
          * Nutritional values are standard reference estimates. NutriFlexs provides this food tracker for general wellness monitoring, not clinical diagnosis or medical dietetics.
        </p>
      </div>

      {/* Modals */}
      <FoodSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onFoodAdded={() => fetchDiary(currentDateKey)}
        initialMealType={searchModalMealType}
        dateKey={currentDateKey}
        onOpenCustomFood={() => setCustomFoodModalOpen(true)}
        isGuest={!isAuthenticated}
      />

      <CustomFoodModal
        isOpen={customFoodModalOpen}
        onClose={() => setCustomFoodModalOpen(false)}
        onCustomFoodCreated={() => fetchDiary(currentDateKey)}
        targetMealType={searchModalMealType}
        dateKey={currentDateKey}
        isGuest={!isAuthenticated}
      />

      <EditLogModal
        isOpen={editLogModalOpen}
        onClose={() => {
          setEditLogModalOpen(false);
          setSelectedLogItem(null);
        }}
        onLogUpdated={() => fetchDiary(currentDateKey)}
        item={selectedLogItem}
        isGuest={!isAuthenticated}
      />

      <NutritionGoalsModal
        isOpen={goalsModalOpen}
        onClose={() => setGoalsModalOpen(false)}
        onGoalsUpdated={() => fetchDiary(currentDateKey)}
        onRetakeOnboarding={
          onRetakeOnboarding || (() => router.push("/nutrition/onboarding?retake=true"))
        }
        currentGoals={{
          dailyCalorieGoal: goals.dailyCalorieGoal,
          proteinGoal: goals.proteinGoal,
          carbohydrateGoal: goals.carbohydrateGoal,
          fatGoal: goals.fatGoal,
          waterGoalMl: goals.waterGoalMl,
          sugarTarget: goals.sugarTarget,
          addedSugarTarget: goals.addedSugarTarget,
        }}
        isGuest={!isAuthenticated}
      />

      <AIMealScannerModal
        isOpen={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        initialMealType={scannerMealType}
        dateKey={currentDateKey}
        onScanSuccess={() => fetchDiary(currentDateKey)}
      />
    </div>
  );
}

