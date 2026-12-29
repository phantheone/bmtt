import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRazorpayMode, isRazorpayLiveConfigured } from "@/lib/config";
import { getRazorpayClient } from "@/lib/razorpay";
import { attachRazorpayOrderId, getBookingById } from "@/lib/store";

export const dynamic = "force-dynamic";

const orderSchema = z.object({
  bookingId: z.string().min(1),
  checkoutMode: z.enum(["razorpay", "simulated"]).optional().default("razorpay"),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = orderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid bookingId" }, { status: 400 });
    }

    const booking = await getBookingById(parsed.data.bookingId);
    if (!booking) {
      return NextResponse.json({ error: "Booking hold not found" }, { status: 404 });
    }
    if (booking.status !== "pending") {
      return NextResponse.json(
        { error: "This booking is no longer pending payment." },
        { status: 409 }
      );
    }
    if (new Date(booking.expiresAt).getTime() <= Date.now()) {
      return NextResponse.json(
        { error: "Your 5-minute slot hold expired. Please select a slot again." },
        { status: 410 }
      );
    }

    const amountPaise = booking.amountInr * 100;

    const demoCheckoutRequested =
      parsed.data.checkoutMode === "simulated" && process.env.NEXT_PUBLIC_APP_MODE !== "live";

    if (!isRazorpayLiveConfigured() || demoCheckoutRequested) {
      const simulatedOrderId = `order_sim_${crypto.randomBytes(6).toString("hex")}`;
      await attachRazorpayOrderId(booking.id, simulatedOrderId);
      return NextResponse.json({
        mode: "simulated",
        gateway: "demo",
        orderId: simulatedOrderId,
        amount: amountPaise,
        currency: "INR",
        keyId: null,
        referenceCode: booking.referenceCode,
        demoAvailable: process.env.NEXT_PUBLIC_APP_MODE !== "live",
      });
    }

    const razorpay = getRazorpayClient();
    const order = await razorpay.orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt: booking.referenceCode,
      notes: {
        booking_id: booking.id,
        service_id: booking.serviceId,
        booking_date: booking.bookingDate,
        start_slot: booking.startSlot,
        customer_name: booking.customerName,
      },
    });

    await attachRazorpayOrderId(booking.id, order.id);

    return NextResponse.json({
      mode: "razorpay",
      gateway: getRazorpayMode(),
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      referenceCode: booking.referenceCode,
      demoAvailable: process.env.NEXT_PUBLIC_APP_MODE !== "live",
    });
  } catch (error) {
    console.error("POST /api/razorpay/order error:", error);
    const description =
      typeof error === "object" &&
      error !== null &&
      "error" in error &&
      typeof (error as { error?: unknown }).error === "object" &&
      (error as { error?: { description?: unknown } }).error?.description
        ? String((error as { error: { description: unknown } }).error.description)
        : null;
    return NextResponse.json(
      {
        error: description
          ? `Razorpay could not create the order: ${description}`
          : "Could not initialize payment order. Please try again.",
      },
      { status: 500 }
    );
  }
}
