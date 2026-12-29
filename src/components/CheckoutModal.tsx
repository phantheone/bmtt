"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Clock,
  CreditCard,
  Home,
  ImagePlus,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import { SHOP_CONFIG } from "@/lib/config";
import { formatINR, formatReadableDate, formatSlotEndLabel, formatSlotLabel } from "@/lib/time";
import type { BookingRecord, ServiceItem } from "@/lib/types";

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

interface CheckoutModalProps {
  service: ServiceItem;
  selectedDate: string;
  selectedSlot: string;
  onClose: () => void;
  onConfirmed: (booking: BookingRecord, simulated: boolean) => void;
  onSlotConflict: () => void;
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-bmt-razorpay="checkout"]'
    );
    if (existing) {
      const timeout = window.setTimeout(() => resolve(Boolean(window.Razorpay)), 12_000);
      existing.addEventListener(
        "load",
        () => {
          window.clearTimeout(timeout);
          resolve(Boolean(window.Razorpay));
        },
        { once: true }
      );
      existing.addEventListener(
        "error",
        () => {
          window.clearTimeout(timeout);
          resolve(false);
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.bmtRazorpay = "checkout";
    const timeout = window.setTimeout(() => {
      script.remove();
      resolve(Boolean(window.Razorpay));
    }, 12_000);
    script.onload = () => {
      window.clearTimeout(timeout);
      resolve(Boolean(window.Razorpay));
    };
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function formatCountdown(secondsLeft: number): string {
  const safe = Math.max(0, secondsLeft);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function compressImageToDataUrl(file: File, maxDim = 900, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or corrupted image."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Could not process image."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function CheckoutModal({
  service,
  selectedDate,
  selectedSlot,
  onClose,
  onConfirmed,
  onSlotConflict,
}: CheckoutModalProps) {
  const [step, setStep] = useState<"details" | "payment">("details");
  const [customerName, setCustomerName] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [styleNote, setStyleNote] = useState("");
  const [homeAddress, setHomeAddress] = useState("");
  const [referencePhotos, setReferencePhotos] = useState<string[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [heldBooking, setHeldBooking] = useState<BookingRecord | null>(null);
  const [orderInfo, setOrderInfo] = useState<{
    mode: "simulated" | "razorpay";
    gateway?: string;
    orderId: string;
    amount: number;
    currency: string;
    keyId: string | null;
    demoAvailable?: boolean;
  } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number>(SHOP_CONFIG.holdDurationSeconds);

  useEffect(() => {
    if (!heldBooking) return;
    const expiryMs = new Date(heldBooking.expiresAt).getTime();
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((expiryMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        setError("Your 5-minute slot hold expired. Please select your slot again.");
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [heldBooking]);

  async function releaseHoldIfAny() {
    if (heldBooking && heldBooking.status === "pending") {
      try {
        await fetch(`/api/bookings/${heldBooking.id}`, { method: "DELETE" });
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  async function handleCancel() {
    await releaseHoldIfAny();
    onSlotConflict();
    onClose();
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setError(null);
    const remainingSlots = 3 - referencePhotos.length;
    if (remainingSlots <= 0) {
      setError("You can attach up to 3 reference photos.");
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setError(
        `Only the first ${remainingSlots} photo${remainingSlots === 1 ? "" : "s"} added (max 3 total).`
      );
    }

    setPhotoBusy(true);
    try {
      const processed: string[] = [];
      for (const file of toProcess) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          setError("Please upload JPEG, PNG, or WebP images only.");
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          setError("Each image must be smaller than 10MB.");
          continue;
        }
        const dataUrl = await compressImageToDataUrl(file);
        processed.push(dataUrl);
      }
      if (processed.length > 0) {
        setReferencePhotos((prev) => [...prev, ...processed].slice(0, 3));
      }
    } catch {
      setError("Could not process one of the selected photos.");
    } finally {
      setPhotoBusy(false);
    }
  }

  function removePhoto(index: number) {
    setReferencePhotos((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleCreateHoldAndOrder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const digits = whatsappNumber.replace(/\D/g, "");
    if (customerName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (digits.length !== 10) {
      setError("Please enter a valid 10-digit WhatsApp number.");
      return;
    }
    if (service.requiresHomeAddress && homeAddress.trim().length < 10) {
      setError("Please provide a full Shillong home visit address.");
      return;
    }

    setSubmitting(true);
    try {
      const holdRes = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: service.id,
          bookingDate: selectedDate,
          startSlot: selectedSlot,
          customerName: customerName.trim(),
          whatsappNumber: digits,
          styleNote: styleNote.trim(),
          homeAddress: service.requiresHomeAddress ? homeAddress.trim() : "",
          referencePhotos,
        }),
      });
      const holdData = await holdRes.json();
      if (!holdRes.ok) {
        if (holdRes.status === 409) {
          onSlotConflict();
        }
        setError(holdData.error ?? "Could not reserve slot.");
        setSubmitting(false);
        return;
      }

      const booking = holdData.booking as BookingRecord;
      setHeldBooking(booking);

      const orderRes = await fetch("/api/razorpay/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: booking.id }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        // Release the hold immediately instead of making the user wait 5 minutes.
        try {
          await fetch(`/api/bookings/${booking.id}`, { method: "DELETE" });
        } catch {
          // ignore
        }
        setHeldBooking(null);
        setError(orderData.error ?? "Could not create payment order.");
        setSubmitting(false);
        return;
      }

      setOrderInfo({
        mode: orderData.mode,
        gateway: orderData.gateway,
        orderId: orderData.orderId,
        amount: orderData.amount,
        currency: orderData.currency,
        keyId: orderData.keyId,
        demoAvailable: Boolean(orderData.demoAvailable),
      });
      setStep("payment");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSimulatedPay() {
    if (!heldBooking || !orderInfo) return;
    setError(null);
    setSubmitting(true);
    try {
      const verifyRes = await fetch("/api/razorpay/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: heldBooking.id,
          razorpayOrderId: orderInfo.orderId,
          simulated: true,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setError(verifyData.error ?? "Payment verification failed.");
        return;
      }
      onConfirmed(verifyData.booking as BookingRecord, true);
    } catch {
      setError("Network error while confirming booking.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRazorpayCheckout() {
    if (!heldBooking || !orderInfo) return;
    setError(null);
    setSubmitting(true);
    try {
      if (!orderInfo.keyId) {
        throw new Error(
          "Razorpay keys are missing. Add NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, then restart the server."
        );
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        throw new Error(
          "Razorpay Checkout could not load. Disable script blockers and check your internet connection."
        );
      }

      const themeColor =
        getComputedStyle(document.documentElement).getPropertyValue("--accent-primary").trim() ||
        "#ff6b3d";

      const rzp = new window.Razorpay({
        key: orderInfo.keyId,
        amount: orderInfo.amount,
        currency: orderInfo.currency,
        name: SHOP_CONFIG.brandName,
        description: `${service.name} (${formatReadableDate(selectedDate)})`,
        order_id: orderInfo.orderId,
        prefill: {
          name: heldBooking.customerName,
          contact: `+91${heldBooking.whatsappNumber}`,
        },
        theme: { color: themeColor },
        handler: async (response: RazorpaySuccessResponse) => {
          try {
            const verifyRes = await fetch("/api/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                bookingId: heldBooking.id,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              setError(verifyData.error ?? "Payment signature verification failed.");
              setSubmitting(false);
              return;
            }
            onConfirmed(verifyData.booking as BookingRecord, false);
          } catch {
            setError("Could not verify payment. Please contact the barber with your Ref ID.");
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
          },
        },
      });
      rzp.open();
    } catch (checkoutError) {
      setError(
        checkoutError instanceof Error
          ? checkoutError.message
          : "Could not open Razorpay Checkout. Please try again."
      );
      setSubmitting(false);
    }
  }

  async function handleDemoConfirmation() {
    if (!heldBooking || !orderInfo || !orderInfo.demoAvailable) return;
    setError(null);
    setSubmitting(true);
    try {
      const orderRes = await fetch("/api/razorpay/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: heldBooking.id, checkoutMode: "simulated" }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        setError(orderData.error ?? "Could not start demo confirmation.");
        return;
      }

      const verifyRes = await fetch("/api/razorpay/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingId: heldBooking.id,
          razorpayOrderId: orderData.orderId,
          simulated: true,
        }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        setError(verifyData.error ?? "Demo confirmation failed.");
        return;
      }
      onConfirmed(verifyData.booking as BookingRecord, true);
    } catch {
      setError("Network error while confirming the demo booking.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--overlay)] p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="bmt-scroll max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xl sm:rounded-3xl sm:p-7">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-primary)]">
              {step === "details" ? "Step 1 of 2 • Confirm Details" : "Step 2 of 2 • Slot Held"}
            </p>
            <h3 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">
              {service.name}
            </h3>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {formatReadableDate(selectedDate)} • {formatSlotLabel(selectedSlot)} –{" "}
              {formatSlotEndLabel(selectedSlot, service.durationMinutes)} IST
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close checkout"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-3 text-sm text-[var(--danger)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {step === "details" ? (
          <form onSubmit={handleCreateHoldAndOrder} className="mt-5 space-y-5">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="customer-name">
                Full Name <span className="text-[var(--accent-primary)]">*</span>
              </label>
              <input
                id="customer-name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Banrilang Lyngdoh"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[var(--text-primary)]" htmlFor="whatsapp">
                WhatsApp Number (10 digits) <span className="text-[var(--accent-primary)]">*</span>
              </label>
              <div className="flex overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] focus-within:border-[var(--accent-primary)]">
                <span className="flex items-center border-r border-[var(--border-subtle)] px-3 font-mono text-sm text-[var(--text-muted)]">
                  +91
                </span>
                <input
                  id="whatsapp"
                  type="tel"
                  inputMode="numeric"
                  required
                  maxLength={10}
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value.replace(/\D/g, ""))}
                  placeholder="98630XXXXX"
                  className="w-full bg-transparent px-3 py-3 font-mono text-base text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none"
                />
              </div>
            </div>

            {service.requiresHomeAddress && (
              <div className="space-y-1.5">
                <label
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]"
                  htmlFor="home-address"
                >
                  <Home className="h-4 w-4 text-[var(--accent-primary)]" />
                  Shillong Home Visit Address <span className="text-[var(--accent-primary)]">*</span>
                </label>
                <textarea
                  id="home-address"
                  required
                  rows={2}
                  value={homeAddress}
                  onChange={(e) => setHomeAddress(e.target.value)}
                  placeholder="House no., landmark, locality in Shillong..."
                  className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[var(--text-muted)]" htmlFor="style-note">
                Style Note (optional)
              </label>
              <input
                id="style-note"
                type="text"
                value={styleNote}
                onChange={(e) => setStyleNote(e.target.value)}
                placeholder="e.g. Low burst fade, keep length on top"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-3.5 py-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </div>

            {/* Haircut Reference Photos (Max 3) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[var(--text-muted)]">
                  Reference Haircut Photos (optional)
                </span>
                <span className="font-mono text-sm text-[var(--text-faint)]">
                  {referencePhotos.length}/3
                </span>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handlePhotoUpload}
                className="hidden"
              />

              <div className="grid grid-cols-3 gap-2">
                {referencePhotos.map((src, idx) => (
                  <div
                    key={idx}
                    className="group relative aspect-square overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-inset)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`Reference photo ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removePhoto(idx)}
                      aria-label={`Remove reference photo ${idx + 1}`}
                      className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)]/90 text-[var(--text-primary)] transition-colors hover:border-[var(--danger-border)] hover:text-[var(--danger)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}

                {referencePhotos.length < 3 && (
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-inset)] px-2 text-center text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                  >
                    {photoBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ImagePlus className="h-4 w-4" />
                    )}
                    <span className="text-xs font-medium leading-tight">
                      {photoBusy ? "Optimizing" : "Add Photo"}
                    </span>
                  </button>
                )}
              </div>
              <p className="text-xs text-[var(--text-faint)]">
                Show the barber the exact fade, mullet, or design you want (JPEG/PNG/WebP, max 3).
              </p>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-4 py-3.5 text-sm">
              <div className="flex items-center gap-2 text-[var(--text-muted)]">
                <Lock className="h-4 w-4 text-[var(--accent-primary)]" />
                <span>Holds your slot for 5:00 mins</span>
              </div>
              <span className="font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                {formatINR(service.priceInr)}
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-3.5 text-base font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Locking your slot...
                </>
              ) : (
                <>Proceed to Pay • {formatINR(service.priceInr)}</>
              )}
            </button>

            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-[var(--text-faint)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Secure Razorpay checkout • UPI, Cards, Netbanking &amp; Wallets
            </p>
          </form>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Live 5:00 Hold Countdown */}
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-[var(--accent-primary)]" />
                <div>
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Slot Reserved For You
                  </p>
                  <p className="font-mono text-xs text-[var(--text-muted)]">
                    Ref: {heldBooking?.referenceCode}
                  </p>
                </div>
              </div>
              <div
                className={`font-mono text-2xl font-bold tabular-nums ${
                  secondsLeft < 60 ? "text-[var(--danger)]" : "text-[var(--accent-primary)]"
                }`}
              >
                {formatCountdown(secondsLeft)}
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-inset)] p-4 text-sm">
              <div className="flex justify-between gap-3 text-[var(--text-muted)]">
                <span>Customer</span>
                <span className="text-right font-medium text-[var(--text-primary)]">
                  {heldBooking?.customerName}
                </span>
              </div>
              <div className="flex justify-between gap-3 text-[var(--text-muted)]">
                <span>WhatsApp</span>
                <span className="font-mono text-[var(--text-primary)]">
                  +91 {heldBooking?.whatsappNumber}
                </span>
              </div>
              <div className="flex justify-between gap-3 border-t border-[var(--border-subtle)] pt-2.5 text-[var(--text-muted)]">
                <span>100% Upfront Total</span>
                <span className="font-mono text-lg font-bold text-[var(--text-primary)]">
                  {formatINR(service.priceInr)}
                </span>
              </div>
            </div>

            {orderInfo?.mode === "simulated" ? (
              <div className="space-y-3">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" />
                      Razorpay Test Checkout
                    </span>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider text-[var(--accent-primary)]">
                      Demo mode
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                    Razorpay integration is wired end-to-end. No real money is charged while keys
                    are missing — add <code className="text-[var(--text-primary)]">NEXT_PUBLIC_RAZORPAY_KEY_ID</code>{" "}
                    and <code className="text-[var(--text-primary)]">RAZORPAY_KEY_SECRET</code> to{" "}
                    <code className="text-[var(--text-primary)]">.env.local</code> to open the live
                    Razorpay Checkout here.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2">
                      <Smartphone className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                      UPI
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-2">
                      <CreditCard className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                      Cards / Netbanking
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting || secondsLeft === 0}
                  onClick={handleSimulatedPay}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-3.5 text-base font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-40"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Simulate Payment ({formatINR(service.priceInr)})
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" />
                      {orderInfo?.gateway === "live" ? "Razorpay Secure Checkout" : "Razorpay Test Checkout"}
                    </span>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-2.5 py-0.5 font-mono text-xs uppercase tracking-wider text-[var(--status-open)]">
                      {orderInfo?.gateway === "live" ? "Live" : "Test mode"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                    Razorpay Checkout opens in a secure window. Your slot stays held while you pay
                    {orderInfo?.gateway === "live"
                      ? "."
                      : " — use test card 4111 1111 1111 1111 or UPI success@razorpay."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={submitting || secondsLeft === 0}
                  onClick={handleRazorpayCheckout}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-primary)] px-5 py-3.5 text-base font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-40"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  Pay {formatINR(service.priceInr)} via Razorpay
                </button>
                {orderInfo?.demoAvailable && (
                  <button
                    type="button"
                    disabled={submitting || secondsLeft === 0}
                    onClick={handleDemoConfirmation}
                    className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-inset)] px-5 py-3 text-sm font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                  >
                    {submitting ? "Confirming..." : "Demo only — confirm without charging"}
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleCancel}
              className="w-full py-2 text-sm text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              Cancel &amp; release slot immediately
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
