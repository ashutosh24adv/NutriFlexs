"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { NutritionOnboarding } from "@/components/nutrition/nutrition-onboarding";
import { OnboardingData } from "@/lib/onboarding-engine";

interface NutritionOnboardingClientProps {
  initialStep: number;
  initialData: OnboardingData | null;
  isRetake?: boolean;
}

export function NutritionOnboardingClient({
  initialStep,
  initialData,
}: NutritionOnboardingClientProps) {
  const router = useRouter();

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-3 sm:p-6 bg-[#FCFDFC]">
      <div className="w-full max-w-2xl">
        <NutritionOnboarding
          initialStep={initialStep}
          initialData={initialData}
          onComplete={() => {
            router.refresh();
            router.replace("/nutrition");
          }}
          onExit={() => {
            router.push("/home");
          }}
        />
      </div>
    </div>
  );
}
