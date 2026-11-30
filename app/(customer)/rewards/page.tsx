import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getCustomerRewardsDashboard } from "@/services/rewards.service";
import { RewardsDashboard } from "@/components/rewards/rewards-dashboard";
import { RewardsShellSkeleton } from "@/components/rewards/rewards-shell-skeleton";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "FuelPoints Rewards | NutriFlexs",
  description: "Earn FuelPoints through daily habits and meal orders, and redeem for instant discounts.",
};

async function RewardsStream({ userId }: { userId: string }) {
  let initialData = null;
  try {
    initialData = await getCustomerRewardsDashboard(userId);
  } catch (err) {
    console.error("[RewardsPage SSR] Unable to preload rewards dashboard:", err);
  }

  return <RewardsDashboard initialData={initialData as any} />;
}

export default async function RewardsPage() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as { id?: string; role?: string } | undefined;
  if (!sessionUser?.id) {
    redirect("/login?callbackUrl=/rewards");
  }

  const role = (sessionUser.role || "CUSTOMER").toUpperCase();
  if (role === "TRAINER") {
    redirect("/trainer");
  }
  if (role !== "CUSTOMER") {
    redirect("/home");
  }

  return (
    <Suspense fallback={<RewardsShellSkeleton />}>
      <RewardsStream userId={sessionUser.id} />
    </Suspense>
  );
}
