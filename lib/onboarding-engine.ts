export type QuestionId =
  | "gender"
  | "birth_date"
  | "height"
  | "current_weight"
  | "primary_goal"
  | "target_weight"
  | "maintain_focus"
  | "fitness_objective"
  | "weight_loss_pace"
  | "workout_frequency"
  | "activity_level"
  | "workout_type"
  | "diet_preference"
  | "protein_sources"
  | "has_allergies"
  | "allergy_details"
  | "dietitian_consultation"
  | "preferred_meal_times"
  | "summary_targets"
  | "completion_ready";

export const MAX_ONBOARDING_QUESTIONS = 15;

export interface QuestionDefinition {
  id: QuestionId;
  title: string;
  description?: string;
  inputType:
    | "single_cards"
    | "date"
    | "height_input"
    | "weight_input"
    | "multi_chips"
    | "yes_no_conditional"
    | "summary"
    | "completion";
  required: boolean;
}

export const QUESTION_DEFINITIONS: Record<QuestionId, QuestionDefinition> = {
  gender: {
    id: "gender",
    title: "What is your gender?",
    description: "Used to select the most accurate metabolic baseline formula.",
    inputType: "single_cards",
    required: true,
  },
  birth_date: {
    id: "birth_date",
    title: "When were you born?",
    description: "Age refines your daily energy expenditure. You may skip this if preferred.",
    inputType: "date",
    required: false,
  },
  height: {
    id: "height",
    title: "What is your height?",
    description: "Enter your height in centimetres or feet & inches.",
    inputType: "height_input",
    required: false,
  },
  current_weight: {
    id: "current_weight",
    title: "What is your current weight?",
    description: "Used to calculate your daily calorie and protein targets.",
    inputType: "weight_input",
    required: true,
  },
  primary_goal: {
    id: "primary_goal",
    title: "What is your primary fitness goal?",
    description: "Your calorie budget, macro split, and meal recommendations adapt to this.",
    inputType: "single_cards",
    required: true,
  },
  target_weight: {
    id: "target_weight",
    title: "What is your target weight?",
    description: "Helps calibrate a realistic weekly calorie target.",
    inputType: "weight_input",
    required: true,
  },
  maintain_focus: {
    id: "maintain_focus",
    title: "What is your maintenance focus?",
    description: "Choose how you want to optimize your daily nutrition.",
    inputType: "single_cards",
    required: true,
  },
  fitness_objective: {
    id: "fitness_objective",
    title: "What is your primary fitness objective?",
    description: "Tailors macro balance for performance, stamina, or body composition.",
    inputType: "single_cards",
    required: true,
  },
  weight_loss_pace: {
    id: "weight_loss_pace",
    title: "Choose your preferred pace",
    description: "Steady progress is easier to sustain and preserves lean muscle.",
    inputType: "single_cards",
    required: true,
  },
  workout_frequency: {
    id: "workout_frequency",
    title: "How often do you work out per week?",
    description: "Adjusts your activity multiplier and protein target.",
    inputType: "single_cards",
    required: true,
  },
  activity_level: {
    id: "activity_level",
    title: "How active is your daily routine?",
    description: "Helps estimate daily energy burn outside structured workouts.",
    inputType: "single_cards",
    required: true,
  },
  workout_type: {
    id: "workout_type",
    title: "What type of training do you mostly do?",
    description: "Helps match recovery nutrition to your training style.",
    inputType: "single_cards",
    required: true,
  },
  diet_preference: {
    id: "diet_preference",
    title: "What is your dietary preference?",
    description: "We strictly filter menu recommendations and food suggestions to match.",
    inputType: "single_cards",
    required: true,
  },
  protein_sources: {
    id: "protein_sources",
    title: "Which protein sources do you prefer?",
    description: "Select all that you enjoy so meal recommendations fit your taste.",
    inputType: "multi_chips",
    required: true,
  },
  has_allergies: {
    id: "has_allergies",
    title: "Do you have any food allergies or restrictions?",
    description: "We exclude restricted ingredients from personalized recommendations.",
    inputType: "single_cards",
    required: true,
  },
  allergy_details: {
    id: "allergy_details",
    title: "Select your food allergies or restrictions",
    description: "Choose all applicable allergens or add a custom note.",
    inputType: "multi_chips",
    required: true,
  },
  dietitian_consultation: {
    id: "dietitian_consultation",
    title: "Are you following a dietitian-approved plan?",
    description: "Lets us respect existing clinical guidance or offer NutriFlexs targets.",
    inputType: "single_cards",
    required: true,
  },
  preferred_meal_times: {
    id: "preferred_meal_times",
    title: "When do you usually eat or refuel?",
    description: "Select your regular meal periods for timely fuel recommendations.",
    inputType: "multi_chips",
    required: true,
  },
  summary_targets: {
    id: "summary_targets",
    title: "Your Personalized Nutrition Plan",
    description: "Review or fine-tune your calculated daily targets before launching.",
    inputType: "summary",
    required: false,
  },
  completion_ready: {
    id: "completion_ready",
    title: "You're All Set!",
    description: "Your food diary, macro targets, and Fuel recommendations are ready.",
    inputType: "completion",
    required: false,
  },
};

