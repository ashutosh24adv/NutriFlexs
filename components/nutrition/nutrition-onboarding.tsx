"use client";

import React, { useState, useMemo, useRef } from "react";
import { NutriFlexsLogo } from "@/components/ui/logo";
import {
  Flame,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Scale,
  Sparkles,
  Dumbbell,
  Apple,
  TrendingUp,
  TrendingDown,
  Activity,
  Heart,
  Calendar,
  AlertCircle,
  Clock,
  Utensils,
  Shield,
  Loader2,
  Check,
  User,
  Home,
  Trophy,
  Layers,
  Leaf,
  Egg,
  Drumstick,
  Stethoscope,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  QuestionId,
  QUESTION_DEFINITIONS,
  OnboardingData,
  getActiveFlow,
  pruneIrrelevantAnswers,
  validateQuestionNode,
  getQuestionCountBeforeSummary,
  normalizeGoal,
  normalizeWorkoutFrequency,
} from "@/lib/onboarding-engine";
import { calculateNutritionTargets } from "@/services/nutrition-onboarding.service";

interface NutritionOnboardingProps {
  initialStep?: number;
  initialData?: OnboardingData | null;
  onComplete?: () => void;
  onExit?: () => void;
}

const PROTEIN_OPTIONS_BY_DIET: Record<string, string[]> = {
  vegetarian: [
    "Paneer",
    "Tofu",
    "Dal & Legumes",
    "Soya Chunks",
    "Curd / Greek Yogurt",
    "Whey / Plant Protein",
    "Nuts & Seeds",
  ],
  vegan: [
    "Tofu & Tempeh",
    "Lentils & Chickpeas",
    "Soya Chunks",
    "Seitan",
    "Pea / Soy Protein",
    "Quinoa, Nuts & Seeds",
  ],
  eggetarian: [
    "Whole Eggs",
    "Egg Whites",
    "Paneer",
    "Milk & Curd",
    "Dal & Legumes",
    "Whey Protein",
  ],
  non_vegetarian: [
    "Chicken Breast",
    "Fish & Seafood",
    "Eggs",
    "Paneer / Dairy",
    "Dal & Legumes",
    "Whey Protein",
  ],
};

const ALLERGY_OPTIONS = [
  "Lactose / Dairy",
  "Gluten / Wheat",
  "Peanuts / Tree Nuts",
  "Soy",
  "Eggs",
  "Shellfish / Seafood",
];

const MEAL_TIME_OPTIONS = [
  "Breakfast",
  "Lunch",
  "Evening Snack",
  "Post-workout",
  "Dinner",
];

function OptionCard({
  selected,
  onClick,
  title,
  subtitle,
  icon: Icon,
  compact = false,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  subtitle?: string;
  icon?: any;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "w-full text-left rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2F7D16]",
        compact ? "p-3" : "p-3.5 sm:p-4",
        selected
          ? "border-[#2F7D16] bg-[#EAF4E3] shadow-2xs ring-1 ring-[#2F7D16]/20"
          : "border-[#E5E7E2] bg-white hover:border-[#2F7D16]/50 hover:bg-[#F3F7EE]/60"
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <div
            className={cn(
              "w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors",
              selected ? "bg-[#2F7D16] text-white" : "bg-[#F3F7EE] text-[#2F7D16]"
            )}
          >
            <Icon className="w-4 h-4" />
          </div>
        )}
        <div className="min-w-0">
          <div className="font-heading font-bold text-sm text-[#111111] leading-snug">
            {title}
          </div>
          {subtitle && (
            <div className="text-xs text-[#4B5563] mt-0.5 leading-snug">{subtitle}</div>
          )}
        </div>
      </div>
      <div
        className={cn(
          "w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
          selected ? "border-[#2F7D16] bg-[#2F7D16] text-white" : "border-[#D1D5DB] bg-white"
        )}
      >
        {selected && <Check className="w-3 h-3 stroke-[3]" />}
      </div>
    </button>
  );
}

