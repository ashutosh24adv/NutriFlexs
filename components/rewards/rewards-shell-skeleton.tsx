import React from "react";
import { Zap } from "lucide-react";

/**
 * Compact, structure-matching shell rendered immediately during /rewards
 * navigation or Suspense streaming.
 */
export function RewardsShellSkeleton() {
  return (
    <div className="min-h-screen bg-[#FCFDFC] pb-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 space-y-6">
        <div className="bg-white border border-[#E5E7E2] rounded-3xl p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[#2F7D16] text-xs font-extrabold uppercase tracking-wider">
              <Zap className="w-4 h-4 fill-current" />
              <span>FuelPoints Rewards</span>
            </div>
            <h1 className="text-2xl font-extrabold font-heading text-[#111111]">
              Available FuelPoints
            </h1>
            <div className="h-7 w-28 rounded-lg bg-[#F3F7EE] animate-pulse" />
          </div>
          <div className="h-10 w-36 rounded-full bg-[#EAF4E3] animate-pulse" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-[#E5E7E2] rounded-2xl p-5 space-y-2.5">
            <span className="text-xs font-bold text-[#6B7280]">Daily Check-In</span>
            <div className="h-5 w-40 rounded bg-[#F3F7EE] animate-pulse" />
          </div>
          <div className="bg-white border border-[#E5E7E2] rounded-2xl p-5 space-y-2.5">
            <span className="text-xs font-bold text-[#6B7280]">Redeem Rewards</span>
            <div className="h-5 w-40 rounded bg-[#F3F7EE] animate-pulse" />
          </div>
        </div>
      </div>
    </div>
  );
}