export interface OnboardingData {
  currentNodeId?: QuestionId | null;

  // Baseline demographics
  gender?: "male" | "female" | "prefer_not_to_say" | null;
  sex?: "male" | "female" | "prefer_not_to_say" | null;
  birthDate?: string | null;
  birthDateSkipped?: boolean;
  heightCm?: number | null;
  heightUnit?: "cm" | "ft";
  heightSkipped?: boolean;

  // Goal selection
  primaryGoal?:
    | "lose_weight"
    | "gain_weight_build_muscle"
    | "maintain"
    | "improve_fitness"
    | "build_muscle"
    | "healthier_habits"
    | null;

  // Weight & Target fields
  weightKg?: number | null;
  weightUnit?: "kg" | "lbs";
  desiredGoalTarget?: {
    targetWeightKg?: number | null;
    muscleTarget?: string | null;
    habitsTarget?: string | null;
    fitnessTarget?: string | null;
  } | null;
  preferredPace?: "slow" | "moderate" | "fast" | null;
  desiredTimelineWeeks?: number | null;

  // Goal-specific fields
  muscleFocus?: "muscle_building" | "overall_weight_gain" | "strength" | null;
  maintainFocus?: "maintain_weight" | "improve_body_composition" | null;
  fitnessObjective?:
    | "body_recomposition"
    | "endurance_stamina"
    | "athletic_performance"
    | "general_energy"
    | null;
  activityLevel?:
    | "sedentary"
    | "lightly_active"
    | "moderately_active"
    | "very_active"
    | null;

  // Workout fields
  workoutFrequency?:
    | "0_sessions"
    | "1_2_sessions"
    | "3_4_sessions"
    | "5_6_sessions"
    | "7_plus_sessions"
    | "0_4_days"
    | "4_6_days"
    | "7_plus_days"
    | "none"
    | null;
  workoutType?:
    | "gym"
    | "home_workout"
    | "sports"
    | "mixed"
    | "other"
    | "strength_training"
    | "cardio"
    | "combination"
    | null;

  // Dietary fields
  dietPreference?:
    | "vegetarian"
    | "vegan"
    | "eggetarian"
    | "non_vegetarian"
    | "no_specific"
    | "other"
    | null;
  proteinSources?: string[];
  hasAllergies?: "yes" | "no" | null;
  allergyDetails?: string[];
  allergyOtherText?: string | null;

  // Dietitian & Meal Timing
  dietitianConsultation?: "yes" | "no" | "currently" | "prefer_not_to_say" | null;
  followingDietPlan?: "yes" | "no" | null;
  shareExistingTargets?: "yes" | "no" | null;
  existingCalorieTarget?: number | null;
  existingProteinTarget?: number | null;
  preferredMealTimes?: string[];

  // Legacy optional workout fields (preserved for backwards-compatible calculation)
  workoutIntensity?: "moderate" | "high" | "very_high_athlete" | null;
  workoutDuration?: "under_30" | "30_45" | "45_60" | "60_plus" | null;

  // Editable custom overrides on Summary screen
  customCalorieTarget?: number | null;
  customProteinTarget?: number | null;
  customCarbsTarget?: number | null;
  customFatTarget?: number | null;

  // Preferences
  calorieRolloverEnabled?: boolean;
  notificationsEnabled?: boolean;
}

