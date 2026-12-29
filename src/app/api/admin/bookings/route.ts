import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getIntegrationStatus, isLiveMode } from "@/lib/config";
import { listAllBookingsAndBlocks } from "@/lib/store";
import { getISTNow } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { bookings, blockedSlots } = await listAllBookingsAndBlocks();
    return NextResponse.json({
      mode: isLiveMode() ? "live" : "demo",
      integrations: getIntegrationStatus(),
      todayIST: getISTNow().dateStr,
      bookings,
      blockedSlots,
    });
  } catch (error) {
    console.error("GET /api/admin/bookings error:", error);
    return NextResponse.json({ error: "Failed to load dashboard data" }, { status: 500 });
  }
}
