import React from "react";
import { getSubscriptionPlans, FormattedSubscriptionPlan } from "@/services/subscription.service";
import { PassClient } from "@/components/customer/pass-client";

export const dynamic = "force-dynamic";

export default async function NutriFlexsPassPage() {
  let initialPlans: FormattedSubscriptionPlan[] = [];

  try {
    initialPlans = await getSubscriptionPlans();
  } catch (err) {
    console.error("[PassPage SSR] Failed to preload subscription plans:", err);
  }

  return <PassClient initialPlans={initialPlans} />;
}