export function normalizeGoal(
  goal?: OnboardingData["primaryGoal"]
): "lose_weight" | "gain_weight_build_muscle" | "maintain" | "improve_fitness" | null {
  if (!goal) return null;
  if (goal === "build_muscle" || goal === "gain_weight_build_muscle") {
    return "gain_weight_build_muscle";
  }
  if (goal === "healthier_habits" || goal === "maintain") {
    return "maintain";
  }
  if (goal === "lose_weight") return "lose_weight";
  if (goal === "improve_fitness") return "improve_fitness";
  return null;
}

export function normalizeWorkoutFrequency(
  freq?: OnboardingData["workoutFrequency"]
): "0_sessions" | "1_2_sessions" | "3_4_sessions" | "5_6_sessions" | "7_plus_sessions" | null {
  if (!freq) return null;
  if (freq === "none" || freq === "0_sessions") return "0_sessions";
  if (freq === "1_2_sessions") return "1_2_sessions";
  if (freq === "3_4_sessions" || freq === "0_4_days") return "3_4_sessions";
  if (freq === "5_6_sessions" || freq === "4_6_days") return "5_6_sessions";
  if (freq === "7_plus_sessions" || freq === "7_plus_days") return "7_plus_sessions";
  return null;
}

/**
 * Pure deterministic adaptive engine: computes the active sequence of QuestionIds
 * capped strictly at MAX_ONBOARDING_QUESTIONS (15) questions before summary_targets.
 */
export function getActiveFlow(data: OnboardingData): QuestionId[] {
  const questions: QuestionId[] = [
    "gender",
    "birth_date",
    "height",
    "current_weight",
    "primary_goal",
  ];

  const goal = normalizeGoal(data.primaryGoal);

  // Goal-specific follow-up (max 1) + pace (only for weight loss / gain)
  if (goal === "lose_weight" || goal === "gain_weight_build_muscle") {
    questions.push("target_weight", "weight_loss_pace");
  } else if (goal === "maintain") {
    questions.push("maintain_focus");
  } else if (goal === "improve_fitness") {
    questions.push("fitness_objective");
  }

  // Workout frequency + 1 conditional follow-up
  questions.push("workout_frequency");
  const freq = normalizeWorkoutFrequency(data.workoutFrequency);
  if (freq === "0_sessions") {
    questions.push("activity_level");
  } else if (freq) {
    questions.push("workout_type");
  }

  // Dietary preference + protein sources
  questions.push("diet_preference");
  if (
    data.dietPreference === "vegetarian" ||
    data.dietPreference === "vegan" ||
    data.dietPreference === "eggetarian" ||
    data.dietPreference === "non_vegetarian"
  ) {
    questions.push("protein_sources");
  }

  // Allergies + conditional details
  questions.push("has_allergies");
  if (data.hasAllergies === "yes") {
    questions.push("allergy_details");
  }

  // Dietitian guidance + meal timing
  questions.push("dietitian_consultation", "preferred_meal_times");

  // Hard cap: never exceed 15 questions before summary_targets
  const cappedQuestions = questions.slice(0, MAX_ONBOARDING_QUESTIONS);
  return [...cappedQuestions, "summary_targets", "completion_ready"];
}

/**
 * Clears answers to questions that are no longer in the active flow,
 * while preserving all answers that remain relevant.
 */
export function pruneIrrelevantAnswers(
  data: OnboardingData,
  activeFlow: QuestionId[]
): OnboardingData {
  const activeSet = new Set<QuestionId>(activeFlow);
  const next: OnboardingData = { ...data };

  if (!activeSet.has("target_weight") && next.desiredGoalTarget) {
    next.desiredGoalTarget = { ...next.desiredGoalTarget, targetWeightKg: null };
  }
  if (!activeSet.has("weight_loss_pace")) {
    next.preferredPace = null;
  }
  if (!activeSet.has("maintain_focus")) {
    next.maintainFocus = null;
  }
  if (!activeSet.has("fitness_objective")) {
    next.fitnessObjective = null;
  }
  if (!activeSet.has("activity_level")) {
    next.activityLevel = null;
  }
  if (!activeSet.has("workout_type")) {
    next.workoutType = null;
  }
  if (!activeSet.has("protein_sources")) {
    next.proteinSources = [];
  }
  if (!activeSet.has("allergy_details")) {
    next.allergyDetails = [];
    next.allergyOtherText = null;
  }

  return next;
}

