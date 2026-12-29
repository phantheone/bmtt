import crypto from "crypto";
import { SHOP_CONFIG, getServiceById, isLiveMode } from "./config";
import { getOccupiedSlotsForStart, isBookingActive } from "./slots";
import { getSupabaseAdmin } from "./supabase";
import { addDaysToDateStr, getDayOfWeekFromDateStr, getISTNow } from "./time";
import type { BlockedSlotRecord, BookingRecord } from "./types";

interface MockStore {
  bookings: BookingRecord[];
  blockedSlots: BlockedSlotRecord[];
}

declare global {
  var __bmtMockStore: MockStore | undefined;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function generateReferenceCode(): string {
  const token = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `BMT-${token}`;
}

function nextNonSundayDate(baseDate: string, offset: number): string {
  let d = addDaysToDateStr(baseDate, offset);
  if (getDayOfWeekFromDateStr(d) === 0) {
    d = addDaysToDateStr(d, 1);
  }
  return d;
}

function getMockStore(): MockStore {
  if (!globalThis.__bmtMockStore) {
    const today = getISTNow().dateStr;
    const d1 = nextNonSundayDate(today, 0);
    const d2 = nextNonSundayDate(today, 1);
    const nowIso = new Date().toISOString();
    const farFuture = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString();

    globalThis.__bmtMockStore = {
      bookings: [
        {
          id: "seed-1",
          referenceCode: "BMT-DEMO01",
          barberId: SHOP_CONFIG.defaultBarberId,
          serviceId: "normal-haircut",
          serviceName: "Normal Haircut / Fade",
          bookingDate: d1,
          startSlot: "10:45",
          occupiedSlots: ["10:45"],
          durationMinutes: 45,
          amountInr: 250,
          customerName: "Rohan Kharkongor",
          whatsappNumber: "9863011223",
          styleNote: "Mid drop fade, keep top textured",
          homeAddress: "",
          referencePhotos: [],
          status: "confirmed",
          expiresAt: farFuture,
          razorpayOrderId: "order_demo_001",
          razorpayPaymentId: "pay_demo_001",
          createdAt: nowIso,
        },
        {
          id: "seed-2",
          referenceCode: "BMT-DEMO02",
          barberId: SHOP_CONFIG.defaultBarberId,
          serviceId: "braiding-color",
          serviceName: "Braiding / Hair Coloring",
          bookingDate: d1,
          startSlot: "13:45",
          occupiedSlots: ["13:45", "14:30"],
          durationMinutes: 90,
          amountInr: 800,
          customerName: "Nangsan Lyngdoh",
          whatsappNumber: "9863044556",
          styleNote: "Two-strand twists",
          homeAddress: "",
          referencePhotos: [],
          status: "confirmed",
          expiresAt: farFuture,
          razorpayOrderId: "order_demo_002",
          razorpayPaymentId: "pay_demo_002",
          createdAt: nowIso,
        },
        {
          id: "seed-3",
          referenceCode: "BMT-DEMO03",
          barberId: SHOP_CONFIG.defaultBarberId,
          serviceId: "wedding-home",
          serviceName: "Wedding Prep / Home Booking",
          bookingDate: d2,
          startSlot: "11:30",
          occupiedSlots: ["11:30", "12:15", "13:00"],
          durationMinutes: 135,
          amountInr: 1500,
          customerName: "Banrilang Marbaniang",
          whatsappNumber: "9863077889",
          styleNote: "Groom fade + beard sharp line",
          homeAddress: "House 14, Near Fire Brigade, Laitumkhrah, Shillong",
          referencePhotos: [],
          status: "confirmed",
          expiresAt: farFuture,
          razorpayOrderId: "order_demo_003",
          razorpayPaymentId: "pay_demo_003",
          createdAt: nowIso,
        },
      ],
      blockedSlots: [
        {
          id: "block-seed-1",
          barberId: SHOP_CONFIG.defaultBarberId,
          blockDate: d2,
          slotTime: "16:45",
          reason: "Equipment sanitization / break",
          createdAt: nowIso,
        },
      ],
    };
  }
  return globalThis.__bmtMockStore;
}

function mapSupabaseBooking(row: Record<string, unknown>): BookingRecord {
  return {
    id: String(row.id),
    referenceCode: String(row.reference_code),
    barberId: String(row.barber_id),
    serviceId: String(row.service_id),
    serviceName: String(row.service_name),
    bookingDate: String(row.booking_date),
    startSlot: String(row.start_slot),
    occupiedSlots: Array.isArray(row.occupied_slots)
      ? row.occupied_slots.map(String)
      : [],
    durationMinutes: Number(row.duration_minutes),
    amountInr: Number(row.amount_inr),
    customerName: String(row.customer_name),
    whatsappNumber: String(row.whatsapp_number),
    styleNote: String(row.style_note ?? ""),
    homeAddress: String(row.home_address ?? ""),
    referencePhotos: Array.isArray(row.reference_photos)
      ? row.reference_photos.map(String)
      : [],
    status: row.status as BookingRecord["status"],
    expiresAt: String(row.expires_at),
    razorpayOrderId: row.razorpay_order_id ? String(row.razorpay_order_id) : null,
    razorpayPaymentId: row.razorpay_payment_id ? String(row.razorpay_payment_id) : null,
    createdAt: String(row.created_at),
  };
}

function mapSupabaseBlock(row: Record<string, unknown>): BlockedSlotRecord {
  return {
    id: String(row.id),
    barberId: String(row.barber_id),
    blockDate: String(row.block_date),
    slotTime: row.slot_time ? String(row.slot_time) : null,
    reason: String(row.reason ?? "Blocked by barber"),
    createdAt: String(row.created_at),
  };
}

export async function listBookingsAndBlocksForDate(dateStr: string): Promise<{
  bookings: BookingRecord[];
  blockedSlots: BlockedSlotRecord[];
}> {
  if (isLiveMode()) {
    const supabase = getSupabaseAdmin();
    const [{ data: bData, error: bErr }, { data: blData, error: blErr }] = await Promise.all([
      supabase
        .from("bookings")
        .select("*")
        .eq("booking_date", dateStr)
        .in("status", ["pending", "confirmed"]),
      supabase.from("blocked_slots").select("*").eq("block_date", dateStr),
    ]);
    if (bErr) throw bErr;
    if (blErr) throw blErr;
    return {
      bookings: (bData ?? []).map((r) => mapSupabaseBooking(r as Record<string, unknown>)),
      blockedSlots: (blData ?? []).map((r) => mapSupabaseBlock(r as Record<string, unknown>)),
    };
  }

  const store = getMockStore();
  return {
    bookings: store.bookings.filter((b) => b.bookingDate === dateStr),
    blockedSlots: store.blockedSlots.filter((bl) => bl.blockDate === dateStr),
  };
}

export async function listAllBookingsAndBlocks(): Promise<{
  bookings: BookingRecord[];
  blockedSlots: BlockedSlotRecord[];
}> {
  if (isLiveMode()) {
    const supabase = getSupabaseAdmin();
    const [{ data: bData, error: bErr }, { data: blData, error: blErr }] = await Promise.all([
      supabase
        .from("bookings")
        .select("*")
        .order("booking_date", { ascending: true })
        .order("start_slot", { ascending: true }),
      supabase
        .from("blocked_slots")
        .select("*")
        .order("block_date", { ascending: true }),
    ]);
    if (bErr) throw bErr;
    if (blErr) throw blErr;
    return {
      bookings: (bData ?? []).map((r) => mapSupabaseBooking(r as Record<string, unknown>)),
      blockedSlots: (blData ?? []).map((r) => mapSupabaseBlock(r as Record<string, unknown>)),
    };
  }

  const store = getMockStore();
  const bookings = [...store.bookings].sort((a, b) =>
    `${a.bookingDate} ${a.startSlot}`.localeCompare(`${b.bookingDate} ${b.startSlot}`)
  );
  const blockedSlots = [...store.blockedSlots].sort((a, b) =>
    `${a.blockDate} ${a.slotTime ?? "00:00"}`.localeCompare(`${b.blockDate} ${b.slotTime ?? "00:00"}`)
  );
  return { bookings, blockedSlots };
}

export async function createBookingHold(input: {
  serviceId: string;
  bookingDate: string;
  startSlot: string;
  customerName: string;
  whatsappNumber: string;
  styleNote: string;
  homeAddress: string;
  referencePhotos?: string[];
}): Promise<BookingRecord> {
  const service = getServiceById(input.serviceId);
  if (!service) {
    throw new Error("INVALID_SERVICE");
  }

  const occupiedSlots = getOccupiedSlotsForStart(input.startSlot, service.slotsRequired);
  if (!occupiedSlots) {
    throw new Error("INSUFFICIENT_WINDOW");
  }

  if (getDayOfWeekFromDateStr(input.bookingDate) === 0) {
    throw new Error("SHOP_CLOSED_SUNDAY");
  }

  const referenceCode = generateReferenceCode();

  if (isLiveMode()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("create_booking_hold", {
      p_reference_code: referenceCode,
      p_service_id: service.id,
      p_service_name: service.name,
      p_booking_date: input.bookingDate,
      p_start_slot: input.startSlot,
      p_occupied_slots: occupiedSlots,
      p_duration_minutes: service.durationMinutes,
      p_amount_inr: service.priceInr,
      p_customer_name: input.customerName,
      p_whatsapp_number: input.whatsappNumber,
      p_style_note: input.styleNote,
      p_home_address: input.homeAddress,
      p_reference_photos: (input.referencePhotos ?? []).slice(0, 3),
    });
    if (error) {
      if (error.message.includes("SLOT_CONFLICT")) throw new Error("SLOT_CONFLICT");
      if (error.message.includes("SLOT_BLOCKED")) throw new Error("SLOT_BLOCKED");
      if (error.message.includes("DEFAULT_BARBER_MISSING")) {
        throw new Error("Default barber row missing — re-run supabase/schema.sql.");
      }
      throw error;
    }
    // PostgREST returns a single composite row as an object, but normalize arrays defensively.
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error("HOLD_FAILED");
    return mapSupabaseBooking(row as Record<string, unknown>);
  }

  const store = getMockStore();
  const nowMs = Date.now();

  const isBlocked = store.blockedSlots.some(
    (bl) =>
      bl.blockDate === input.bookingDate &&
      (bl.slotTime === null || occupiedSlots.includes(bl.slotTime))
  );
  if (isBlocked) {
    throw new Error("SLOT_BLOCKED");
  }

  const hasConflict = store.bookings.some((b) => {
    if (b.bookingDate !== input.bookingDate) return false;
    if (!isBookingActive(b, nowMs)) return false;
    return b.occupiedSlots.some((s) => occupiedSlots.includes(s));
  });
  if (hasConflict) {
    throw new Error("SLOT_CONFLICT");
  }

  const booking: BookingRecord = {
    id: crypto.randomUUID(),
    referenceCode,
    barberId: SHOP_CONFIG.defaultBarberId,
    serviceId: service.id,
    serviceName: service.name,
    bookingDate: input.bookingDate,
    startSlot: input.startSlot,
    occupiedSlots,
    durationMinutes: service.durationMinutes,
    amountInr: service.priceInr,
    customerName: input.customerName,
    whatsappNumber: input.whatsappNumber,
    styleNote: input.styleNote,
    homeAddress: input.homeAddress,
    referencePhotos: (input.referencePhotos ?? []).slice(0, 3),
    status: "pending",
    expiresAt: new Date(nowMs + SHOP_CONFIG.holdDurationSeconds * 1000).toISOString(),
    razorpayOrderId: null,
    razorpayPaymentId: null,
    createdAt: new Date(nowMs).toISOString(),
  };

  store.bookings.push(booking);
  return booking;
}

export async function getBookingById(id: string): Promise<BookingRecord | null> {
  if (isLiveMode()) {
    if (!UUID_RE.test(id)) return null;
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapSupabaseBooking(data as Record<string, unknown>) : null;
  }

  const store = getMockStore();
  return store.bookings.find((b) => b.id === id) ?? null;
}

export async function attachRazorpayOrderId(
  bookingId: string,
  orderId: string
): Promise<BookingRecord> {
  if (isLiveMode()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("bookings")
      .update({ razorpay_order_id: orderId, updated_at: new Date().toISOString() })
      .eq("id", bookingId)
      .select("*")
      .single();
    if (error) throw error;
    return mapSupabaseBooking(data as Record<string, unknown>);
  }

  const store = getMockStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  if (!booking) throw new Error("NOT_FOUND");
  booking.razorpayOrderId = orderId;
  return booking;
}

export async function confirmBooking(
  bookingId: string,
  razorpayOrderId: string,
  razorpayPaymentId: string
): Promise<BookingRecord> {
  if (isLiveMode()) {
    const supabase = getSupabaseAdmin();
    const { data: current, error: currentErr } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", bookingId)
      .maybeSingle();
    if (currentErr) throw currentErr;
    if (!current) throw new Error("NOT_FOUND");
    if (current.status === "confirmed") {
      return mapSupabaseBooking(current as Record<string, unknown>);
    }

    const { data, error } = await supabase
      .from("bookings")
      .update({
        status: "confirmed",
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", bookingId)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("HOLD_EXPIRED");
    return mapSupabaseBooking(data as Record<string, unknown>);
  }

  const store = getMockStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  if (!booking) throw new Error("NOT_FOUND");
  if (booking.status === "confirmed") return booking;
  if (booking.status !== "pending" || new Date(booking.expiresAt).getTime() <= Date.now()) {
    booking.status = "expired";
    throw new Error("HOLD_EXPIRED");
  }
  booking.status = "confirmed";
  booking.razorpayOrderId = razorpayOrderId;
  booking.razorpayPaymentId = razorpayPaymentId;
  return booking;
}

export async function releaseBookingHold(bookingId: string): Promise<boolean> {
  if (isLiveMode()) {
    if (!UUID_RE.test(bookingId)) return false;
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("bookings")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", bookingId)
      .eq("status", "pending")
      .select("id");
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  }

  const store = getMockStore();
  const booking = store.bookings.find((b) => b.id === bookingId);
  if (!booking || booking.status !== "pending") return false;
  booking.status = "cancelled";
  return true;
}

export async function addBlockedSlot(input: {
  blockDate: string;
  slotTime: string | null;
  reason: string;
}): Promise<BlockedSlotRecord> {
  if (isLiveMode()) {
    const supabase = getSupabaseAdmin();
    const { data: barber, error: barberErr } = await supabase
      .from("barbers")
      .select("id")
      .eq("slug", SHOP_CONFIG.defaultBarberId)
      .maybeSingle();
    if (barberErr) throw barberErr;
    if (!barber) {
      throw new Error("Default barber row missing — re-run supabase/schema.sql.");
    }

    // Same dedupe behaviour as the local store: return the existing block if present.
    const findExisting = async () => {
      let query = supabase
        .from("blocked_slots")
        .select("*")
        .eq("barber_id", barber.id)
        .eq("block_date", input.blockDate);
      query = input.slotTime === null ? query.is("slot_time", null) : query.eq("slot_time", input.slotTime);
      const { data: existing, error: existingErr } = await query.maybeSingle();
      if (existingErr) throw existingErr;
      return existing ? mapSupabaseBlock(existing as Record<string, unknown>) : null;
    };

    const existing = await findExisting();
    if (existing) return existing;

    const { data, error } = await supabase
      .from("blocked_slots")
      .insert({
        barber_id: barber.id,
        block_date: input.blockDate,
        slot_time: input.slotTime,
        reason: input.reason,
      })
      .select("*")
      .single();
    if (error) {
      // 23505 = unique_violation from the (barber, date, slot) index — a concurrent tap won the race.
      if (error.code === "23505") {
        const raced = await findExisting();
        if (raced) return raced;
      }
      throw error;
    }
    return mapSupabaseBlock(data as Record<string, unknown>);
  }

  const store = getMockStore();
  const exists = store.blockedSlots.find(
    (b) => b.blockDate === input.blockDate && b.slotTime === input.slotTime
  );
  if (exists) return exists;

  const record: BlockedSlotRecord = {
    id: crypto.randomUUID(),
    barberId: SHOP_CONFIG.defaultBarberId,
    blockDate: input.blockDate,
    slotTime: input.slotTime,
    reason: input.reason,
    createdAt: new Date().toISOString(),
  };
  store.blockedSlots.push(record);
  return record;
}

export async function removeBlockedSlot(blockId: string): Promise<boolean> {
  if (isLiveMode()) {
    if (!UUID_RE.test(blockId)) return false;
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("blocked_slots")
      .delete()
      .eq("id", blockId)
      .select("id");
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  }

  const store = getMockStore();
  const idx = store.blockedSlots.findIndex((b) => b.id === blockId);
  if (idx === -1) return false;
  store.blockedSlots.splice(idx, 1);
  return true;
}
