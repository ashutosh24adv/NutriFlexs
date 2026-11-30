import React from "react";

/**
 * Compact structure-matching shell rendered immediately during /home
 * navigation or Suspense streaming.
 */
export function HomeShellSkeleton({ initialName }: { initialName?: string | null }) {
  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-10">
      {/* Greeting Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold font-heading text-nutri-charcoal tracking-tight">
            {initialName ? `Good morning, ${initialName}! 👋` : "Good morning! 👋"}
          </h1>
          <p className="text-xs sm:text-sm font-medium text-nutri-secondary mt-0.5">
            Fuel your body. Hit your goals.
          </p>
        </div>
        <div className="h-11 w-20 rounded-2xl bg-[#EAF4E3] animate-pulse" />
      </div>

      {/* Three Compact Dashboard Card Containers */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          "Today's Nutrition Goal",
          "Daily Nutrition Tracker",
          "NutriFlexs Pass",
        ].map((title) => (
          <div
            key={title}
            className="bg-nutri-green-deep/90 text-white rounded-3xl px-4 py-3.5 sm:px-5 sm:py-4 shadow-md border border-nutri-green-dark flex flex-col justify-between min-h-[185px]"
          >
            <div className="space-y-2">
              <div className="w-8 h-8 rounded-full bg-white/20 animate-pulse" />
              <h3 className="text-base font-extrabold font-heading text-white">{title}</h3>
              <div className="h-3 w-2/3 rounded bg-white/20 animate-pulse" />
            </div>
            <div className="h-8 w-full rounded-full bg-white/25 animate-pulse mt-3" />
          </div>
        ))}
      </div>

      {/* Recommended Fuel Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        <div className="lg:col-span-8 bg-white rounded-3xl p-6 border border-[#E5E7E2] shadow-sm min-h-[210px] flex items-center">
          <div className="space-y-3 w-full max-w-sm">
            <div className="h-5 w-36 rounded-full bg-[#EAF4E3] animate-pulse" />
            <div className="h-7 w-3/4 rounded bg-[#F3F7EE] animate-pulse" />
            <div className="h-4 w-full rounded bg-[#F3F7EE] animate-pulse" />
          </div>
        </div>
        <div className="lg:col-span-4 bg-white rounded-3xl p-6 border border-[#E5E7E2] shadow-sm min-h-[210px] space-y-3">
          <div className="h-5 w-40 rounded bg-[#F3F7EE] animate-pulse" />
          <div className="h-3 w-full rounded bg-[#F3F7EE] animate-pulse" />
          <div className="h-3 w-4/5 rounded bg-[#F3F7EE] animate-pulse" />
        </div>
      </div>
    </div>
  );
}
