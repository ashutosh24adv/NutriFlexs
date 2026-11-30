import React from "react";
import type { Metadata } from "next";
import { getVerifiedDietitians } from "@/services/dietitian.service";
import { DietitiansClient } from "@/components/customer/dietitians-client";

export const metadata: Metadata = {
  title: "Human Coaches & Dietitians | NutriFlexs",
  description:
    "Connect with certified fitness mentors and sports nutritionists for 1-on-1 coaching, personalized meal plans, and accountability.",
};

export const dynamic = "force-dynamic";

export default async function HealthCoachesPage() {
  let initialDietitians: any[] = [];
  try {
    initialDietitians = await getVerifiedDietitians();
  } catch (err) {
    console.error("[DietitiansPage SSR] Failed to preload verified coaches:", err);
  }

  return <DietitiansClient initialDietitians={initialDietitians} />;
}
