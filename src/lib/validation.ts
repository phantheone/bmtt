import { z } from "zod";
import { BASE_SLOTS, getServiceById } from "./config";

export const createHoldSchema = z
  .object({
    serviceId: z.string().min(1, "Please select a service"),
    bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid booking date"),
    startSlot: z.string().refine((s) => BASE_SLOTS.includes(s), "Invalid time slot"),
    customerName: z.string().trim().min(2, "Enter your full name").max(80),
    whatsappNumber: z
      .string()
      .transform((val) => val.replace(/\D/g, ""))
      .refine((digits) => /^\d{10}$/.test(digits), "Enter a valid 10-digit WhatsApp number"),
    styleNote: z.string().trim().max(240).optional().default(""),
    homeAddress: z.string().trim().max(300).optional().default(""),
    referencePhotos: z
      .array(
        z
          .string()
          .max(1_200_000, "Each photo must be under ~900KB after compression")
          .refine(
            (val) =>
              val.startsWith("data:image/jpeg;base64,") ||
              val.startsWith("data:image/png;base64,") ||
              val.startsWith("data:image/webp;base64,") ||
              val.startsWith("https://"),
            "Only JPEG, PNG, or WebP images are supported"
          )
      )
      .max(3, "You can upload a maximum of 3 reference photos")
      .optional()
      .default([]),
  })
  .superRefine((data, ctx) => {
    const service = getServiceById(data.serviceId);
    if (!service) {
      ctx.addIssue({
        code: "custom",
        path: ["serviceId"],
        message: "Selected service does not exist",
      });
      return;
    }
    if (service.requiresHomeAddress && data.homeAddress.trim().length < 10) {
      ctx.addIssue({
        code: "custom",
        path: ["homeAddress"],
        message: "Please enter a full Shillong home visit address (at least 10 characters)",
      });
    }
  });

export const adminBlockSchema = z.object({
  blockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
  slotTime: z
    .string()
    .nullable()
    .optional()
    .refine(
      (val) => val === null || val === undefined || BASE_SLOTS.includes(val),
      "Invalid slot time"
    ),
  reason: z.string().trim().min(2).max(120).optional().default("Blocked by barber"),
});
