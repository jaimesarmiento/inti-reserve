import { z } from "zod";
import { BOOKING_STATUSES } from "./types";

/** Celular peruano: 9 dígitos empezando en 9, con o sin +51. Normaliza a E.164. */
export const peruMobileSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .refine((v) => /^(\+?51)?9\d{8}$/.test(v), "Ingresa un celular válido (9 dígitos, empieza con 9)")
  .transform((v) => `+51${v.slice(-9)}`);

/**
 * Direcciones que usa la propia app (`/panel`, `/entrar`…). La página pública
 * de un negocio vive en `/:slug`, así que un negocio no puede tomarlas.
 */
export const RESERVED_SLUGS = [
  "alta",
  "api",
  "app",
  "admin",
  "assets",
  "ayuda",
  "demo",
  "entrar",
  "inti",
  "panel",
  "registro",
  "salir",
] as const;

export const slugSchema = z
  .string()
  .min(3, "Mínimo 3 caracteres")
  .max(60, "Máximo 60 caracteres")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Solo minúsculas, números y guiones")
  .refine((s) => !(RESERVED_SLUGS as readonly string[]).includes(s), "Esa dirección está reservada");

/** "Barbería El Estilo" → "barberia-el-estilo" (para proponer la dirección del enlace). */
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
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;
export type CreateBookingData = z.output<typeof createBookingSchema>;

export const availabilityQuerySchema = z.object({
  serviceId: z.string().min(1),
  staffId: z.string().min(1).optional(),
  date: localDateSchema,
});

/** Cambios de estado de una cita desde el panel (atendida, no asistió, cancelada, adelanto recibido). */
export const updateBookingSchema = z
  .object({
    status: z.enum(BOOKING_STATUSES).optional(),
    depositPaid: z.boolean().optional(),
  })
  .refine((v) => v.status !== undefined || v.depositPaid !== undefined, "Indica qué cambiar");
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;

export const rescheduleSchema = z.object({
  staffId: z.string().min(1),
  startsAt: z.iso.datetime(),
});

/** Rango de días locales [from, to] para listar la agenda (máximo 62 días). */
export const dateRangeQuerySchema = z
  .object({ from: localDateSchema, to: localDateSchema })
  .refine((r) => r.from <= r.to, "El rango está invertido")
  .refine((r) => (Date.parse(r.to) - Date.parse(r.from)) / 86_400_000 <= 62, "Máximo 62 días por consulta");
