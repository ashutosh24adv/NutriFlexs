import React from "react";
import { Calendar, Flame } from "lucide-react";

/**
 * Compact, structure-matching shell rendered immediately during /nutrition
 * navigation or Suspense streaming — avoids giant blank skeleton boxes.
 */
export function NutritionShellSkeleton() {
  return (
    <div className="space-y-6 pb-16">
      {/* Header & Date Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-nutri-border rounded-3xl p-4 sm:p-5 shadow-2xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-nutri-green-light text-nutri-green flex items-center justify-center">
              <Flame className="w-4 h-4" />
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold font-heading text-nutri-charcoal tracking-tight">
              Daily Nutrition Tracker
            </h1>
          </div>
          <p className="text-xs text-nutri-secondary">
            Loading today&apos;s calories, macros, water, and sugar summary...
          </p>
        </div>

        <div className="inline-flex items-center gap-2 bg-[#F3F7EE] border border-[#E5E7E2] rounded-full px-4 py-2 text-xs font-bold text-nutri-charcoal">
          <Calendar className="w-3.5 h-3.5 text-nutri-green" />
          <span>Today</span>
        </div>
      </div>

      {/* Compact 4-Card Macro Containers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {["Calories", "Protein", "Carbs", "Fat"].map((label) => (
          <div
            key={label}
            className="bg-white border border-nutri-border rounded-2xl p-4 space-y-2 shadow-2xs"
          >
            <span className="text-xs font-bold text-nutri-secondary">{label}</span>
            <div className="h-6 w-20 rounded-lg bg-[#F3F7EE] animate-pulse" />
            <div className="h-2 w-full rounded-full bg-[#F3F7EE] animate-pulse" />
          </div>
        ))}
      </div>

      {/* Compact Water & Sugar Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-nutri-border rounded-2xl p-4 space-y-2 shadow-2xs">
          <span className="text-xs font-bold text-nutri-secondary">Water Intake</span>
          <div className="h-5 w-28 rounded-lg bg-[#F3F7EE] animate-pulse" />
        </div>
        <div className="bg-white border border-nutri-border rounded-2xl p-4 space-y-2 shadow-2xs">
          <span className="text-xs font-bold text-nutri-secondary">Sugar Tracker</span>
          <div className="h-5 w-28 rounded-lg bg-[#F3F7EE] animate-pulse" />
        </div>
      </div>
    </div>
  );
}
