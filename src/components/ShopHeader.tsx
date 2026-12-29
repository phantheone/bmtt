"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Clock, MapPin, Moon, ShieldCheck, Sun } from "lucide-react";
import { SHOP_CONFIG } from "@/lib/config";
import { isShopOpenNow } from "@/lib/time";
import { BrandLogo } from "./BrandLogo";
import { InstagramIcon } from "./InstagramIcon";

type ThemeKey = "dark" | "light";

const THEME_OPTIONS: { id: ThemeKey; label: string; icon: typeof Sun }[] = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
];

const themeListeners = new Set<() => void>();

function subscribeTheme(callback: () => void) {
  themeListeners.add(callback);
  return () => {
    themeListeners.delete(callback);
  };
}

function getThemeSnapshot(): ThemeKey {
  if (typeof document === "undefined") return "dark";
  const current = document.documentElement.getAttribute("data-theme");
  return THEME_OPTIONS.some((t) => t.id === current) ? (current as ThemeKey) : "dark";
}

function getServerThemeSnapshot(): ThemeKey {
  return "dark";
}

function notifyThemeChange() {
  themeListeners.forEach((listener) => listener());
}

export function ShopHeader({ hasLogo = false }: { hasLogo?: boolean }) {
  const [status, setStatus] = useState<{ isOpen: boolean; statusText: string }>({
    isOpen: true,
    statusText: SHOP_CONFIG.hoursLabel,
  });
  const theme = useSyncExternalStore(subscribeTheme, getThemeSnapshot, getServerThemeSnapshot);

  useEffect(() => {
    if (!document.documentElement.getAttribute("data-theme")) {
      let initial: ThemeKey = "dark";
      try {
        const saved = window.localStorage.getItem("bmt_theme");
        initial = saved === "light" || saved === "daylight" ? "light" : "dark";
      } catch {
        // Ignore storage restrictions (private mode)
      }
      document.documentElement.setAttribute("data-theme", initial);
      notifyThemeChange();
    }

    const update = () => setStatus(isShopOpenNow());
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, []);

  function applyTheme(next: ThemeKey) {
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("bmt_theme", next);
    } catch {
      // Ignore storage restrictions (private mode)
    }
    notifyThemeChange();
  }

  const currentTheme = THEME_OPTIONS.find((t) => t.id === theme) ?? THEME_OPTIONS[0];

  return (
    <header className="no-print relative overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 backdrop-blur-sm">
      {/* Ambient theme glows */}
      <div
        className="pointer-events-none absolute inset-x-0 -top-28 h-64 opacity-40 blur-3xl"
        style={{
          background:
            "radial-gradient(ellipse 45% 70% at 30% 30%, var(--accent-primary), transparent 72%), radial-gradient(ellipse 40% 65% at 72% 25%, var(--accent-secondary), transparent 74%)",
        }}
      />

      <div className="relative mx-auto max-w-6xl px-3 py-3 sm:px-6 sm:py-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] sm:mb-5 sm:gap-3 sm:text-sm">
            <div className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 sm:gap-1.5 sm:px-3.5">
              <MapPin className="h-3.5 w-3.5 text-[var(--accent-primary)] sm:h-4 sm:w-4" />
            <span>{SHOP_CONFIG.location}</span>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
            <div
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1 pl-2 pr-1.5 sm:gap-1.5 sm:py-1.5 sm:pl-2.5 sm:pr-2"
              role="group"
              aria-label="Color theme"
            >
              {currentTheme.id === "dark" ? (
                <Moon className="h-3.5 w-3.5 text-[var(--accent-primary)] sm:h-4 sm:w-4" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-[var(--accent-primary)] sm:h-4 sm:w-4" />
              )}
              <span className="mr-1 hidden text-sm font-medium text-[var(--text-primary)] lg:inline">
                {currentTheme.label}
              </span>
              {THEME_OPTIONS.map((option) => {
                const active = option.id === theme;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => applyTheme(option.id)}
                    title={`${option.label} theme`}
                    aria-label={`Use ${option.label} theme`}
                    aria-pressed={active}
                    className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all ${
                      active
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] scale-105"
                        : "border-transparent hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <span className="flex h-4 w-4 items-center justify-center text-[var(--text-primary)]">
                      <option.icon className="h-3.5 w-3.5" />
                    </span>
                  </button>
                );
              })}
            </div>

            <a
              href={SHOP_CONFIG.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
            >
              <InstagramIcon className="h-4 w-4 text-[var(--accent-primary)]" />
              <span className="hidden sm:inline">{SHOP_CONFIG.instagramHandle}</span>
              <span className="sm:hidden">IG</span>
            </a>

            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-sm text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              title="Barber Admin"
            >
              <ShieldCheck className="h-4 w-4" />
              <span className="hidden sm:inline">Barber</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-col items-center text-center">
          <BrandLogo hasLogo={hasLogo} />
          <p className="mt-1.5 max-w-lg text-sm text-[var(--text-muted)] sm:mt-3 sm:text-lg">
            {SHOP_CONFIG.tagline}
          </p>

          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 text-xs sm:mt-4 sm:gap-2.5 sm:text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 font-medium text-[var(--text-primary)] sm:gap-2 sm:px-4">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  backgroundColor: status.isOpen ? "var(--status-open)" : "var(--accent-primary)",
                }}
              />
              {status.statusText}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[var(--text-muted)] sm:gap-1.5 sm:px-4">
              <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)] sm:h-4 sm:w-4" />
              {SHOP_CONFIG.hoursLabel}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
