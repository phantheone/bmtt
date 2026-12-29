import type { ServiceItem } from "./types";

export const SHOP_CONFIG = {
  brandName: "BMT Lifeprint",
  tagline: "Streetwear grooming & precision fades in the hills.",
  location: "Shillong, Meghalaya",
  address: "Police Bazar / Laitumkhrah Area, Shillong, Meghalaya 793001",
  hoursLabel: "Mon–Sat • 10:00 AM – 7:00 PM IST",
  closedDayLabel: "Closed Sundays",
  instagramHandle: "@bmt_lifeprint",
  instagramUrl: "https://www.instagram.com/bmt_lifeprint/",
  timezone: "Asia/Kolkata",
  openHour: 10,
  closeHour: 19,
  slotIntervalMinutes: 45,
  holdDurationSeconds: 300, // 5 minutes
  defaultBarberId: "bmt-lead",
  logoPath: "/images/logo.png",
  portfolio: [
    { src: "/images/work-1.jpg", label: "Textured Taper Mullet", tag: "Signature" },
    { src: "/images/work-2.jpg", label: "Ice Blue Buzz Fade", tag: "Color" },
    { src: "/images/work-3.jpg", label: "Burst Taper Fade", tag: "Clean Fade" },
    { src: "/images/work-4.jpg", label: "Lightning Freestyle", tag: "Custom" },
    { src: "/images/work-5.jpg", label: "Double-Line Mullet", tag: "Lineup" },
    { src: "/images/work-6.jpg", label: "Curly Drop Taper", tag: "Texture" },
    { src: "/images/work-7.jpg", label: "Frosted Highlights", tag: "90 Min" },
    { src: "/images/work-8.jpg", label: "Tribal Razor Art", tag: "Freestyle" },
  ],
} as const;

export const BASE_SLOTS: string[] = [
  "10:00",
  "10:45",
  "11:30",
  "12:15",
  "13:00",
  "13:45",
  "14:30",
  "15:15",
  "16:00",
  "16:45",
  "17:30",
  "18:15",
];

export const SERVICES: ServiceItem[] = [
  {
    id: "normal-haircut",
    name: "Normal Haircut / Fade",
    shortLabel: "1 slot • 45m",
    description: "Clean skin fade, taper, burst fade, or classic cut with crisp razor finish.",
    priceInr: 250,
    durationMinutes: 45,
    slotsRequired: 1,
    requiresHomeAddress: false,
  },
  {
    id: "freestyle-cut",
    name: "Haircut + Freestyle / Styling",
    shortLabel: "1 slot • 45m",
    description: "Precision cut paired with custom freestyle razor design and textured styling.",
    priceInr: 400,
    durationMinutes: 45,
    slotsRequired: 1,
    requiresHomeAddress: false,
  },
  {
    id: "braiding-color",
    name: "Braiding / Hair Coloring",
    shortLabel: "2 slots • 90m",
    description: "Cornrows, twists, or custom hair coloring session. Upfront base deposit secures 2 back-to-back slots.",
    priceInr: 800,
    durationMinutes: 90,
    slotsRequired: 2,
    requiresHomeAddress: false,
    depositNote: "Upfront base deposit",
  },
  {
    id: "wedding-home",
    name: "Wedding Prep / Home Booking",
    shortLabel: "3 slots • 135m",
    description: "Full grooming session at your location in Shillong for weddings, shoots, or events.",
    priceInr: 1500,
    durationMinutes: 135,
    slotsRequired: 3,
    requiresHomeAddress: true,
    depositNote: "Home visit in Shillong",
  },
];

export function getServiceById(id: string): ServiceItem | undefined {
  return SERVICES.find((service) => service.id === id);
}

export function isLiveMode(): boolean {
  return (
    process.env.NEXT_PUBLIC_APP_MODE === "live" &&
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

export function isRazorpayLiveConfigured(): boolean {
  return (
    Boolean(process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID) &&
    Boolean(process.env.RAZORPAY_KEY_SECRET)
  );
}

export type RazorpayMode = "live" | "test" | "demo";

export function getRazorpayMode(): RazorpayMode {
  if (!isRazorpayLiveConfigured()) return "demo";
  return (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? "").startsWith("rzp_live_")
    ? "live"
    : "test";
}

export interface IntegrationStatus {
  database: "supabase" | "local";
  razorpay: RazorpayMode;
}

export function getIntegrationStatus(): IntegrationStatus {
  return {
    database: isLiveMode() ? "supabase" : "local",
    razorpay: getRazorpayMode(),
  };
}
