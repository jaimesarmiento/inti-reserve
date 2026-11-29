import { z } from "zod";
import { BOOKING_STATUSES } from "./types";

/** Peruvian mobile: 9 digits starting with 9, with or without +51. Normalized to E.164. */
export const peruMobileSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .refine((v) => /^(\+?51)?9\d{8}$/.test(v), "Ingresa un celular válido (9 dígitos, empieza con 9)")
  .transform((v) => `+51${v.slice(-9)}`);

/**
 * Paths used by the app itself (`/panel`, `/entrar`…). A business's public
 * page lives at `/:slug`, so a business cannot take them.
 */
export const RESERVED_SLUGS = [
  "alta",
  "api",
  "app",
  "admin",
  "assets",
  "ayuda",
  "cita",
  "demo",
  "entrar",
  "inti",
  "invitacion",
  "nueva-clave",
  "panel",
  "privacidad",
  "recuperar",
  "registro",
  "salir",
] as const;

export const slugSchema = z
  .string()
  .min(3, "Mínimo 3 caracteres")
  .max(60, "Máximo 60 caracteres")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Solo minúsculas, números y guiones")
  .refine((s) => !(RESERVED_SLUGS as readonly string[]).includes(s), "Esa dirección está reservada");

/** "Barbería El Estilo" → "barberia-el-estilo" (to suggest the public link's slug). */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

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
  /** Panel only: skip the deposit for a trusted customer. Ignored on the public page. */
  waiveDeposit: z.boolean().optional(),
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;
export type CreateBookingData = z.output<typeof createBookingSchema>;

/** A customer's choice about reminders and visit invitations. */
export const consentSchema = z.object({ marketingConsent: z.boolean() });

/** "Atender ahora": a customer who came in without a booking, served right away. */
export const walkInSchema = z.object({
  serviceId: z.string().min(1),
  staffId: z.string().min(1),
  /** Optional: without a phone, only kept as a note on the booking. */
  name: z.string().trim().max(80).optional(),
  phone: peruMobileSchema.optional(),
  marketingConsent: z.boolean().default(false),
});
export type WalkInInput = z.input<typeof walkInSchema>;
export type WalkInData = z.output<typeof walkInSchema>;

/** Name of the shared customer for walk-ins who leave no phone. */
export const ANONYMOUS_CUSTOMER_NAME = "Cliente de paso";

export const availabilityQuerySchema = z.object({
  serviceId: z.string().min(1),
  staffId: z.string().min(1).optional(),
  date: localDateSchema,
});

/** Booking changes from the panel (completed, no-show, cancelled, deposit received, reminder sent). */
export const updateBookingSchema = z
  .object({
    status: z.enum(BOOKING_STATUSES).optional(),
    depositPaid: z.boolean().optional(),
    reminded: z.boolean().optional(),
  })
  .refine(
    (v) => v.status !== undefined || v.depositPaid !== undefined || v.reminded !== undefined,
    "Indica qué cambiar",
  );
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;

export const rescheduleSchema = z.object({
  staffId: z.string().min(1),
  startsAt: z.iso.datetime(),
});

/** Range of local days [from, to] to list the agenda (62 days max). */
export const dateRangeQuerySchema = z
  .object({ from: localDateSchema, to: localDateSchema })
  .refine((r) => r.from <= r.to, "El rango está invertido")
  .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 <= 62, "Máximo 62 días por consulta");
