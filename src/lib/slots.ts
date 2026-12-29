import { BASE_SLOTS } from "./config";
import {
  formatSlotEndLabel,
  formatSlotLabel,
  getDayOfWeekFromDateStr,
  getISTNow,
  parseSlotToMinutes,
} from "./time";
import type {
  BlockedSlotRecord,
  BookingRecord,
  ServiceItem,
  SlotAvailability,
  TimeOfDayGroup,
} from "./types";

export function getTimeOfDayGroup(slot: string): TimeOfDayGroup {
  const minutes = parseSlotToMinutes(slot);
  if (minutes < 12 * 60) return "Morning";
  if (minutes < 17 * 60) return "Afternoon";
  return "Evening";
}

export function isBookingActive(booking: BookingRecord, nowMs: number = Date.now()): boolean {
  if (booking.status === "confirmed") return true;
  if (booking.status === "pending") {
    return new Date(booking.expiresAt).getTime() > nowMs;
  }
  return false;
}

export function getOccupiedSlotsForStart(startSlot: string, slotsRequired: number): string[] | null {
  const idx = BASE_SLOTS.indexOf(startSlot);
  if (idx === -1) return null;
  if (idx + slotsRequired > BASE_SLOTS.length) return null;
  return BASE_SLOTS.slice(idx, idx + slotsRequired);
}

export function computeSlotAvailability(params: {
  dateStr: string;
  service: ServiceItem;
  bookings: BookingRecord[];
  blockedSlots: BlockedSlotRecord[];
  now?: Date;
}): SlotAvailability[] {
  const { dateStr, service, bookings, blockedSlots, now = new Date() } = params;
  const istNow = getISTNow(now);
  const nowMs = now.getTime();
  const isSunday = getDayOfWeekFromDateStr(dateStr) === 0;
  const isPastDay = dateStr < istNow.dateStr;
  const isToday = dateStr === istNow.dateStr;

  const fullDayBlocked = blockedSlots.some(
    (b) => b.blockDate === dateStr && b.slotTime === null
  );
  const blockedTimes = new Set(
    blockedSlots
      .filter((b) => b.blockDate === dateStr && b.slotTime !== null)
      .map((b) => b.slotTime as string)
  );

  const confirmedTimes = new Set<string>();
  const heldTimes = new Set<string>();

  for (const booking of bookings) {
    if (booking.bookingDate !== dateStr) continue;
    if (!isBookingActive(booking, nowMs)) continue;
    const targetSet = booking.status === "confirmed" ? confirmedTimes : heldTimes;
    for (const s of booking.occupiedSlots) {
      targetSet.add(s);
    }
  }

  return BASE_SLOTS.map((slot, idx) => {
    const label = formatSlotLabel(slot);
    const endLabel = formatSlotEndLabel(slot, service.durationMinutes);
    const group = getTimeOfDayGroup(slot);
    const required = getOccupiedSlotsForStart(slot, service.slotsRequired) ?? [];

    if (isSunday) {
      return { time: slot, label, endLabel, group, available: false, reason: "sunday", occupiedSlots: required };
    }

    if (isPastDay || (isToday && parseSlotToMinutes(slot) <= istNow.minutesFromMidnight)) {
      return { time: slot, label, endLabel, group, available: false, reason: "past", occupiedSlots: required };
    }

    if (idx + service.slotsRequired > BASE_SLOTS.length) {
      return {
        time: slot,
        label,
        endLabel,
        group,
        available: false,
        reason: "insufficient_window",
        occupiedSlots: required,
      };
    }

    if (fullDayBlocked || required.some((s) => blockedTimes.has(s))) {
      return { time: slot, label, endLabel, group, available: false, reason: "blocked", occupiedSlots: required };
    }

    if (required.some((s) => confirmedTimes.has(s))) {
      return { time: slot, label, endLabel, group, available: false, reason: "booked", occupiedSlots: required };
    }

    if (required.some((s) => heldTimes.has(s))) {
      return { time: slot, label, endLabel, group, available: false, reason: "held", occupiedSlots: required };
    }

    return {
      time: slot,
      label,
      endLabel,
      group,
      available: true,
      occupiedSlots: required,
    };
  });
}

export function groupSlotsByTimeOfDay(slots: SlotAvailability[]): {
  Morning: SlotAvailability[];
  Afternoon: SlotAvailability[];
  Evening: SlotAvailability[];
} {
  return {
    Morning: slots.filter((s) => s.group === "Morning"),
    Afternoon: slots.filter((s) => s.group === "Afternoon"),
    Evening: slots.filter((s) => s.group === "Evening"),
  };
}