export function NutritionOnboarding({
  initialData = null,
  onComplete,
  onExit,
}: NutritionOnboardingProps) {
  const [formData, setFormData] = useState<OnboardingData>(() => ({
    currentNodeId: initialData?.currentNodeId || null,
    gender: initialData?.gender || initialData?.sex || null,
    sex: initialData?.gender || initialData?.sex || null,
    birthDate: initialData?.birthDate || null,
    birthDateSkipped: initialData?.birthDateSkipped || false,
    heightCm: initialData?.heightCm || null,
    heightUnit: initialData?.heightUnit || "cm",
    heightSkipped: initialData?.heightSkipped || false,
    primaryGoal: initialData?.primaryGoal || null,
    weightKg: initialData?.weightKg || null,
    weightUnit: initialData?.weightUnit || "kg",
    desiredGoalTarget: initialData?.desiredGoalTarget || { targetWeightKg: null },
    preferredPace: initialData?.preferredPace || null,
    desiredTimelineWeeks: initialData?.desiredTimelineWeeks || null,
    maintainFocus: initialData?.maintainFocus || null,
    fitnessObjective: initialData?.fitnessObjective || null,
    activityLevel: initialData?.activityLevel || null,
    workoutFrequency: initialData?.workoutFrequency || null,
    workoutType: initialData?.workoutType || null,
    dietPreference: initialData?.dietPreference || null,
    proteinSources: initialData?.proteinSources || [],
    hasAllergies: initialData?.hasAllergies || null,
    allergyDetails: initialData?.allergyDetails || [],
    allergyOtherText: initialData?.allergyOtherText || "",
    dietitianConsultation: initialData?.dietitianConsultation || null,
    preferredMealTimes: initialData?.preferredMealTimes || [],
    customCalorieTarget: initialData?.customCalorieTarget || null,
    customProteinTarget: initialData?.customProteinTarget || null,
    customCarbsTarget: initialData?.customCarbsTarget || null,
    customFatTarget: initialData?.customFatTarget || null,
    calorieRolloverEnabled: initialData?.calorieRolloverEnabled ?? false,
    notificationsEnabled: initialData?.notificationsEnabled ?? true,
  }));

  const [heightFeet, setHeightFeet] = useState<string>(() => {
    if (initialData?.heightCm) {
      const totalInches = Math.round(initialData.heightCm / 2.54);
      return String(Math.floor(totalInches / 12));
    }
    return "";
  });
  const [heightInches, setHeightInches] = useState<string>(() => {
    if (initialData?.heightCm) {
      const totalInches = Math.round(initialData.heightCm / 2.54);
      return String(totalInches % 12);
    }
    return "";
  });
  const [weightDisplay, setWeightDisplay] = useState<string>(() => {
    if (!initialData?.weightKg) return "";
    return initialData.weightUnit === "lbs"
      ? String(Math.round(initialData.weightKg * 2.20462))
      : String(initialData.weightKg);
  });
  const [targetWeightDisplay, setTargetWeightDisplay] = useState<string>(() => {
    const tw = initialData?.desiredGoalTarget?.targetWeightKg;
    if (!tw) return "";
    return initialData?.weightUnit === "lbs"
      ? String(Math.round(tw * 2.20462))
      : String(tw);
  });

  const activeFlow = useMemo(() => getActiveFlow(formData), [formData]);

  const [currentNodeId, setCurrentNodeId] = useState<QuestionId>(() => {
    if (initialData?.currentNodeId && activeFlow.includes(initialData.currentNodeId)) {
      return initialData.currentNodeId;
    }
    return activeFlow[0];
  });

  const [stepError, setStepError] = useState<string | null>(null);
  const [savingExit, setSavingExit] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  const currentIndex = activeFlow.indexOf(currentNodeId);
  const safeIndex = currentIndex >= 0 ? currentIndex : 0;
  const activeNode = activeFlow[safeIndex];
  const questionCount = getQuestionCountBeforeSummary(activeFlow);
  const isSummaryOrDone =
    activeNode === "summary_targets" || activeNode === "completion_ready";
  const progressPercent = isSummaryOrDone
    ? 100
    : Math.min(100, Math.round(((safeIndex + 1) / Math.max(1, questionCount)) * 100));

  const currentDefinition = QUESTION_DEFINITIONS[activeNode];

  const updateAnswers = (patch: Partial<OnboardingData>) => {
    setStepError(null);
    setFormData((prev) => {
      const merged = { ...prev, ...patch };
      const nextFlow = getActiveFlow(merged);
      return pruneIrrelevantAnswers(merged, nextFlow);
    });
  };

  const toggleMultiItem = (
    field: "proteinSources" | "allergyDetails" | "preferredMealTimes",
    item: string
  ) => {
    const current = (formData[field] as string[]) || [];
    const exists = current.includes(item);
    const updated = exists ? current.filter((x) => x !== item) : [...current, item];
    updateAnswers({ [field]: updated });
  };

  const persistProgress = async (nextNodeId: QuestionId, nextStepNumber: number) => {
    try {
      await fetch("/api/nutrition/onboarding/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: nextStepNumber,
          data: { ...formData, currentNodeId: nextNodeId },
        }),
      });
    } catch {
      // Non-blocking background progress save
    }
  };

  const handleNext = () => {
    const err = validateQuestionNode(activeNode, formData);
    if (err) {
      setStepError(err);
      return;
    }

    const nextFlow = getActiveFlow(formData);
    const idx = nextFlow.indexOf(activeNode);
    const nextNode = nextFlow[idx + 1];
    if (nextNode) {
      setStepError(null);
      setCurrentNodeId(nextNode);
      setFormData((prev) => ({ ...prev, currentNodeId: nextNode }));
      persistProgress(nextNode, idx + 2);
    }
  };

  const handleBack = () => {
    if (safeIndex <= 0) return;
    setStepError(null);
    const prevNode = activeFlow[safeIndex - 1];
    setCurrentNodeId(prevNode);
    setFormData((prev) => ({ ...prev, currentNodeId: prevNode }));
  };

  const handleSaveAndExit = async () => {
    if (savingExit) return;
    setSavingExit(true);
    await persistProgress(activeNode, safeIndex + 1);
    setSavingExit(false);
    onExit?.();
  };

  const handleFinalize = async () => {
    if (isSubmittingRef.current || completing) return;
    isSubmittingRef.current = true;
    setCompleting(true);
    setFinalizeError(null);

    try {
      const res = await fetch("/api/nutrition/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, currentNodeId: "completion_ready" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFinalizeError(json.error || "Unable to save your nutrition plan. Please try again.");
        return;
      }
      setCurrentNodeId("completion_ready");
    } catch {
      setFinalizeError("Network error while saving your nutrition plan. Please retry.");
    } finally {
      setCompleting(false);
      isSubmittingRef.current = false;
    }
  };

  const calculatedTargets = useMemo(() => calculateNutritionTargets(formData), [formData]);

  const currentNodeValid = useMemo(
    () => validateQuestionNode(activeNode, formData) === null,
    [activeNode, formData]
  );

  const normalizedGoal = normalizeGoal(formData.primaryGoal);
  const normalizedFreq = normalizeWorkoutFrequency(formData.workoutFrequency);
  const proteinOptions =
    PROTEIN_OPTIONS_BY_DIET[formData.dietPreference || "vegetarian"] ||
    PROTEIN_OPTIONS_BY_DIET.vegetarian;

  return (
    <div className="bg-white rounded-3xl border border-[#E5E7E2] shadow-sm overflow-hidden flex flex-col">
      {/* Compact Header */}
      <header className="px-4 sm:px-6 pt-4 pb-3 border-b border-[#E5E7E2] bg-[#F3F7EE]/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <NutriFlexsLogo size="sm" />
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-[#EAF4E3] text-[#2F7D16] border border-[#2F7D16]/20 tabular-nums">
              {activeNode === "summary_targets"
                ? "Plan Summary"
                : activeNode === "completion_ready"
                  ? "Completed"
                  : `Question ${safeIndex + 1} of ${questionCount}`}
            </span>
            {onExit && activeNode !== "completion_ready" && (
              <button
                type="button"
                onClick={handleSaveAndExit}
                disabled={savingExit}
                className="text-xs font-semibold text-[#4B5563] hover:text-[#111111] px-2.5 py-1 rounded-lg hover:bg-white transition-colors cursor-pointer"
              >
                {savingExit ? "Saving..." : "Save & Exit"}
              </button>
            )}
          </div>
        </div>

        {/* Thin Smooth Progress Bar */}
        <div className="w-full h-1.5 bg-[#E5E7E2] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#2F7D16] rounded-full transition-all duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Main Question Area */}
      <div className="p-5 sm:p-7 space-y-5">
        {activeNode !== "completion_ready" && (
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold font-heading text-[#111111] tracking-tight">
              {currentDefinition.title}
            </h1>
            {currentDefinition.description && (
              <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
                {currentDefinition.description}
              </p>
            )}
          </div>
        )}

        {stepError && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{stepError}</span>
          </div>
        )}

        {/* 1. GENDER */}
        {activeNode === "gender" && (
          <div className="space-y-2.5">
            <OptionCard
              selected={formData.gender === "male"}
              onClick={() => updateAnswers({ gender: "male", sex: "male" })}
              icon={User}
              title="Male"
            />
            <OptionCard
              selected={formData.gender === "female"}
              onClick={() => updateAnswers({ gender: "female", sex: "female" })}
              icon={User}
              title="Female"
            />
            <OptionCard
              selected={formData.gender === "prefer_not_to_say"}
              onClick={() =>
                updateAnswers({ gender: "prefer_not_to_say", sex: "prefer_not_to_say" })
              }
              icon={Shield}
              title="Prefer not to say"
              subtitle="Uses a balanced gender-neutral baseline"
            />
          </div>
        )}

        {/* 2. BIRTH DATE */}
        {activeNode === "birth_date" && (
          <div className="space-y-3">
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#2F7D16] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={formData.birthDate || ""}
                max={new Date().toISOString().split("T")[0]}
                onChange={(e) =>
                  updateAnswers({
                    birthDate: e.target.value || null,
                    birthDateSkipped: false,
                  })
                }
                className="w-full pl-10 pr-4 py-3 rounded-2xl border border-[#E5E7E2] bg-[#FCFDFC] text-sm font-semibold text-[#111111] focus:outline-none focus:border-[#2F7D16]"
              />
            </div>
            <OptionCard
              compact
              selected={Boolean(formData.birthDateSkipped)}
              onClick={() =>
                updateAnswers({
                  birthDateSkipped: !formData.birthDateSkipped,
                  birthDate: !formData.birthDateSkipped ? null : formData.birthDate,
                })
              }
              title="Skip / Prefer not to say"
              subtitle="Uses standard adult age baseline"
            />
          </div>
        )}

        {/* 3. HEIGHT */}
        {activeNode === "height" && (
          <div className="space-y-3">
            <div className="inline-flex rounded-full bg-[#F3F7EE] p-1 border border-[#E5E7E2]">
              {(["cm", "ft"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => updateAnswers({ heightUnit: unit, heightSkipped: false })}
                  className={cn(
                    "px-4 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer",
                    (formData.heightUnit || "cm") === unit
                      ? "bg-[#2F7D16] text-white"
                      : "text-[#4B5563] hover:text-[#111111]"
                  )}
                >
                  {unit === "cm" ? "Centimetres (cm)" : "Feet & Inches (ft/in)"}
                </button>
              ))}
            </div>

            {(formData.heightUnit || "cm") === "cm" ? (
              <div className="relative">
                <input
                  type="number"
                  min={90}
                  max={250}
                  placeholder="e.g. 175"
                  value={formData.heightCm || ""}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    updateAnswers({
                      heightCm: Number.isFinite(val) ? val : null,
                      heightSkipped: false,
                    });
                  }}
                  className="w-full px-4 py-3 rounded-2xl border border-[#E5E7E2] bg-[#FCFDFC] text-sm font-semibold text-[#111111] focus:outline-none focus:border-[#2F7D16]"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#4B5563]">
                  cm
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="relative">
                  <input
                    type="number"
                    min={3}
                    max={8}
                    placeholder="5"
                    value={heightFeet}
                    onChange={(e) => {
                      const ft = e.target.value;
                      setHeightFeet(ft);
                      const fNum = parseInt(ft || "0", 10);
                      const iNum = parseInt(heightInches || "0", 10);
                      const cm = Math.round((fNum * 12 + iNum) * 2.54);
                      updateAnswers({ heightCm: cm > 0 ? cm : null, heightSkipped: false });
                    }}
                    className="w-full px-4 py-3 rounded-2xl border border-[#E5E7E2] bg-[#FCFDFC] text-sm font-semibold text-[#111111] focus:outline-none focus:border-[#2F7D16]"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#4B5563]">
                    ft
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={11}
                    placeholder="9"
                    value={heightInches}
                    onChange={(e) => {
                      const inc = e.target.value;
                      setHeightInches(inc);
                      const fNum = parseInt(heightFeet || "0", 10);
                      const iNum = parseInt(inc || "0", 10);
                      const cm = Math.round((fNum * 12 + iNum) * 2.54);
                      updateAnswers({ heightCm: cm > 0 ? cm : null, heightSkipped: false });
                    }}
                    className="w-full px-4 py-3 rounded-2xl border border-[#E5E7E2] bg-[#FCFDFC] text-sm font-semibold text-[#111111] focus:outline-none focus:border-[#2F7D16]"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#4B5563]">
                    in
                  </span>
                </div>
              </div>
            )}

            <OptionCard
              compact
              selected={Boolean(formData.heightSkipped)}
              onClick={() =>
                updateAnswers({
                  heightSkipped: !formData.heightSkipped,
                  heightCm: !formData.heightSkipped ? null : formData.heightCm,
                })
              }
              title="Skip / Prefer not to say"
            />
          </div>
        )}

        {/* 4. CURRENT WEIGHT */}
        {activeNode === "current_weight" && (
          <div className="space-y-3">
            <div className="inline-flex rounded-full bg-[#F3F7EE] p-1 border border-[#E5E7E2]">
              {(["kg", "lbs"] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => {
                    updateAnswers({ weightUnit: unit });
                    if (formData.weightKg) {
                      setWeightDisplay(
                        unit === "lbs"
                          ? String(Math.round(formData.weightKg * 2.20462))
                          : String(formData.weightKg)
                      );
                    }
                  }}
                  className={cn(
                    "px-4 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer",
                    (formData.weightUnit || "kg") === unit
                      ? "bg-[#2F7D16] text-white"
                      : "text-[#4B5563] hover:text-[#111111]"
                  )}
                >
                  {unit.toUpperCase()}
                </button>
              ))}
            </div>
            <div className="relative">
              <Scale className="w-4 h-4 text-[#2F7D16] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="number"
                step="0.1"
                placeholder={(formData.weightUnit || "kg") === "kg" ? "e.g. 72" : "e.g. 158"}
                value={weightDisplay}
                onChange={(e) => {
                  setWeightDisplay(e.target.value);
                  const num = parseFloat(e.target.value);
                  const kg = Number.isFinite(num)
                    ? (formData.weightUnit || "kg") === "lbs"
                      ? Math.round((num / 2.20462) * 10) / 10
                      : num
                    : null;
                  updateAnswers({ weightKg: kg });
                }}
                className="w-full pl-10 pr-12 py-3 rounded-2xl border border-[#E5E7E2] bg-[#FCFDFC] text-sm font-semibold text-[#111111] focus:outline-none focus:border-[#2F7D16]"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#4B5563]">
                {formData.weightUnit || "kg"}
              </span>
            </div>
          </div>
        )}

        {/* 5. PRIMARY GOAL */}
        {activeNode === "primary_goal" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <OptionCard
              selected={normalizedGoal === "lose_weight"}
              onClick={() => updateAnswers({ primaryGoal: "lose_weight" })}
              icon={TrendingDown}
              title="Weight Loss"
              subtitle="Calorie deficit while preserving lean muscle"
            />
            <OptionCard
              selected={normalizedGoal === "gain_weight_build_muscle"}
              onClick={() => updateAnswers({ primaryGoal: "gain_weight_build_muscle" })}
              icon={TrendingUp}
              title="Weight Gain & Muscle"
              subtitle="Clean surplus + high-protein hypertrophy fuel"
            />
            <OptionCard
              selected={normalizedGoal === "maintain"}
              onClick={() => updateAnswers({ primaryGoal: "maintain" })}
              icon={Scale}
              title="Weight Maintenance"
              subtitle="Balanced daily intake and steady energy"
            />
            <OptionCard
              selected={normalizedGoal === "improve_fitness"}
              onClick={() => updateAnswers({ primaryGoal: "improve_fitness" })}
              icon={Activity}
              title="Improve Fitness"
              subtitle="Body composition, stamina & recovery"
            />
          </div>
        )}

        {/* 6. TARGET WEIGHT */}
        {activeNode === "target_weight" && (
          <div className="space-y-3">
            <div className="relative">
              <Scale className="w-4 h-4 text-[#2F7D16] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="number"
                step="0.1"
                placeholder={(formData.weightUnit || "kg") === "kg" ? "e.g. 68" : "e.g. 150"}
                value={targetWeightDisplay}
                onChange={(e) => {
                  setTargetWeightDisplay(e.target.value);
                  const num = parseFloat(e.target.value);
                  const kg = Number.isFinite(num)
                    ? (formData.weightUnit || "kg") === "lbs"
                      ? Math.round((num / 2.20462) * 10) / 10
                      : num
                    : null;
                  updateAnswers({
                    desiredGoalTarget: {
                      ...(formData.desiredGoalTarget || {}),
                      targetWeightKg: kg,
                    },
                  });
                }}
                className="w-full pl-10 pr-12 py-3 rounded-2xl border border-[#E5E7E2] bg-[#FCFDFC] text-sm font-semibold text-[#111111] focus:outline-none focus:border-[#2F7D16]"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-[#4B5563]">
                {formData.weightUnit || "kg"}
              </span>
            </div>
            {formData.weightKg && formData.desiredGoalTarget?.targetWeightKg && (
              <p className="text-xs font-semibold text-[#2F7D16] bg-[#EAF4E3]/70 px-3.5 py-2 rounded-xl border border-[#CFE5C3]">
                Goal delta:{" "}
                {Math.abs(
                  Math.round((formData.desiredGoalTarget.targetWeightKg - formData.weightKg) * 10) / 10
                )}{" "}
                kg {normalizedGoal === "lose_weight" ? "to lose" : "to gain"}
              </p>
            )}
          </div>
        )}

        {/* 7. MAINTAIN FOCUS */}
        {activeNode === "maintain_focus" && (
          <div className="space-y-2.5">
            <OptionCard
              selected={formData.maintainFocus === "maintain_weight"}
              onClick={() => updateAnswers({ maintainFocus: "maintain_weight" })}
              icon={Scale}
              title="Keep Current Weight Steady"
              subtitle="Maintain energy balance with clean whole-food macros"
            />
            <OptionCard
              selected={formData.maintainFocus === "improve_body_composition"}
              onClick={() => updateAnswers({ maintainFocus: "improve_body_composition" })}
              icon={Sparkles}
              title="Improve Body Composition"
              subtitle="Higher protein ratio to tone up at maintenance calories"
            />
          </div>
        )}

        {/* 8. FITNESS OBJECTIVE */}
        {activeNode === "fitness_objective" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <OptionCard
              selected={formData.fitnessObjective === "body_recomposition"}
              onClick={() => updateAnswers({ fitnessObjective: "body_recomposition" })}
              icon={Dumbbell}
              title="Body Recomposition"
            />
            <OptionCard
              selected={formData.fitnessObjective === "endurance_stamina"}
              onClick={() => updateAnswers({ fitnessObjective: "endurance_stamina" })}
              icon={Flame}
              title="Endurance & Stamina"
            />
            <OptionCard
              selected={formData.fitnessObjective === "athletic_performance"}
              onClick={() => updateAnswers({ fitnessObjective: "athletic_performance" })}
              icon={Trophy}
              title="Athletic Performance"
            />
            <OptionCard
              selected={formData.fitnessObjective === "general_energy"}
              onClick={() => updateAnswers({ fitnessObjective: "general_energy" })}
              icon={Heart}
              title="Everyday Energy"
            />
          </div>
        )}

        {/* 9. GOAL PACE */}
        {activeNode === "weight_loss_pace" && (
          <div className="space-y-2.5">
            <OptionCard
              selected={formData.preferredPace === "slow"}
              onClick={() => updateAnswers({ preferredPace: "slow", desiredTimelineWeeks: 16 })}
              title="Slow & Steady (~0.25 kg/week)"
              subtitle="Gentle adjustment with maximum sustainability"
            />
            <OptionCard
              selected={formData.preferredPace === "moderate"}
              onClick={() =>
                updateAnswers({ preferredPace: "moderate", desiredTimelineWeeks: 12 })
              }
              title="Moderate (~0.4–0.5 kg/week)"
              subtitle="Recommended balance of results and energy"
            />
            <OptionCard
              selected={formData.preferredPace === "fast"}
              onClick={() => updateAnswers({ preferredPace: "fast", desiredTimelineWeeks: 8 })}
              title="Ambitious (~0.7 kg/week)"
              subtitle="Structured target within safe nutritional guardrails"
            />
          </div>
        )}

        {/* 10. WORKOUT FREQUENCY */}
        {activeNode === "workout_frequency" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              { id: "0_sessions", label: "0 sessions / week", sub: "Rest & daily movement" },
              { id: "1_2_sessions", label: "1–2 sessions / week", sub: "Light weekly routine" },
              { id: "3_4_sessions", label: "3–4 sessions / week", sub: "Consistent training" },
              { id: "5_6_sessions", label: "5–6 sessions / week", sub: "High-frequency training" },
              { id: "7_plus_sessions", label: "7+ sessions / week", sub: "Athlete schedule" },
            ].map((opt) => (
              <OptionCard
                key={opt.id}
                compact
                selected={normalizedFreq === opt.id}
                onClick={() => updateAnswers({ workoutFrequency: opt.id as any })}
                icon={Dumbbell}
                title={opt.label}
                subtitle={opt.sub}
              />
            ))}
          </div>
        )}

        {/* 11. ACTIVITY LEVEL (ONLY WHEN 0 SESSIONS) */}
        {activeNode === "activity_level" && (
          <div className="space-y-2.5">
            <OptionCard
              selected={formData.activityLevel === "sedentary"}
              onClick={() => updateAnswers({ activityLevel: "sedentary" })}
              title="Mostly Sedentary"
              subtitle="Desk work with minimal daily walking"
            />
            <OptionCard
              selected={formData.activityLevel === "lightly_active"}
              onClick={() => updateAnswers({ activityLevel: "lightly_active" })}
              title="Lightly Active"
              subtitle="Light daily walks or standing routine"
            />
            <OptionCard
              selected={formData.activityLevel === "moderately_active"}
              onClick={() => updateAnswers({ activityLevel: "moderately_active" })}
              title="Moderately Active"
              subtitle="On your feet most of the day"
            />
          </div>
        )}

        {/* 12. WORKOUT TYPE (ONLY WHEN 1+ SESSIONS) */}
        {activeNode === "workout_type" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <OptionCard
              compact
              selected={formData.workoutType === "gym"}
              onClick={() => updateAnswers({ workoutType: "gym" })}
              icon={Dumbbell}
              title="Gym"
            />
            <OptionCard
              compact
              selected={formData.workoutType === "home_workout"}
              onClick={() => updateAnswers({ workoutType: "home_workout" })}
              icon={Home}
              title="Home Workout"
            />
            <OptionCard
              compact
              selected={formData.workoutType === "sports"}
              onClick={() => updateAnswers({ workoutType: "sports" })}
              icon={Trophy}
              title="Sports"
            />
            <OptionCard
              compact
              selected={formData.workoutType === "mixed"}
              onClick={() => updateAnswers({ workoutType: "mixed" })}
              icon={Layers}
              title="Mixed"
            />
            <OptionCard
              compact
              selected={formData.workoutType === "other"}
              onClick={() => updateAnswers({ workoutType: "other" })}
              icon={Activity}
              title="Other"
            />
          </div>
        )}

        {/* 13. DIETARY PREFERENCE */}
        {activeNode === "diet_preference" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <OptionCard
              selected={formData.dietPreference === "vegetarian"}
              onClick={() => updateAnswers({ dietPreference: "vegetarian" })}
              icon={Leaf}
              title="Vegetarian"
              subtitle="Plant-based + dairy"
            />
            <OptionCard
              selected={formData.dietPreference === "vegan"}
              onClick={() => updateAnswers({ dietPreference: "vegan" })}
              icon={Sparkles}
              title="Vegan"
              subtitle="100% plant-based"
            />
            <OptionCard
              selected={formData.dietPreference === "eggetarian"}
              onClick={() => updateAnswers({ dietPreference: "eggetarian" })}
              icon={Egg}
              title="Eggetarian"
              subtitle="Vegetarian + eggs"
            />
            <OptionCard
              selected={formData.dietPreference === "non_vegetarian"}
              onClick={() => updateAnswers({ dietPreference: "non_vegetarian" })}
              icon={Drumstick}
              title="Non-Vegetarian"
              subtitle="Includes lean meat & fish"
            />
          </div>
        )}

        {/* 14. PROTEIN SOURCES */}
        {activeNode === "protein_sources" && (
          <div className="flex flex-wrap gap-2.5">
            {proteinOptions.map((item) => {
              const selected = (formData.proteinSources || []).includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleMultiItem("proteinSources", item)}
                  aria-pressed={selected}
                  className={cn(
                    "px-4 py-2.5 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5",
                    selected
                      ? "bg-[#2F7D16] text-white border-[#2F7D16] shadow-2xs"
                      : "bg-white text-[#111111] border-[#E5E7E2] hover:border-[#2F7D16]"
                  )}
                >
                  {selected && <Check className="w-3.5 h-3.5" />}
                  <span>{item}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 15. HAS ALLERGIES */}
        {activeNode === "has_allergies" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <OptionCard
              selected={formData.hasAllergies === "no"}
              onClick={() => updateAnswers({ hasAllergies: "no" })}
              icon={CheckCircle2}
              title="No Allergies"
              subtitle="No food restrictions"
            />
            <OptionCard
              selected={formData.hasAllergies === "yes"}
              onClick={() => updateAnswers({ hasAllergies: "yes" })}
              icon={AlertCircle}
              title="Yes, I Have Restrictions"
              subtitle="Specify allergens next"
            />
          </div>
        )}

        {/* 16. ALLERGY DETAILS */}
        {activeNode === "allergy_details" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {ALLERGY_OPTIONS.map((item) => {
                const selected = (formData.allergyDetails || []).includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleMultiItem("allergyDetails", item)}
                    aria-pressed={selected}
                    className={cn(
                      "px-3.5 py-2 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5",
                      selected
                        ? "bg-[#2F7D16] text-white border-[#2F7D16]"
                        : "bg-white text-[#111111] border-[#E5E7E2] hover:border-[#2F7D16]"
                    )}
                  >
                    {selected && <Check className="w-3.5 h-3.5" />}
                    <span>{item}</span>
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              placeholder="Other allergy or intolerance (optional)"
              value={formData.allergyOtherText || ""}
              onChange={(e) => updateAnswers({ allergyOtherText: e.target.value })}
              className="w-full px-4 py-2.5 rounded-2xl border border-[#E5E7E2] bg-[#FCFDFC] text-xs font-medium text-[#111111] focus:outline-none focus:border-[#2F7D16]"
            />
          </div>
        )}

        {/* 17. DIETITIAN GUIDANCE */}
        {activeNode === "dietitian_consultation" && (
          <div className="space-y-2.5">
            <OptionCard
              selected={formData.dietitianConsultation === "currently"}
              onClick={() =>
                updateAnswers({ dietitianConsultation: "currently", followingDietPlan: "yes" })
              }
              icon={Stethoscope}
              title="Yes, following a dietitian-approved plan"
              subtitle="We will keep your targets easy to customize"
            />
            <OptionCard
              selected={formData.dietitianConsultation === "no"}
              onClick={() =>
                updateAnswers({ dietitianConsultation: "no", followingDietPlan: "no" })
              }
              icon={Apple}
              title="No, generate my NutriFlexs plan"
              subtitle="Evidence-based targets from your profile"
            />
            <OptionCard
              selected={formData.dietitianConsultation === "prefer_not_to_say"}
              onClick={() =>
                updateAnswers({
                  dietitianConsultation: "prefer_not_to_say",
                  followingDietPlan: null,
                })
              }
              title="Prefer not to say"
            />
          </div>
        )}

        {/* 18. PREFERRED MEAL TIMING */}
        {activeNode === "preferred_meal_times" && (
          <div className="flex flex-wrap gap-2.5">
            {MEAL_TIME_OPTIONS.map((slot) => {
              const selected = (formData.preferredMealTimes || []).includes(slot);
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => toggleMultiItem("preferredMealTimes", slot)}
                  aria-pressed={selected}
                  className={cn(
                    "px-4 py-2.5 rounded-full text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5",
                    selected
                      ? "bg-[#2F7D16] text-white border-[#2F7D16] shadow-2xs"
                      : "bg-white text-[#111111] border-[#E5E7E2] hover:border-[#2F7D16]"
                  )}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{slot}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* SUMMARY & TARGETS */}
        {activeNode === "summary_targets" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#F3F7EE] border border-[#CFE5C3] p-3.5 text-center">
                <div className="text-[11px] font-bold text-[#4B5563]">Daily Calories</div>
                <div className="text-lg font-extrabold text-[#2F7D16] mt-0.5">
                  {calculatedTargets.dailyCalories ?? "—"} kcal
                </div>
              </div>
              <div className="rounded-2xl bg-[#FCFDFC] border border-[#E5E7E2] p-3.5 text-center">
                <div className="text-[11px] font-bold text-[#4B5563]">Protein</div>
                <div className="text-lg font-extrabold text-[#111111] mt-0.5">
                  {calculatedTargets.proteinGrams ?? "—"}g
                </div>
              </div>
              <div className="rounded-2xl bg-[#FCFDFC] border border-[#E5E7E2] p-3.5 text-center">
                <div className="text-[11px] font-bold text-[#4B5563]">Carbs</div>
                <div className="text-lg font-extrabold text-[#111111] mt-0.5">
                  {calculatedTargets.carbsGrams ?? "—"}g
                </div>
              </div>
              <div className="rounded-2xl bg-[#FCFDFC] border border-[#E5E7E2] p-3.5 text-center">
                <div className="text-[11px] font-bold text-[#4B5563]">Fat</div>
                <div className="text-lg font-extrabold text-[#111111] mt-0.5">
                  {calculatedTargets.fatGrams ?? "—"}g
                </div>
              </div>
            </div>

            {calculatedTargets.bmi && (
              <p className="text-xs text-[#4B5563] bg-[#FCFDFC] border border-[#E5E7E2] rounded-2xl px-4 py-2.5">
                Estimated BMI: <strong className="text-[#111111]">{calculatedTargets.bmi}</strong> (
                {calculatedTargets.bmiCategory}) • {calculatedTargets.estimationBasis}
              </p>
            )}

            {finalizeError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-800">
                {finalizeError}
              </div>
            )}
          </div>
        )}

        {/* COMPLETION READY */}
        {activeNode === "completion_ready" && (
          <div className="text-center space-y-4 py-4">
            <div className="w-14 h-14 rounded-2xl bg-[#EAF4E3] text-[#2F7D16] flex items-center justify-center mx-auto border border-[#2F7D16]/20">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-extrabold font-heading text-[#111111]">
                Your Personalized Plan is Ready!
              </h2>
              <p className="text-xs sm:text-sm text-[#4B5563] max-w-md mx-auto">
                Daily targets, food diary, and Personalized Fuel recommendations are now calibrated to your profile.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => onComplete?.()}
              className="px-7 py-3 bg-[#2F7D16] hover:bg-[#24630F] text-white font-extrabold text-sm rounded-full shadow-sm cursor-pointer"
            >
              Launch My Nutrition Tracker <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          </div>
        )}
      </div>

      {/* Footer Navigation */}
      {activeNode !== "completion_ready" && (
        <footer className="px-4 sm:px-6 py-3.5 border-t border-[#E5E7E2] bg-[#F3F7EE]/50 flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={safeIndex === 0 || completing}
            onClick={handleBack}
            className="rounded-full font-bold text-xs px-4 border-[#E5E7E2] text-[#111111] disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Back
          </Button>

          {activeNode === "summary_targets" ? (
            <Button
              type="button"
              disabled={completing}
              onClick={handleFinalize}
              className="rounded-full font-extrabold text-xs px-6 bg-[#2F7D16] hover:bg-[#24630F] text-white shadow-xs cursor-pointer"
            >
              {completing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  Saving Plan...
                </>
              ) : (
                <>
                  Save &amp; Launch Tracker
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!currentNodeValid}
              onClick={handleNext}
              className="rounded-full font-extrabold text-xs px-6 bg-[#2F7D16] hover:bg-[#24630F] text-white shadow-xs disabled:opacity-45 cursor-pointer"
            >
              <span>
                {safeIndex + 1 === questionCount ? "Review My Plan" : "Continue"}
              </span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
            </Button>
          )}
        </footer>
      )}
    </div>
  );
}
