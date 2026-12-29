export type BookingStatus = "pending" | "confirmed" | "cancelled" | "expired";

export type TimeOfDayGroup = "Morning" | "Afternoon" | "Evening";

export interface ServiceItem {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  priceInr: number;
  durationMinutes: number;
  slotsRequired: number;
  requiresHomeAddress: boolean;
  depositNote?: string;
}

export interface BookingRecord {
  id: string;
  referenceCode: string;
  barberId: string;
  serviceId: string;
  serviceName: string;
  bookingDate: string; // YYYY-MM-DD in IST
  startSlot: string; // HH:mm in 24h IST
  occupiedSlots: string[];
  durationMinutes: number;
  amountInr: number;
  customerName: string;
  whatsappNumber: string;
  styleNote: string;
  homeAddress: string;
  referencePhotos: string[]; // up to 3 compressed data URLs or storage URLs
  status: BookingStatus;
  expiresAt: string; // ISO timestamp
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  createdAt: string;
}

export interface BlockedSlotRecord {
  id: string;
  barberId: string;
  blockDate: string; // YYYY-MM-DD
  slotTime: string | null; // null = entire day blocked
  reason: string;
  createdAt: string;
}

export interface SlotAvailability {
  time: string; // HH:mm
  label: string; // "10:00 AM"
  endLabel: string; // "10:45 AM" (based on selected service duration)
  group: TimeOfDayGroup;
  available: boolean;
  reason?: "past" | "booked" | "held" | "blocked" | "insufficient_window" | "sunday";
  occupiedSlots: string[];
}

export interface DayAvailabilitySummary {
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 0 = Sun ... 6 = Sat
  isSunday: boolean;
  isPast: boolean;
  isFullDayBlocked: boolean;
  availableCount: number;
}