/**
 * Validates only the current active question node.
 * Returns null if valid, or a clear user-facing error message.
 */
export function validateQuestionNode(
  questionId: QuestionId,
  data: OnboardingData
): string | null {
  switch (questionId) {
    case "gender":
      if (!data.gender && !data.sex) {
        return "Please select an option or choose 'Prefer not to say'.";
      }
      return null;

    case "birth_date":
      if (data.birthDateSkipped) return null;
      if (!data.birthDate) {
        return "Please enter your birth date or choose 'Skip / Prefer not to say'.";
      }
      {
        const b = new Date(data.birthDate);
        if (isNaN(b.getTime())) {
          return "Please enter a valid date of birth.";
        }
        const now = new Date();
        const age = now.getFullYear() - b.getFullYear();
        if (age < 13 || age > 100) {
          return "Please enter a valid birth date (age 13–100).";
        }
      }
      return null;

    case "height":
      if (data.heightSkipped) return null;
      if (!data.heightCm || data.heightCm < 90 || data.heightCm > 250) {
        return "Please enter a valid height (90–250 cm) or choose 'Skip / Prefer not to say'.";
      }
      return null;

    case "current_weight":
      if (!data.weightKg || data.weightKg < 25 || data.weightKg > 350) {
        return "Please enter your current weight between 25 kg and 350 kg.";
      }
      return null;

    case "primary_goal":
      if (!data.primaryGoal) {
        return "Please select your primary goal to personalize your plan.";
      }
      return null;

    case "target_weight": {
      const targetW = data.desiredGoalTarget?.targetWeightKg;
      if (!targetW || targetW < 25 || targetW > 350) {
        return "Please enter a valid target weight between 25 kg and 350 kg.";
      }
      const goal = normalizeGoal(data.primaryGoal);
      if (goal === "lose_weight" && data.weightKg && targetW >= data.weightKg) {
        return "For weight loss, target weight should be lower than your current weight.";
      }
      if (
        goal === "gain_weight_build_muscle" &&
        data.weightKg &&
        targetW < data.weightKg
      ) {
        return "For weight gain, target weight should be equal to or higher than your current weight.";
      }
      return null;
    }

    case "maintain_focus":
      if (!data.maintainFocus) {
        return "Please choose your maintenance focus.";
      }
      return null;

    case "fitness_objective":
      if (!data.fitnessObjective) {
        return "Please select your primary fitness objective.";
      }
      return null;

    case "weight_loss_pace":
      if (!data.preferredPace) {
        return "Please select your preferred pace.";
      }
      return null;

    case "workout_frequency":
      if (!data.workoutFrequency) {
        return "Please select how many workout sessions you complete per week.";
      }
      return null;

    case "activity_level":
      if (!data.activityLevel) {
        return "Please select your daily activity level.";
      }
      return null;

    case "workout_type":
      if (!data.workoutType) {
        return "Please select the type of workouts you usually perform.";
      }
      return null;

    case "diet_preference":
      if (!data.dietPreference) {
        return "Please select your dietary preference.";
      }
      return null;

    case "protein_sources":
      if (!data.proteinSources || data.proteinSources.length === 0) {
        return "Please select at least one preferred protein source.";
      }
      return null;

    case "has_allergies":
      if (!data.hasAllergies) {
        return "Please indicate whether you have any food allergies or restrictions.";
      }
      return null;

    case "allergy_details":
      if (
        (!data.allergyDetails || data.allergyDetails.length === 0) &&
        !data.allergyOtherText?.trim()
      ) {
        return "Please select or describe your food allergies or restrictions.";
      }
      return null;

    case "dietitian_consultation":
      if (!data.dietitianConsultation) {
        return "Please select an option or choose 'Prefer not to say'.";
      }
      return null;

    case "preferred_meal_times":
      if (!data.preferredMealTimes || data.preferredMealTimes.length === 0) {
        return "Please select at least one preferred meal period.";
      }
      return null;

    default:
      return null;
  }
}

export function getQuestionCountBeforeSummary(activeFlow: QuestionId[]): number {
  const summaryIdx = activeFlow.indexOf("summary_targets");
  return summaryIdx > 0 ? summaryIdx : activeFlow.length;
}
