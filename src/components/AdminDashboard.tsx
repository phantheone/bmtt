"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  CalendarCheck,
  CalendarOff,
  Clock,
  Home,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  RefreshCw,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { BASE_SLOTS } from "@/lib/config";
import {
  formatINR,
  formatReadableDate,
  formatSlotEndLabel,
  formatSlotLabel,
  getISTNow,
  parseSlotToMinutes,
} from "@/lib/time";
import type { BlockedSlotRecord, BookingRecord } from "@/lib/types";
import { BrandLogo } from "./BrandLogo";

export function AdminDashboard({ hasLogo = false }: { hasLogo?: boolean }) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<"today" | "upcoming" | "blocks">("today");
  const [mode, setMode] = useState<"demo" | "live">("demo");
  const [integrations, setIntegrations] = useState<{
    database: "supabase" | "local";
    razorpay: "live" | "test" | "demo";
  }>({ database: "local", razorpay: "demo" });
  const [todayIST, setTodayIST] = useState("");
  const [snapshotMs, setSnapshotMs] = useState(0);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlotRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [blockDate, setBlockDate] = useState("");
  const [blockSlotTime, setBlockSlotTime] = useState<string>("FULL_DAY");
  const [blockReason, setBlockReason] = useState("");
  const [blockSubmitting, setBlockSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [quickMsg, setQuickMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/bookings", { cache: "no-store" });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setMode(data.mode ?? "demo");
      if (data.integrations) setIntegrations(data.integrations);
      setTodayIST(data.todayIST ?? "");
      setSnapshotMs(Date.now());
      setBlockDate((prev) => prev || data.todayIST || "");
      setBookings(data.bookings ?? []);
      setBlockedSlots(data.blockedSlots ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/login", { cache: "no-store" });
        const data = await res.json();
        setAuthenticated(Boolean(data.authenticated));
        if (data.authenticated) {
          await loadData();
        }
      } finally {
        setCheckingAuth(false);
      }
    })();
  }, [loadData]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data.error ?? "Invalid PIN");
      return;
    }
    setPin("");
    setAuthenticated(true);
    await loadData();
  }

  async function handleLogout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    setAuthenticated(false);
    setBookings([]);
    setBlockedSlots([]);
  }

  async function handleAddBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!blockDate) return;
    setBlockSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockDate,
          slotTime: blockSlotTime === "FULL_DAY" ? null : blockSlotTime,
          reason: blockReason.trim() || "Blocked by barber",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error ?? "Failed to block slot.");
        return;
      }
      setBlockReason("");
      setFeedback("Block saved — booking slots updated immediately.");
      await loadData();
    } finally {
      setBlockSubmitting(false);
    }
  }

  async function handleRemoveBlock(id: string) {
    await fetch(`/api/admin/blocks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadData();
  }

  /** 1-tap walk-in blocker: blocks the next free slot today as "Walk-in customer". */
  async function handleWalkInNow(slot: string) {
    if (!todayIST || !slot) {
      setQuickMsg("No open slots left to block today.");
      return;
    }
    setQuickBusy("walkin");
    setQuickMsg(null);
    try {
      const res = await fetch("/api/admin/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blockDate: todayIST,
          slotTime: slot,
          reason: "Walk-in customer",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuickMsg(data.error ?? "Could not block the walk-in slot.");
        return;
      }
      setQuickMsg(`Walk-in blocked at ${formatSlotLabel(slot)} — booking page updated.`);
      await loadData();
    } finally {
      setQuickBusy(null);
    }
  }

  /** One tap on a slot chip: open -> block as walk-in, blocked -> reopen. */
  async function handleQuickSlot(slot: string, existingBlock: BlockedSlotRecord | null) {
    if (!todayIST) return;
    setQuickBusy(`slot:${slot}`);
    setQuickMsg(null);
    try {
      const res = existingBlock
        ? await fetch(`/api/admin/blocks?id=${encodeURIComponent(existingBlock.id)}`, {
            method: "DELETE",
          })
        : await fetch("/api/admin/blocks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              blockDate: todayIST,
              slotTime: slot,
              reason: "Walk-in customer",
            }),
          });
      const data = await res.json();
      if (!res.ok) {
        setQuickMsg(data.error ?? "Could not update that slot.");
        return;
      }
      setQuickMsg(
        existingBlock
          ? `${formatSlotLabel(slot)} reopened for bookings.`
          : `${formatSlotLabel(slot)} blocked for a walk-in.`
      );
      await loadData();
    } finally {
      setQuickBusy(null);
    }
  }

  /** Emergency control: one tap closes today for all bookings, one tap reopens it. */
  async function handleEmergencyToggle(fullDayBlock: BlockedSlotRecord | null) {
    if (!todayIST) return;
    setQuickBusy("emergency");
    setQuickMsg(null);
    try {
      const res = fullDayBlock
        ? await fetch(`/api/admin/blocks?id=${encodeURIComponent(fullDayBlock.id)}`, {
            method: "DELETE",
          })
        : await fetch("/api/admin/blocks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              blockDate: todayIST,
              slotTime: null,
              reason: "Emergency closure",
            }),
          });
      const data = await res.json();
      if (!res.ok) {
        setQuickMsg(data.error ?? "Could not update today's closure.");
        return;
      }
      setQuickMsg(
        fullDayBlock
          ? "Today reopened — customers can book again."
          : "Today closed for bookings (emergency). No new slots can be held today."
      );
      await loadData();
    } finally {
      setQuickBusy(null);
    }
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-muted)]">
        Checking barber session...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xl sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            <BrandLogo compact hasLogo={hasLogo} />
            <div className="mt-4 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--accent-primary)]">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="mt-3 text-xl font-semibold text-[var(--text-primary)]">
              Barber Dashboard
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              Enter your admin PIN to view bookings and manage blocked slots.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <input
                type="password"
                inputMode="numeric"
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Enter ADMIN_PIN"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-4 py-3.5 text-center font-mono text-xl tracking-[0.3em] text-[var(--text-primary)] placeholder:text-sm placeholder:tracking-normal placeholder:text-[var(--text-faint)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              {authError && (
                <p className="mt-2 text-center text-sm text-[var(--danger)]">{authError}</p>
              )}
            </div>

            <button
              type="submit"
              className="w-full rounded-full bg-[var(--accent-primary)] py-3.5 text-base font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              Unlock Dashboard
            </button>
          </form>

          <p className="mt-4 text-center font-mono text-xs text-[var(--text-faint)]">
            Demo default PIN: <code className="text-[var(--text-primary)]">2026</code> (override via{" "}
            <code className="text-[var(--text-primary)]">ADMIN_PIN</code>)
          </p>

          <Link
            href="/"
            className="mt-5 flex items-center justify-center gap-1.5 text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to booking page
          </Link>
        </div>
      </div>
    );
  }

  const confirmedBookings = bookings.filter((b) => b.status === "confirmed");
  const activeHolds = bookings.filter(
    (b) => b.status === "pending" && new Date(b.expiresAt).getTime() > snapshotMs
  );
  const todayBookings = confirmedBookings.filter((b) => b.bookingDate === todayIST);
  const upcomingBookings = confirmedBookings.filter((b) => b.bookingDate > todayIST);
  const visibleBookings = tab === "today" ? todayBookings : upcomingBookings;

  const todayRevenue = todayBookings.reduce((sum, b) => sum + b.amountInr, 0);

  // ---- Quick controls (walk-in blocker + emergency closure) data for today (IST) ----
  const nowIST = getISTNow();
  const todayBlocks = blockedSlots.filter((b) => b.blockDate === todayIST);
  const fullDayBlock = todayBlocks.find((b) => b.slotTime === null) ?? null;
  const slotBlocks = new Map<string, BlockedSlotRecord>();
  for (const b of todayBlocks) {
    if (b.slotTime) slotBlocks.set(b.slotTime, b);
  }
  const bookedToday = new Set<string>();
  for (const b of todayBookings) {
    for (const s of b.occupiedSlots) bookedToday.add(s);
  }
  const heldToday = new Set<string>();
  for (const b of activeHolds) {
    if (b.bookingDate === todayIST) {
      for (const s of b.occupiedSlots) heldToday.add(s);
    }
  }
  const getSlotState = (slot: string): "open" | "booked" | "held" | "blocked" | "past" => {
    if (fullDayBlock || slotBlocks.has(slot)) return "blocked";
    if (parseSlotToMinutes(slot) + 45 <= nowIST.minutesFromMidnight) return "past";
    if (bookedToday.has(slot)) return "booked";
    if (heldToday.has(slot)) return "held";
    return "open";
  };
  // Next slot a walk-in can take right now: first slot that has not ended yet and is free.
  const nextWalkInSlot = BASE_SLOTS.find((slot) => getSlotState(slot) === "open") ?? null;

  const dbChip = integrations.database === "supabase" ? "Supabase Live" : "Local Demo DB";
  const payChip =
    integrations.razorpay === "live"
      ? "Razorpay Live"
      : integrations.razorpay === "test"
      ? "Razorpay Test"
      : "Razorpay Demo";

  return (
    <div className="min-h-screen bg-transparent text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <BrandLogo compact hasLogo={hasLogo} />
            <span className="hidden h-6 w-px bg-[var(--border-subtle)] sm:inline-block" />
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              Admin • {mode === "demo" ? "Demo" : "Live"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-xs text-[var(--text-muted)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-secondary)]" />
              {dbChip}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-xs text-[var(--text-muted)]">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor:
                    integrations.razorpay === "demo"
                      ? "var(--accent-secondary)"
                      : "var(--status-open)",
                }}
              />
              {payChip}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-sm text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-sm text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Booking Site
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-1.5 text-sm text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Lock
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {/* Stats Row */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              Today Confirmed
            </p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {todayBookings.length}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              Today Revenue
            </p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[var(--accent-primary)]">
              {formatINR(todayRevenue)}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              Upcoming
            </p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {upcomingBookings.length}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
              Active 5m Holds
            </p>
            <p className="mt-1.5 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {activeHolds.length}
            </p>
          </div>
        </div>

        {/* Quick Controls: 1-tap walk-in blocker + emergency close/reopen */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-primary)]">
                Quick Controls
              </p>
              <h2 className="mt-0.5 text-lg font-semibold text-[var(--text-primary)]">
                Walk-in Blocker &amp; Emergency
              </h2>
            </div>
            {fullDayBlock && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3 py-1 font-mono text-xs uppercase tracking-wider text-[var(--danger)]">
                <CalendarOff className="h-3.5 w-3.5" />
                Closed Today
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => handleWalkInNow(nextWalkInSlot ?? "")}
              disabled={quickBusy !== null || !todayIST || !nextWalkInSlot}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {quickBusy === "walkin" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              {nextWalkInSlot
                ? `Walk-in Now • Block ${formatSlotLabel(nextWalkInSlot)}`
                : "Walk-in Now • No Open Slots"}
            </button>

            <button
              type="button"
              onClick={() => handleEmergencyToggle(fullDayBlock)}
              disabled={quickBusy !== null || !todayIST}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                fullDayBlock
                  ? "border-[var(--status-open)]/50 bg-[var(--bg-inset)] text-[var(--status-open)] hover:border-[var(--status-open)]"
                  : "border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)] hover:border-[var(--danger)]"
              }`}
            >
              {quickBusy === "emergency" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : fullDayBlock ? (
                <CalendarCheck className="h-4 w-4" />
              ) : (
                <CalendarOff className="h-4 w-4" />
              )}
              {fullDayBlock ? "Reopen Today" : "Emergency: Close Today"}
            </button>
          </div>

          {quickMsg && (
            <p className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-2.5 text-sm text-[var(--text-muted)]">
              {quickMsg}
            </p>
          )}

          <div className="mt-4">
            <p className="text-sm text-[var(--text-muted)]">
              Today&apos;s slots — tap an open slot to block it for a walk-in, tap a blocked slot to
              reopen it.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {BASE_SLOTS.map((slot) => {
                const state = getSlotState(slot);
                const block = slotBlocks.get(slot) ?? null;
                const busy = quickBusy === `slot:${slot}`;
                const canTap =
                  (state === "open" && !fullDayBlock) || (state === "blocked" && Boolean(block));
                const title =
                  state === "blocked"
                    ? block
                      ? `${block.reason} — tap to reopen`
                      : "Closed today"
                    : state === "booked"
                    ? "Confirmed booking"
                    : state === "held"
                    ? "Active 5-minute hold"
                    : state === "past"
                    ? "Slot already passed"
                    : "Open — tap to block as walk-in";
                return (
                  <button
                    key={slot}
                    type="button"
                    disabled={quickBusy !== null || !todayIST || !canTap}
                    onClick={() => handleQuickSlot(slot, block)}
                    title={title}
                    aria-label={`${formatSlotLabel(slot)} — ${title}`}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium transition-colors ${
                      state === "open"
                        ? "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                        : state === "blocked"
                        ? block
                          ? "border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger)] hover:border-[var(--danger)]"
                          : "cursor-not-allowed border-[var(--danger-border)]/50 bg-[var(--danger-soft)]/50 text-[var(--danger)] opacity-60"
                        : state === "held"
                        ? "cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--accent-secondary)] opacity-80"
                        : "cursor-not-allowed border-[var(--border-subtle)]/60 bg-transparent text-[var(--text-faint)] opacity-60"
                    }`}
                  >
                    {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                    {formatSlotLabel(slot)}
                    {state === "blocked" && block && <Lock className="h-3 w-3" />}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-[var(--text-faint)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)]" /> Open — tap to
                block
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--danger)]" /> Blocked — tap to reopen
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--accent-secondary)]" /> Held (5m)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--border-strong)]" /> Booked / passed
              </span>
            </div>
          </div>
        </section>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3 text-sm">
          {[
            { id: "today" as const, label: `Today (${todayBookings.length})` },
            { id: "upcoming" as const, label: `Upcoming (${upcomingBookings.length})` },
            { id: "blocks" as const, label: `Block Slots / Days (${blockedSlots.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-full px-4 py-2 font-medium transition-colors ${
                tab === item.id
                  ? "bg-[var(--accent-primary)] text-[var(--accent-ink)]"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "blocks" ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <form
              onSubmit={handleAddBlock}
              className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 lg:col-span-5"
            >
              <h2 className="text-lg font-semibold">Block a Slot or Holiday</h2>
              <div className="space-y-1.5">
                <label className="text-sm text-[var(--text-muted)]" htmlFor="block-date">
                  Date (IST)
                </label>
                <input
                  id="block-date"
                  type="date"
                  required
                  value={blockDate}
                  onChange={(e) => setBlockDate(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-3 text-base text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm text-[var(--text-muted)]" htmlFor="block-slot">
                  Slot Scope
                </label>
                <select
                  id="block-slot"
                  value={blockSlotTime}
                  onChange={(e) => setBlockSlotTime(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-3 text-base text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                >
                  <option value="FULL_DAY">Entire Day (Holiday / Closed)</option>
                  {BASE_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {formatSlotLabel(slot)} – {formatSlotEndLabel(slot, 45)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm text-[var(--text-muted)]" htmlFor="block-reason">
                  Reason (internal note)
                </label>
                <input
                  id="block-reason"
                  type="text"
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="e.g. Lunch break, holiday, walk-in"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={blockSubmitting}
                className="w-full rounded-full bg-[var(--accent-primary)] py-3 text-base font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {blockSubmitting ? "Saving..." : "Add Block"}
              </button>

              {feedback && <p className="text-sm text-[var(--text-muted)]">{feedback}</p>}
            </form>

            <div className="space-y-2.5 lg:col-span-7">
              {blockedSlots.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 text-center text-sm text-[var(--text-muted)]">
                  No manual blocks active.
                </div>
              ) : (
                blockedSlots.map((block) => (
                  <div
                    key={block.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3.5"
                  >
                    <div>
                      <div className="text-base font-semibold text-[var(--text-primary)]">
                        {formatReadableDate(block.blockDate)} •{" "}
                        {block.slotTime
                          ? `${formatSlotLabel(block.slotTime)} – ${formatSlotEndLabel(
                              block.slotTime,
                              45
                            )}`
                          : "Full Day Closed"}
                      </div>
                      <p className="mt-0.5 text-sm text-[var(--text-muted)]">{block.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveBlock(block.id)}
                      aria-label="Remove block"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-muted)] transition-colors hover:border-[var(--danger-border)] hover:text-[var(--danger)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleBookings.length === 0 ? (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-8 text-center text-base text-[var(--text-muted)]">
                No confirmed bookings in this view yet.
              </div>
            ) : (
              visibleBookings.map((booking) => (
                <div
                  key={booking.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-[var(--accent-primary)]">
                          {booking.referenceCode}
                        </span>
                        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-0.5 text-sm text-[var(--text-primary)]">
                          {booking.serviceName}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                        {booking.customerName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-4 w-4" />
                          {formatReadableDate(booking.bookingDate)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock className="h-4 w-4" />
                          {formatSlotLabel(booking.startSlot)} –{" "}
                          {formatSlotEndLabel(booking.startSlot, booking.durationMinutes)} IST
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                        {formatINR(booking.amountInr)}
                      </span>
                      <a
                        href={`https://wa.me/91${booking.whatsappNumber}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)]"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        +91 {booking.whatsappNumber}
                      </a>
                    </div>
                  </div>

                  {(booking.homeAddress || booking.styleNote || (booking.referencePhotos?.length ?? 0) > 0) && (
                    <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-3 text-sm">
                      {booking.homeAddress && (
                        <p className="inline-flex items-start gap-1.5 text-[var(--text-primary)]">
                          <Home className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                          <span>
                            <strong>Home Visit:</strong> {booking.homeAddress}
                          </span>
                        </p>
                      )}
                      {booking.styleNote && (
                        <p className="text-[var(--text-muted)]">
                          <strong className="text-[var(--text-primary)]">Style note:</strong>{" "}
                          {booking.styleNote}
                        </p>
                      )}
                      {(booking.referencePhotos?.length ?? 0) > 0 && (
                        <div className="space-y-1.5">
                          <p className="font-mono text-xs uppercase tracking-wider text-[var(--text-muted)]">
                            Reference Photos ({booking.referencePhotos.length})
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {booking.referencePhotos.map((src, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setLightboxPhoto(src)}
                                className="h-16 w-16 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] transition-transform hover:scale-105 hover:border-[var(--accent-primary)]"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={src}
                                  alt={`Customer reference ${idx + 1}`}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </main>

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--overlay)] p-4 backdrop-blur-sm"
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="relative max-h-[90vh] max-w-2xl overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              aria-label="Close photo preview"
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)]/90 text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxPhoto}
              alt="Full reference preview"
              className="max-h-[85vh] w-auto object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
