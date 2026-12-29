import { NextRequest, NextResponse } from "next/server";
import { getIntegrationStatus, getServiceById, isLiveMode } from "@/lib/config";
import { computeSlotAvailability, groupSlotsByTimeOfDay } from "@/lib/slots";
import {
  createBookingHold,
  listAllBookingsAndBlocks,
  listBookingsAndBlocksForDate,
} from "@/lib/store";
import { getISTNow, getMonthDays, isValidDateStr } from "@/lib/time";
import { createHoldSchema } from "@/lib/validation";
import type { DayAvailabilitySummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const serviceId = searchParams.get("serviceId") ?? "normal-haircut";
    const service = getServiceById(serviceId);
    if (!service) {
      return NextResponse.json({ error: "Invalid serviceId" }, { status: 400 });
    }

    const monthParam = searchParams.get("month"); // YYYY-MM
    const dateParam = searchParams.get("date"); // YYYY-MM-DD
    const istNow = getISTNow();

    if (monthParam && /^\d{4}-\d{2}$/.test(monthParam)) {
      const [yearStr, monthStr] = monthParam.split("-");
      const year = Number(yearStr);
      const monthIndex0 = Number(monthStr) - 1;
      const days = getMonthDays(year, monthIndex0);
      const { bookings, blockedSlots } = await listAllBookingsAndBlocks();

      const summaries: DayAvailabilitySummary[] = days.map((day) => {
        const isSunday = day.dayOfWeek === 0;
        const isPast = day.dateStr < istNow.dateStr;
        const isFullDayBlocked = blockedSlots.some(
          (b) => b.blockDate === day.dateStr && b.slotTime === null
        );
        const slotList = computeSlotAvailability({
          dateStr: day.dateStr,
          service,
          bookings,
          blockedSlots,
        });
        return {
          date: day.dateStr,
          dayOfWeek: day.dayOfWeek,
          isSunday,
          isPast,
          isFullDayBlocked,
          availableCount: slotList.filter((s) => s.available).length,
        };
      });

      return NextResponse.json({
        mode: isLiveMode() ? "live" : "demo",
        integrations: getIntegrationStatus(),
        month: monthParam,
        todayIST: istNow.dateStr,
        days: summaries,
      });
    }

    const targetDate = dateParam && isValidDateStr(dateParam) ? dateParam : istNow.dateStr;
    const { bookings, blockedSlots } = await listBookingsAndBlocksForDate(targetDate);
    const slots = computeSlotAvailability({
      dateStr: targetDate,
      service,
      bookings,
      blockedSlots,
    });

    return NextResponse.json({
      mode: isLiveMode() ? "live" : "demo",
      integrations: getIntegrationStatus(),
      date: targetDate,
      todayIST: istNow.dateStr,
      service,
      slots,
      grouped: groupSlotsByTimeOfDay(slots),
      fullDayBlocked: blockedSlots.some(
        (b) => b.blockDate === targetDate && b.slotTime === null
      ),
    });
  } catch (error) {
    console.error("GET /api/bookings error:", error);
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        {
          error:
            "Supabase is in live mode but the tables are missing. Run supabase/schema.sql in the Supabase SQL Editor, then reload.",
          code: "SCHEMA_MISSING",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Unable to load availability right now." },
      { status: 500 }
    );
  }
}

function isMissingSchemaError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    /schema cache|relation .* does not exist|could not find the table/i.test(message)
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createHoldSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Please check your booking details.",
          issues: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const booking = await createBookingHold(parsed.data);

    return NextResponse.json(
      {
        mode: isLiveMode() ? "live" : "demo",
        booking,
      },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    if (message === "SLOT_CONFLICT") {
      return NextResponse.json(
        { error: "That time slot was just reserved by someone else. Please pick another slot." },
        { status: 409 }
      );
    }
    if (message === "SLOT_BLOCKED") {
      return NextResponse.json(
        { error: "That slot is blocked by the barber. Please pick another slot." },
        { status: 409 }
      );
    }
    if (message === "SHOP_CLOSED_SUNDAY") {
      return NextResponse.json(
        { error: "BMT Lifeprint is closed on Sundays. Please pick Mon–Sat." },
        { status: 400 }
      );
    }
    if (message === "INSUFFICIENT_WINDOW") {
      return NextResponse.json(
        { error: "Not enough consecutive slots before 7:00 PM closing for this service." },
        { status: 400 }
      );
    }
    console.error("POST /api/bookings error:", error);
    if (isMissingSchemaError(error)) {
      return NextResponse.json(
        {
          error:
            "Supabase is in live mode but the tables are missing. Run supabase/schema.sql in the Supabase SQL Editor, then reload.",
          code: "SCHEMA_MISSING",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Could not hold this slot. Please try again." },
      { status: 500 }
    );
  }
}
