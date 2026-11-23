import { z } from "zod";
import { BOOKING_STATUSES } from "./types";

/** Celular peruano: 9 dígitos empezando en 9, con o sin +51. Normaliza a E.164. */
export const peruMobileSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .refine((v) => /^(\+?51)?9\d{8}$/.test(v), "Ingresa un celular válido (9 dígitos, empieza con 9)")
  .transform((v) => `+51${v.slice(-9)}`);

export const slugSchema = z
  .string()
  .min(3)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Solo minúsculas, números y guiones");

export const localDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Formato YYYY-MM-DD");

export const createBookingSchema = z.object({
  serviceId: z.string().min(1),
  staffId: z.string().min(1),
  startsAt: z.iso.datetime(),
  customer: z.object({
    name: z.string().trim().min(2, "Ingresa tu nombre").max(80),
    phone: peruMobileSchema,
    marketingConsent: z.boolean().default(false),
  }),
  notes: z.string().trim().max(300).optional(),
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;
export type CreateBookingData = z.output<typeof createBookingSchema>;

export const availabilityQuerySchema = z.object({
  serviceId: z.string().min(1),
  staffId: z.string().min(1).optional(),
  date: localDateSchema,
});

export const updateBookingStatusSchema = z.object({
  status: z.enum(BOOKING_STATUSES),
  depositPaid: z.boolean().optional(),
});
