"use client";

import React from "react";
import Link from "next/link";

interface LogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  showIcon?: boolean;
  variant?: "default" | "white";
  className?: string;
  href?: string;
}

export function NutriBoothLogo({
  size = "md",
  showTagline = false,
  variant,
  className = "",
  href,
}: LogoProps) {
  const targetHref = href ?? "/";
  const isWhite = variant === "white" || className.includes("text-white");

  const imgHeightClasses = {
    sm: "h-7 sm:h-8 w-auto",
    md: "h-8 sm:h-9 lg:h-10 w-auto",
    lg: "h-11 sm:h-12 lg:h-14 w-auto",
  }[size];

  const taglineClasses = {
    sm: "text-[9px] mt-0.5",
    md: "text-[10px] sm:text-[10.5px] mt-1",
    lg: "text-xs mt-1.5",
  }[size];

  return (
    <Link
      href={targetHref}
      aria-label="NutriBooth - Real Food. Real Fuel."
      className={`inline-flex flex-col items-start justify-center group cursor-pointer select-none shrink-0 transition-opacity duration-200 hover:opacity-90 active:scale-[0.98] ${className}`}
    >
      <img
        src="/images/nutribooth-logo-transparent.png"
        alt="NutriBooth"
        className={`${imgHeightClasses} object-contain block ${isWhite ? "brightness-0 invert" : ""}`}
      />
      {showTagline && (
        <span
          className={`font-medium tracking-wide ${isWhite ? "text-white/90" : "text-[#4B5563]"} ${taglineClasses} leading-tight whitespace-nowrap`}
        >
          Real Food. Real Fuel.
        </span>
      )}
    </Link>
  );
}

// Backward-compatible export alias so existing imports continue working seamlessly
export const NutriFlexsLogo = NutriBoothLogo;
