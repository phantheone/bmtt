"use client";

import { Clock, Lock, Moon, Sun, Sunset } from "lucide-react";
import { formatShortDate } from "@/lib/time";
import type { ServiceItem, SlotAvailability, TimeOfDayGroup } from "@/lib/types";

interface TimeSlotPaneProps {
  selectedDate: string;
  selectedService: ServiceItem;
  grouped: {
    Morning: SlotAvailability[];
    Afternoon: SlotAvailability[];
    Evening: SlotAvailability[];
  };
  selectedSlot: string | null;
  loading: boolean;
  fullDayBlocked: boolean;
  onSelectSlot: (slot: SlotAvailability) => void;
}

const GROUP_META: Record<
  TimeOfDayGroup,
  { label: string; icon: typeof Sun }
> = {
  Morning: { label: "Morning", icon: Sun },
  Afternoon: { label: "Afternoon", icon: Sunset },
  Evening: { label: "Evening", icon: Moon },
};

function getDisabledTag(reason?: SlotAvailability["reason"]): string {
  switch (reason) {
    case "booked":
      return "Booked";
    case "held":
      return "Held";
    case "blocked":
      return "Blocked";
    case "insufficient_window":
      return "Closes 7 PM";
    case "past":
      return "Passed";
    case "sunday":
      return "Closed";
    default:
      return "Unavailable";
  }
}

export function TimeSlotPane({
  selectedDate,
  selectedService,
  grouped,
  selectedSlot,
  loading,
  fullDayBlocked,
  onSelectSlot,
}: TimeSlotPaneProps) {
  const allSlots = [...grouped.Morning, ...grouped.Afternoon, ...grouped.Evening];
  const openCount = allSlots.filter((s) => s.available).length;

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <p className="font-mono text-sm uppercase tracking-[0.18em] text-[var(--accent-primary)]">
            Step 03
          </p>
          <h2 className="mt-0.5 text-xl font-semibold text-[var(--text-primary)]">
            {formatShortDate(selectedDate)}
          </h2>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3 py-1 font-mono text-sm text-[var(--text-muted)]">
          <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          {selectedService.durationMinutes}m
        </span>
      </div>

      {selectedService.slotsRequired > 1 && (
        <div className="mb-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]">
          Reserves{" "}
          <span className="font-semibold">
            {selectedService.slotsRequired} back-to-back 45m slots
          </span>{" "}
          ({selectedService.durationMinutes} mins total before 7:00 PM).
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 gap-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-14 animate-pulse rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            />
          ))}
        </div>
      ) : fullDayBlocked ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-6 text-center">
          <Lock className="mb-2 h-6 w-6 text-[var(--accent-primary)]" />
          <p className="text-lg font-medium text-[var(--text-primary)]">Day Unavailable</p>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            The barber has blocked this day. Please pick another date.
          </p>
        </div>
      ) : (
        <div className="bmt-scroll flex-1 space-y-4 overflow-y-auto pr-0.5">
          {(["Morning", "Afternoon", "Evening"] as TimeOfDayGroup[]).map((groupKey) => {
            const slots = grouped[groupKey];
            const Icon = GROUP_META[groupKey].icon;
            return (
              <div key={groupKey} className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono text-sm uppercase tracking-wider text-[var(--text-muted)]">
                    <Icon className="h-4 w-4 text-[var(--accent-primary)]" />
                    {GROUP_META[groupKey].label}
                  </span>
                  <span className="font-mono text-sm text-[var(--text-faint)]">
                    {slots.filter((s) => s.available).length} open
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {slots.map((slot) => {
                    const isSelected = selectedSlot === slot.time && slot.available;
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={!slot.available}
                        onClick={() => onSelectSlot(slot)}
                        className={`group flex flex-col items-center justify-center rounded-full border px-3 py-2.5 text-center transition-all ${
                          isSelected
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-ink)]"
                            : slot.available
                            ? "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                            : "cursor-not-allowed border-[var(--border-subtle)]/50 bg-[var(--bg-inset)]/40 text-[var(--text-faint)] opacity-70"
                        }`}
                      >
                        <span
                          className={`font-mono text-base font-semibold tabular-nums ${
                            !slot.available && slot.reason !== "past" ? "line-through" : ""
                          }`}
                        >
                          {slot.label}
                        </span>
                        <span
                          className={`text-xs leading-tight ${
                            isSelected
                              ? "opacity-80"
                              : slot.available
                              ? "text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                              : "text-[var(--text-faint)]"
                          }`}
                        >
                          {slot.available
                            ? `→ ${slot.endLabel}`
                            : getDisabledTag(slot.reason)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-sm text-[var(--text-muted)]">
        <span>
          <strong className="text-[var(--text-primary)]">{openCount}</strong> slot
          {openCount === 1 ? "" : "s"} open on this day
        </span>
        <span className="font-mono text-[var(--text-faint)]">45m grid</span>
      </div>
    </div>
  );
}
