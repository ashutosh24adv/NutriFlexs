import React, { Suspense } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getCategories } from "@/services/product.service";
import { getCustomerHomeStats } from "@/services/home.service";
import { getPersonalizedFuelRecommendations } from "@/services/personalized-fuel.service";
import { HomeClient } from "@/components/customer/home-client";
import { HomeShellSkeleton } from "@/components/customer/home-shell-skeleton";

export const dynamic = "force-dynamic";

async function HomeStream({
  sessionUser,
}: {
  sessionUser?: { id?: string; name?: string | null; email?: string | null; role?: string };
}) {
  const isAuthenticated = Boolean(sessionUser?.id || sessionUser?.email);

  const [catsResult, statsResult, recResult] = await Promise.allSettled([
    getCategories(),
    isAuthenticated
      ? getCustomerHomeStats({
          userId: sessionUser?.id,
          email: sessionUser?.email,
          timeZone: "Asia/Kolkata",
        })
      : Promise.resolve(null),
    getPersonalizedFuelRecommendations({
      userId: sessionUser?.id ?? null,
      timeZone: "Asia/Kolkata",
      limit: 1,
    }),
  ]);

  const initialCategories =
    catsResult.status === "fulfilled" && Array.isArray(catsResult.value)
      ? catsResult.value
      : [];

  const homeStatsPayload =
    statsResult.status === "fulfilled" ? statsResult.value : null;

  const initialRecommendation =
    recResult.status === "fulfilled" ? recResult.value : null;

  const initialRecommendedProduct =
    initialRecommendation?.topRecommendation?.product ?? null;

  return (
    <HomeClient
      initialUser={
        isAuthenticated
          ? {
              id: sessionUser?.id,
              name: sessionUser?.name ?? null,
              email: sessionUser?.email ?? null,
              role: sessionUser?.role,
            }
          : null
      }
      initialStats={homeStatsPayload?.user ?? null}
      initialDiarySummary={homeStatsPayload?.diarySummary ?? null}
      initialCategories={initialCategories}
      initialRecommendedProduct={initialRecommendedProduct}
      initialRecommendation={initialRecommendation}
    />
  );
}

export default async function CustomerHomePage() {
  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as
    | { id?: string; name?: string | null; email?: string | null; role?: string }
    | undefined;

  return (
    <Suspense fallback={<HomeShellSkeleton initialName={sessionUser?.name} />}>
      <HomeStream sessionUser={sessionUser} />
    </Suspense>
  );
}
