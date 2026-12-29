"use client";

import { useState } from "react";
import { SHOP_CONFIG } from "@/lib/config";

interface BrandLogoProps {
  compact?: boolean;
  hasLogo?: boolean;
  variant?: "light" | "dark";
}

export function BrandLogo({
  compact = false,
  hasLogo = false,
  variant = "light",
}: BrandLogoProps) {
  const [imageFailed, setImageFailed] = useState(false);

  if (hasLogo && !imageFailed) {
    return (
      <div className={`relative flex items-center justify-center ${compact ? "h-10" : "h-14 sm:h-24"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={SHOP_CONFIG.logoPath}
          alt={SHOP_CONFIG.brandName}
          className={`${compact ? "h-9" : "h-12 sm:h-22"} w-auto object-contain ${
            variant === "dark" ? "invert" : "logo-adaptive"
          }`}
          onError={() => setImageFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`inline-flex select-none items-baseline justify-center ${
        compact ? "gap-1.5" : "flex-col items-center leading-none"
      }`}
      aria-label={SHOP_CONFIG.brandName}
    >
      <span
        className={`font-bold uppercase tracking-[0.22em] ${
          variant === "dark" ? "text-[var(--ticket-ink)]" : "text-[var(--text-primary)]"
        } ${compact ? "text-base" : "text-3xl sm:text-4xl"}`}
      >
        BMT
      </span>
      <span
        className={`font-normal tracking-wide ${
          variant === "dark" ? "text-[var(--ticket-ink)]" : "text-[var(--accent-primary)]"
        } ${compact ? "text-xl leading-none" : "-mt-2 text-3xl sm:-mt-3 sm:text-4xl"}`}
        style={{ fontFamily: "var(--font-great-vibes), cursive" }}
      >
        Lifeprint
      </span>
    </div>
  );
}
