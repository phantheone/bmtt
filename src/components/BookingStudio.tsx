"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Check, Clock, Home, Sparkles } from "lucide-react";
import { SERVICES } from "@/lib/config";
import { formatINR, formatShortDate, formatSlotEndLabel, formatSlotLabel, getDayOfWeekFromDateStr, addDaysToDateStr } from "@/lib/time";
import type {
  BookingRecord,
  DayAvailabilitySummary,
  ServiceItem,
  SlotAvailability,
} from "@/lib/types";
import { BookingPass } from "./BookingPass";
import { CalendarPane } from "./CalendarPane";
import { CheckoutModal } from "./CheckoutModal";
import { TimeSlotPane } from "./TimeSlotPane";

function getInitialSelectableDate(todayIST: string, pastClosingIST: boolean): string {
  const base = pastClosingIST ? addDaysToDateStr(todayIST, 1) : todayIST;
  return getDayOfWeekFromDateStr(base) === 0 ? addDaysToDateStr(base, 1) : base;
}

export function BookingStudio({
  initialTodayIST,
  pastClosingIST = false,
  hasLogo = false,
}: {
  initialTodayIST: string;
  pastClosingIST?: boolean;
  hasLogo?: boolean;
}) {
  const initialDate = getInitialSelectableDate(initialTodayIST, pastClosingIST);
  const [selectedService, setSelectedService] = useState<ServiceItem>(SERVICES[0]);
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [calYear, setCalYear] = useState<number>(Number(initialDate.slice(0, 4)));
  const [calMonth0, setCalMonth0] = useState<number>(Number(initialDate.slice(5, 7)) - 1);
  const [todayIST, setTodayIST] = useState<string>(initialTodayIST);

  const [daySummaries, setDaySummaries] = useState<DayAvailabilitySummary[]>([]);
  const [loadingMonth, setLoadingMonth] = useState<boolean>(true);

  const [grouped, setGrouped] = useState<{
    Morning: SlotAvailability[];
    Afternoon: SlotAvailability[];
    Evening: SlotAvailability[];
  }>({ Morning: [], Afternoon: [], Evening: [] });
  const [fullDayBlocked, setFullDayBlocked] = useState<boolean>(false);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(true);

  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<{
    database: "supabase" | "local";
    razorpay: "live" | "test" | "demo";
  }>({ database: "local", razorpay: "demo" });
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [confirmedResult, setConfirmedResult] = useState<{
    booking: BookingRecord;
    simulated: boolean;
  } | null>(null);

  const fetchMonth = useCallback(async () => {
    setLoadingMonth(true);
    try {
      const monthStr = `${calYear}-${String(calMonth0 + 1).padStart(2, "0")}`;
      const res = await fetch(
        `/api/bookings?month=${monthStr}&serviceId=${selectedService.id}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.integrations) setIntegrations(data.integrations);
      if (data.todayIST) setTodayIST(data.todayIST);
      setDaySummaries(data.days ?? []);
    } finally {
      setLoadingMonth(false);
    }
  }, [calYear, calMonth0, selectedService.id]);

  const fetchSlots = useCallback(async () => {
    setLoadingSlots(true);
    try {
      const res = await fetch(
        `/api/bookings?date=${selectedDate}&serviceId=${selectedService.id}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.integrations) setIntegrations(data.integrations);
      if (data.todayIST) setTodayIST(data.todayIST);
      setGrouped(data.grouped ?? { Morning: [], Afternoon: [], Evening: [] });
      setFullDayBlocked(Boolean(data.fullDayBlocked));
      setSelectedSlot((prev) => {
        if (!prev) return null;
        const stillOpen = (data.slots as SlotAvailability[] | undefined)?.some(
          (s) => s.time === prev && s.available
        );
        return stillOpen ? prev : null;
      });
    } finally {
      setLoadingSlots(false);
    }
  }, [selectedDate, selectedService.id]);

  useEffect(() => {
    let cancelled = false;
    const monthStr = `${calYear}-${String(calMonth0 + 1).padStart(2, "0")}`;
    fetch(`/api/bookings?month=${monthStr}&serviceId=${selectedService.id}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.integrations) setIntegrations(data.integrations);
        if (data.todayIST) setTodayIST(data.todayIST);
        setDaySummaries(data.days ?? []);
      })
      .finally(() => {
        if (!cancelled) setLoadingMonth(false);
      });
    return () => {
      cancelled = true;
    };
  }, [calYear, calMonth0, selectedService.id]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/bookings?date=${selectedDate}&serviceId=${selectedService.id}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.integrations) setIntegrations(data.integrations);
        if (data.todayIST) setTodayIST(data.todayIST);
        setGrouped(data.grouped ?? { Morning: [], Afternoon: [], Evening: [] });
        setFullDayBlocked(Boolean(data.fullDayBlocked));
        setSelectedSlot((prev) => {
          if (!prev) return null;
          const stillOpen = (data.slots as SlotAvailability[] | undefined)?.some(
            (s) => s.time === prev && s.available
          );
          return stillOpen ? prev : null;
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDate, selectedService.id]);

  function handlePrevMonth() {
    if (calMonth0 === 0) {
      setCalYear((y) => y - 1);
      setCalMonth0(11);
    } else {
      setCalMonth0((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (calMonth0 === 11) {
      setCalYear((y) => y + 1);
      setCalMonth0(0);
    } else {
      setCalMonth0((m) => m + 1);
    }
  }

  const dbLabel =
    integrations.database === "supabase" ? "Supabase Live" : "Local Demo Database";
  const razorpayLabel =
    integrations.razorpay === "live"
      ? "Razorpay Live"
      : integrations.razorpay === "test"
      ? "Razorpay Test Mode"
      : "Razorpay Demo (Simulated)";

  if (confirmedResult) {
    return (
      <BookingPass
        booking={confirmedResult.booking}
        isSimulated={confirmedResult.simulated}
        hasLogo={hasLogo}
        onBookAnother={() => {
          setConfirmedResult(null);
          setSelectedSlot(null);
          fetchSlots();
          fetchMonth();
        }}
      />
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-3 pt-3 sm:px-6 sm:pt-8">
      {/* Integration status strip */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-1.5 text-xs text-[var(--text-muted)] sm:mb-4 sm:gap-2 sm:text-sm">
        <div className="inline-flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" />
          <span>100% upfront booking • Zero walk-in wait</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-wider text-[var(--text-muted)] sm:gap-2 sm:px-3 sm:text-xs"
            title="Booking database in use"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  integrations.database === "supabase"
                    ? "var(--status-open)"
                    : "var(--accent-secondary)",
              }}
            />
            {dbLabel}
          </span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-[0.65rem] uppercase tracking-wider text-[var(--text-muted)] sm:gap-2 sm:px-3 sm:text-xs"
            title="Payment gateway mode"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor:
                  integrations.razorpay === "demo"
                    ? "var(--accent-secondary)"
                    : "var(--status-open)",
              }}
            />
            {razorpayLabel}
          </span>
        </div>
      </div>

      {/* Cal.com-style 3-column desktop split pane */}
      <div className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
        <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Column 1: Service Selector */}
          <div className="p-3.5 sm:p-6 lg:col-span-4">
            <div className="mb-2.5 sm:mb-4">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-primary)] sm:text-sm">
                Step 01
              </p>
              <h2 className="mt-0.5 text-lg font-semibold text-[var(--text-primary)] sm:text-xl">
                Choose Service
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:gap-3">
              {SERVICES.map((service) => {
                const isSelected = service.id === selectedService.id;
                return (
                  <button
                    key={service.id}
                    type="button"
                    onClick={() => {
                      setSelectedService(service);
                      setSelectedSlot(null);
                    }}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition-all sm:rounded-2xl sm:p-4 ${
                      isSelected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-ink)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold leading-tight sm:text-lg">
                            {service.name}
                          </span>
                          {isSelected && <Check className="h-4 w-4 shrink-0" />}
                        </div>
                        <p
                          className={`mt-1 hidden text-sm leading-relaxed sm:block sm:text-base ${
                            isSelected ? "opacity-90" : "text-[var(--text-muted)]"
                          }`}
                        >
                          {service.description}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-base font-bold tabular-nums sm:text-xl">
                        {formatINR(service.priceInr)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs sm:mt-3 sm:gap-2 sm:text-sm">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono ${
                          isSelected
                            ? "border-current/25 bg-black/15"
                            : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-muted)]"
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {service.shortLabel}
                      </span>

                      {service.requiresHomeAddress && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 ${
                            isSelected
                              ? "border-current/25 bg-black/15"
                              : "border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]"
                          }`}
                        >
                          <Home className="h-3.5 w-3.5" />
                          Home Visit
                        </span>
                      )}

                      {service.depositNote && !service.requiresHomeAddress && (
                        <span
                          className={`text-xs sm:text-sm ${
                            isSelected ? "opacity-85" : "text-[var(--text-faint)]"
                          }`}
                        >
                          {service.depositNote}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Column 2: IST Calendar */}
          <div className="p-3.5 sm:p-6 lg:col-span-4">
            <CalendarPane
              year={calYear}
              monthIndex0={calMonth0}
              selectedDate={selectedDate}
              todayIST={todayIST}
              daySummaries={daySummaries}
              loading={loadingMonth}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setSelectedSlot(null);
              }}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
            />
          </div>

          {/* Column 3: Morning / Afternoon / Evening Slot Stack */}
          <div className="flex flex-col p-3.5 sm:p-6 lg:col-span-4">
            <TimeSlotPane
              selectedDate={selectedDate}
              selectedService={selectedService}
              grouped={grouped}
              selectedSlot={selectedSlot}
              loading={loadingSlots}
              fullDayBlocked={fullDayBlocked}
              onSelectSlot={(slot) => setSelectedSlot(slot.time)}
            />

            {/* Desktop inline CTA */}
            <div className="mt-5 hidden lg:block">
              <button
                type="button"
                disabled={!selectedSlot}
                onClick={() => setCheckoutOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 py-3.5 text-lg font-semibold text-[var(--accent-ink)] transition-all hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-faint)]"
              >
                {selectedSlot ? (
                  <>
                    Continue • {formatSlotLabel(selectedSlot)} ({formatINR(selectedService.priceInr)})
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  "Select a time slot"
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Summary Bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-[var(--text-primary)] sm:text-base">
              {selectedService.name}
            </p>
            <p className="truncate font-mono text-xs text-[var(--text-muted)] sm:text-sm">
              {formatShortDate(selectedDate)}
              {selectedSlot
                ? ` • ${formatSlotLabel(selectedSlot)}–${formatSlotEndLabel(
                    selectedSlot,
                    selectedService.durationMinutes
                  )}`
                : " • Pick a time"}
            </p>
          </div>
          <button
            type="button"
            disabled={!selectedSlot}
            onClick={() => setCheckoutOpen(true)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-[var(--accent-primary)] px-3.5 py-2.5 text-sm font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-faint)] sm:gap-1.5 sm:px-5 sm:py-3 sm:text-base"
          >
            {selectedSlot ? `${formatINR(selectedService.priceInr)} Book` : "Select Slot"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {checkoutOpen && selectedSlot && (
        <CheckoutModal
          service={selectedService}
          selectedDate={selectedDate}
          selectedSlot={selectedSlot}
          onClose={() => setCheckoutOpen(false)}
          onSlotConflict={() => {
            fetchSlots();
            fetchMonth();
          }}
          onConfirmed={(booking, simulated) => {
            setCheckoutOpen(false);
            setConfirmedResult({ booking, simulated });
            fetchSlots();
            fetchMonth();
          }}
        />
      )}
    </main>
  );
}
