"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { Zap } from "lucide-react";
import { cn } from "@/lib/utils";

interface FuelPointsPillProps {
  variant?: "header" | "mobile";
  onNavigate?: () => void;
}

const FP_CACHE_PREFIX = "nutriflexs_fp_balance_v2:";
const FP_CACHE_TTL_MS = 60 * 1000;

function clearAllFuelPointsCache() {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem("nutriflexs_fp_balance_v1");
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(FP_CACHE_PREFIX)) {
        sessionStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function FuelPointsPill({ variant = "header", onNavigate }: FuelPointsPillProps) {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const userId = (session?.user as { id?: string } | undefined)?.id || null;
  const prevUserIdRef = useRef<string | null>(null);

  const [balance, setBalance] = useState<number | null>(null);

  const fetchBalance = useCallback(
    async (force = false) => {
      if (!userId) return;
      const cacheKey = `${FP_CACHE_PREFIX}${userId}`;

      if (!force && typeof window !== "undefined") {
        try {
          const raw = sessionStorage.getItem(cacheKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.expiresAt > Date.now() && typeof parsed.balance === "number") {
              setBalance(parsed.balance);
              return;
            }
          }
        } catch {
          // Ignore storage errors
        }
      }

      try {
        const res = await fetch("/api/rewards?summary=balance", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json();
        if (json.success && typeof json.data?.account?.availableBalance === "number") {
          const nextBalance = json.data.account.availableBalance;
          setBalance(nextBalance);
          if (typeof window !== "undefined") {
            try {
              sessionStorage.setItem(
                cacheKey,
                JSON.stringify({ balance: nextBalance, expiresAt: Date.now() + FP_CACHE_TTL_MS })
              );
            } catch {
              // Ignore storage quota errors
            }
          }
        }
      } catch {
        // Non-blocking navbar indicator
      }
    },
    [userId]
  );

  useEffect(() => {
    if (status === "loading") return;

    if (!userId) {
      clearAllFuelPointsCache();
      setBalance(null);
      prevUserIdRef.current = null;
      return;
    }

    if (prevUserIdRef.current && prevUserIdRef.current !== userId) {
      clearAllFuelPointsCache();
      setBalance(null);
    }
    prevUserIdRef.current = userId;

    fetchBalance(false);

    const handleRefresh = () => {
      fetchBalance(true);
    };

    window.addEventListener("nutriflexs:rewards-updated", handleRefresh);
    return () => {
      window.removeEventListener("nutriflexs:rewards-updated", handleRefresh);
    };
  }, [status, userId, fetchBalance]);

  const isActive = pathname === "/rewards" || pathname.startsWith("/rewards/");
  const displayValue = balance === null ? "..." : `${balance.toLocaleString("en-IN")} FP`;

  if (variant === "mobile") {
    return (
      <Link
        href="/rewards"
        onClick={onNavigate}
        className={cn(
          "flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-colors",
          isActive
            ? "bg-[#2F7D16] text-white border-[#2F7D16]"
            : "bg-[#EAF4E3] text-[#24630F] border-[#CFE5C3] hover:bg-[#DFF0D4]"
        )}
      >
        <span className="flex items-center gap-2">
          <Zap className="w-4 h-4 fill-current" />
          FuelPoints Rewards
        </span>
        <span className="tabular-nums font-extrabold">{displayValue}</span>
      </Link>
    );
  }

  return (
    <Link
      href="/rewards"
      title="FuelPoints Balance & Rewards"
      className={cn(
        "inline-flex items-center gap-1.5 h-[38px] px-3 rounded-full border text-xs font-bold transition-all duration-200 whitespace-nowrap shrink-0",
        isActive
          ? "bg-[#2F7D16] text-white border-[#2F7D16] shadow-xs"
          : "bg-[#EAF4E3] text-[#24630F] border-[#CFE5C3] hover:bg-[#DFF0D4] hover:border-[#2F7D16]/40"
      )}
    >
      <Zap className="w-3.5 h-3.5 fill-current shrink-0" />
      <span className="tabular-nums">{displayValue}</span>
    </Link>
  );
}
