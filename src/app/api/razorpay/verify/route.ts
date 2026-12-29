import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isRazorpayLiveConfigured } from "@/lib/config";
import { verifyRazorpaySignature } from "@/lib/razorpay";
import { confirmBooking, getBookingById } from "@/lib/store";

export const dynamic = "force-dynamic";

const verifySchema = z.object({
  bookingId: z.string().min(1),
  razorpayOrderId: z.string().min(1),
  razorpayPaymentId: z.string().min(1).optional(),
  razorpaySignature: z.string().optional(),
  simulated: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid verification payload" }, { status: 400 });
    }

    const { bookingId, razorpayOrderId, razorpayPaymentId, razorpaySignature, simulated } =
      parsed.data;

    const existing = await getBookingById(bookingId);
    if (!existing) {
      return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    }

    // Idempotent retry: if the booking is already confirmed, return it instead of failing.
    if (existing.status === "confirmed") {
      return NextResponse.json({
        verified: true,
        mode: existing.razorpayPaymentId?.startsWith("pay_sim_") ? "simulated" : "razorpay",
        booking: existing,
      });
    }

    if (existing.status !== "pending") {
      return NextResponse.json(
        { error: "This booking is no longer awaiting payment. Please pick a slot again." },
        { status: 409 }
      );
    }

    // The order must belong to the booking hold we issued it for.
    if (existing.razorpayOrderId && existing.razorpayOrderId !== razorpayOrderId) {
      return NextResponse.json(
        { error: "Payment order does not match this booking." },
        { status: 400 }
      );
    }

    const razorpayConfigured = isRazorpayLiveConfigured();

    if (simulated) {
      if (process.env.NEXT_PUBLIC_APP_MODE === "live") {
        return NextResponse.json(
          { error: "Demo confirmation is disabled in live mode." },
          { status: 403 }
        );
      }
      if (!razorpayOrderId.startsWith("order_sim_")) {
        return NextResponse.json({ error: "Invalid simulated order reference." }, { status: 400 });
      }
      const simPaymentId =
        razorpayPaymentId || `pay_sim_${crypto.randomBytes(6).toString("hex")}`;
      const confirmed = await confirmBooking(bookingId, razorpayOrderId, simPaymentId);
      return NextResponse.json({ verified: true, mode: "simulated", booking: confirmed });
    }

    if (!razorpayConfigured) {
      // Demo gateway: the order route issued an order_sim_* id, so confirm it locally.
      if (!razorpayOrderId.startsWith("order_sim_")) {
        return NextResponse.json({ error: "Invalid payment order." }, { status: 400 });
      }
      const simPaymentId =
        razorpayPaymentId || `pay_sim_${crypto.randomBytes(6).toString("hex")}`;
      const confirmed = await confirmBooking(bookingId, razorpayOrderId, simPaymentId);
      return NextResponse.json({ verified: true, mode: "simulated", booking: confirmed });
    }

    if (!razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        { error: "Missing Razorpay payment ID or signature" },
        { status: 400 }
      );
    }

    const valid = verifyRazorpaySignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
    });

    if (!valid) {
      return NextResponse.json(
        { error: "Invalid payment signature. Booking not confirmed." },
        { status: 400 }
      );
    }

    const confirmed = await confirmBooking(bookingId, razorpayOrderId, razorpayPaymentId);
    return NextResponse.json({ verified: true, mode: "razorpay", booking: confirmed });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    if (message === "HOLD_EXPIRED") {
      return NextResponse.json(
        { error: "Your 5-minute hold expired before payment completed." },
        { status: 410 }
      );
    }
    console.error("POST /api/razorpay/verify error:", error);
    return NextResponse.json(
      { error: "Payment verification failed." },
      { status: 500 }
    );
  }
}
