"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Utensils, Flame } from "lucide-react";
import { cn } from "@/lib/utils";

interface CustomerModeSwitcherProps {
  className?: string;
  variant?: "header" | "drawer" | "floating";
}

export function CustomerModeSwitcher({
  className = "",
  variant = "header",
}: CustomerModeSwitcherProps) {
  const pathname = usePathname() || "";

  // Strict route-based active states:
  // /menu (or /menu/*) -> Order Food highlighted
  // /nutrition (or /nutrition/*) -> Track Nutrition highlighted
  // /home or other routes -> neither highlighted
  const isOrderActive = pathname === "/menu" || pathname.startsWith("/menu/");
  const isTrackActive = pathname === "/nutrition" || pathname.startsWith("/nutrition/");

  useEffect(() => {
    if (typeof window !== "undefined") {
      if (isTrackActive) {
        localStorage.setItem("nutriflexs_active_mode", "track");
      } else if (isOrderActive) {
        localStorage.setItem("nutriflexs_active_mode", "order");
      }
    }
  }, [isOrderActive, isTrackActive]);

  const recordMode = (targetMode: "order" | "track") => {
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("nutriflexs_active_mode", targetMode);
      } catch {
        // Ignore storage errors
      }
    }
  };

  return (
    <div
      role="group"
      aria-label="Customer Mode Selector"
      className={cn(
        "inline-flex items-center bg-nutri-bg border border-nutri-border rounded-full p-1 shadow-2xs select-none",
        variant === "drawer" && "w-full justify-between bg-nutri-bg/80 p-1.5",
        className
      )}
    >
      <Link
        href="/menu"
        onClick={(e) => {
          recordMode("order");
          if (isOrderActive) e.preventDefault();
        }}
        aria-current={isOrderActive ? "page" : undefined}
        className={cn(
          "flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer",
          isOrderActive
            ? "bg-nutri-green text-white shadow-xs"
            : "text-nutri-secondary hover:text-nutri-charcoal hover:bg-white/60",
          variant === "drawer" && "flex-1 py-2 text-xs"
        )}
      >
        <Utensils
          className={cn("w-3.5 h-3.5", isOrderActive ? "text-white" : "text-nutri-secondary")}
        />
        <span>Order Food</span>
      </Link>

      <Link
        href="/nutrition"
        onClick={(e) => {
          recordMode("track");
          if (isTrackActive) e.preventDefault();
        }}
        aria-current={isTrackActive ? "page" : undefined}
        className={cn(
          "flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer",
          isTrackActive
            ? "bg-nutri-green text-white shadow-xs"
            : "text-nutri-secondary hover:text-nutri-charcoal hover:bg-white/60",
          variant === "drawer" && "flex-1 py-2 text-xs"
        )}
      >
        <Flame
          className={cn("w-3.5 h-3.5", isTrackActive ? "text-white" : "text-nutri-secondary")}
        />
        <span>Track Nutrition</span>
      </Link>
    </div>
  );
}
