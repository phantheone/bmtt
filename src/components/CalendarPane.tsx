"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { getMonthDays } from "@/lib/time";
import type { DayAvailabilitySummary } from "@/lib/types";

interface CalendarPaneProps {
  year: number;
  monthIndex0: number;
  selectedDate: string;
  todayIST: string;
  daySummaries: DayAvailabilitySummary[];
  loading: boolean;
  onSelectDate: (dateStr: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarPane({
  year,
  monthIndex0,
  selectedDate,
  todayIST,
  daySummaries,
  loading,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
}: CalendarPaneProps) {
  const monthLabel = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, monthIndex0, 1)));

  const days = getMonthDays(year, monthIndex0);
  const firstDow = days[0]?.dayOfWeek ?? 1;
  const leadingBlanks = (firstDow + 6) % 7;

  const summaryMap = new Map(daySummaries.map((d) => [d.date, d]));

  const currentYear = Number(todayIST.slice(0, 4));
  const currentMonth0 = Number(todayIST.slice(5, 7)) - 1;
  const disablePrev = year < currentYear || (year === currentYear && monthIndex0 <= currentMonth0);

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="font-mono text-sm uppercase tracking-[0.18em] text-[var(--accent-primary)]">
            Step 02
          </p>
          <h2 className="mt-0.5 text-xl font-semibold text-[var(--text-primary)]">{monthLabel}</h2>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevMonth}
            disabled={disablePrev}
            aria-label="Previous month"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            aria-label="Next month"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className={`py-2 font-mono text-sm uppercase tracking-wider ${
              wd === "Sun" ? "text-[var(--text-faint)]" : "text-[var(--text-muted)]"
            }`}
          >
            {wd}
          </div>
        ))}

        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <div key={`blank-${i}`} />
        ))}

        {days.map((day) => {
          const summary = summaryMap.get(day.dateStr);
          const isSunday = day.dayOfWeek === 0;
          const isPast = day.dateStr < todayIST;
          const isToday = day.dateStr === todayIST;
          const isSelected = day.dateStr === selectedDate;
          const isFullDayBlocked = summary?.isFullDayBlocked ?? false;
          const isFull = summary ? summary.availableCount === 0 : false;
          const disabled = isSunday || isPast || isFullDayBlocked;

          return (
            <button
              key={day.dateStr}
              type="button"
              disabled={disabled}
              onClick={() => onSelectDate(day.dateStr)}
              title={
                isSunday
                  ? "Closed Sundays"
                  : isFullDayBlocked
                  ? "Blocked by barber"
                  : isPast
                  ? "Past date"
                  : summary
                  ? `${summary.availableCount} slot(s) available`
                  : undefined
              }
              className={`relative flex h-12 flex-col items-center justify-center rounded-xl border text-base font-semibold tabular-nums transition-all ${
                isSelected
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-ink)] shadow-sm"
                  : disabled
                  ? "cursor-not-allowed border-transparent bg-transparent text-[var(--text-faint)] opacity-60"
                  : isFull
                  ? "border-[var(--border-subtle)] bg-[var(--bg-inset)]/60 text-[var(--text-faint)] hover:border-[var(--border-strong)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
              }`}
            >
              <span
                className={
                  isSunday || isFullDayBlocked
                    ? "line-through decoration-[var(--border-strong)]"
                    : ""
                }
              >
                {day.dayNumber}
              </span>

              {!disabled && !loading && summary && (
                <span
                  className="mt-1 h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--accent-ink)"
                      : summary.availableCount > 0
                      ? "var(--status-open)"
                      : "var(--border-strong)",
                  }}
                />
              )}
              {isToday && !isSelected && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-subtle)] pt-4 text-sm text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--status-open)]" />
          Open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[var(--border-strong)]" />
          Full
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="line-through">Sun</span>
          Closed
        </span>
        <span className="ml-auto font-mono text-[var(--text-faint)]">IST (UTC+5:30)</span>
      </div>
    </div>
  );
}
