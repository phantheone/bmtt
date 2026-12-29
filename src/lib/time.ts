import { SHOP_CONFIG } from "./config";

const IST_TZ = SHOP_CONFIG.timezone;

export interface ISTNowParts {
  dateStr: string; // YYYY-MM-DD
  minutesFromMidnight: number;
  dayOfWeek: number; // 0 = Sun, 6 = Sat
  hour: number;
  minute: number;
}

export function getISTNow(referenceDate: Date = new Date()): ISTNowParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  });

  const parts = formatter.formatToParts(referenceDate);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";

  const year = get("year");
  const month = get("month");
  const day = get("day");
  const rawHour = Number(get("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get("minute"));
  const weekdayStr = get("weekday");

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    dateStr: `${year}-${month}-${day}`,
    minutesFromMidnight: hour * 60 + minute,
    dayOfWeek: weekdayMap[weekdayStr] ?? 0,
    hour,
    minute,
  };
}

export function parseSlotToMinutes(slot: string): number {
  const [h, m] = slot.split(":").map(Number);
  return h * 60 + m;
}

export function formatMinutesTo12Hour(totalMinutes: number): string {
  const hours24 = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${period}`;
}

export function formatSlotLabel(slot: string): string {
  return formatMinutesTo12Hour(parseSlotToMinutes(slot));
}

export function formatSlotEndLabel(slot: string, durationMinutes: number): string {
  return formatMinutesTo12Hour(parseSlotToMinutes(slot) + durationMinutes);
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function formatReadableDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

export function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(dt);
}

export function addDaysToDateStr(dateStr: string, daysToAdd: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function getMonthDays(year: number, monthIndex0: number): {
  dateStr: string;
  dayNumber: number;
  dayOfWeek: number;
}[] {
  const daysInMonth = new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
  const result = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(monthIndex0 + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    const dateStr = `${year}-${mm}-${dd}`;
    result.push({
      dateStr,
      dayNumber: d,
      dayOfWeek: getDayOfWeekFromDateStr(dateStr),
    });
  }
  return result;
}

export function isShopOpenNow(referenceDate: Date = new Date()): {
  isOpen: boolean;
  statusText: string;
} {
  const now = getISTNow(referenceDate);
  if (now.dayOfWeek === 0) {
    return { isOpen: false, statusText: "Closed Today • Opens Mon 10:00 AM" };
  }
  const openMin = SHOP_CONFIG.openHour * 60;
  const closeMin = SHOP_CONFIG.closeHour * 60;
  if (now.minutesFromMidnight >= openMin && now.minutesFromMidnight < closeMin) {
    return { isOpen: true, statusText: "Open Now • Until 7:00 PM IST" };
  }
  if (now.minutesFromMidnight < openMin) {
    return { isOpen: false, statusText: "Opens Today at 10:00 AM IST" };
  }
  const nextLabel = now.dayOfWeek === 6 ? "Mon 10:00 AM IST" : "Tomorrow 10:00 AM IST";
  return { isOpen: false, statusText: `Closed • Opens ${nextLabel}` };
}

export function isValidDateStr(dateStr: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr);
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}
