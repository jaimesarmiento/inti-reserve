import { z } from "zod";
import { peruMobileSchema, slugSchema } from "./schemas";
import { DEPOSIT_HOLD_OPTIONS, DEPOSIT_POLICIES } from "./deposits";
import { parseHHMM } from "./time";
import { STAFF_ROLES, type StaffRole } from "./types";

/**
 * Business configuration schemas (services, team, working hours, time off and
 * booking rules). The panel uses them to validate forms and the API validates
 * the very same input on the server. Validation messages are user-facing,
 * hence in Spanish.
 */

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "Hora inválida");

export const timeRangeSchema = z
  .object({ start: hhmm, end: hhmm })
  .refine((r) => parseHHMM(r.start) < parseHHMM(r.end), "La hora de fin debe ser posterior al inicio");

const dayRangesSchema = z.array(timeRangeSchema).superRefine((ranges, ctx) => {
  const sorted = [...ranges].sort((a, b) => parseHHMM(a.start) - parseHHMM(b.start));
  for (let i = 1; i < sorted.length; i++) {
    if (parseHHMM(sorted[i]!.start) < parseHHMM(sorted[i - 1]!.end)) {
      ctx.addIssue({ code: "custom", message: "Los tramos del mismo día no pueden superponerse" });
      return;
    }
  }
});

export const weeklyHoursSchema = z.object({
  0: dayRangesSchema,
  1: dayRangesSchema,
  2: dayRangesSchema,
  3: dayRangesSchema,
  4: dayRangesSchema,
  5: dayRangesSchema,
  6: dayRangesSchema,
});

export const serviceInputSchema = z
  .object({
    name: z.string().trim().min(2, "Ingresa un nombre").max(60),
    description: z.string().trim().max(200).optional(),
    durationMin: z
      .number()
      .int()
      .min(5, "Mínimo 5 minutos")
      .max(480, "Máximo 8 horas")
      .multipleOf(5, "Usa múltiplos de 5 minutos"),
    priceCents: z.number().int().min(0, "El precio no puede ser negativo"),
    depositCents: z.number().int().min(0),
    rebookAfterDays: z.number().int().min(1).max(365).optional(),
    active: z.boolean(),
  })
  .refine((s) => s.depositCents <= s.priceCents, {
    message: "El adelanto no puede superar el precio",
    path: ["depositCents"],
  });
export type ServiceInput = z.infer<typeof serviceInputSchema>;

export const staffInputSchema = z.object({
  name: z.string().trim().min(2, "Ingresa un nombre").max(60),
  role: z.enum(STAFF_ROLES),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Color inválido"),
  serviceIds: z.array(z.string().min(1)),
  weeklyHours: weeklyHoursSchema,
});
export type StaffInput = z.infer<typeof staffInputSchema>;

export const timeOffInputSchema = z
  .object({
    staffId: z.string().min(1),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    reason: z.string().trim().max(80).optional(),
  })
  .refine((t) => Date.parse(t.startsAt) < Date.parse(t.endsAt), {
    message: "El fin debe ser posterior al inicio",
    path: ["endsAt"],
  });
export type TimeOffInput = z.infer<typeof timeOffInputSchema>;

/** A newly registered user creates their business. */
export const onboardingSchema = z.object({
  businessName: z.string().trim().min(2, "Ingresa el nombre del negocio").max(80),
  slug: slugSchema,
  ownerName: z.string().trim().min(2, "Ingresa tu nombre").max(60),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const SLOT_STEPS = [5, 10, 15, 20, 30, 60] as const;

export const businessSettingsSchema = z.object({
  name: z.string().trim().min(2, "Ingresa el nombre del negocio").max(80),
  slug: slugSchema,
  description: z.string().trim().max(200).optional(),
  address: z.string().trim().max(120).optional(),
  phone: peruMobileSchema.optional(),
  yapeNumber: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s/g, ""))
    .refine((v) => /^9\d{8}$/.test(v), "Número de Yape inválido (9 dígitos)")
    .optional(),
  minNoticeMin: z
    .number()
    .int()
    .min(0)
    .max(7 * 24 * 60),
  maxAdvanceDays: z.number().int().min(1, "Mínimo 1 día").max(180, "Máximo 180 días"),
  slotStepMin: z.number().refine((n) => (SLOT_STEPS as readonly number[]).includes(n), "Intervalo no permitido"),
  depositPolicy: z.enum(DEPOSIT_POLICIES),
  depositHoldMin: z
    .number()
    .refine((n) => (DEPOSIT_HOLD_OPTIONS as readonly number[]).includes(n), "Plazo no permitido"),
});
export type BusinessSettingsInput = z.input<typeof businessSettingsSchema>;

/** How long an invitation link stays valid. */
export const INVITATION_TTL_DAYS = 7;

/** Activate or deactivate a staff member (deactivated: no access, no bookings, history kept). */
export const staffStatusSchema = z.object({ active: z.boolean() });

/** What an invitee sees before accepting. */
export interface InvitationPreview {
  businessName: string;
  staffName: string;
  role: StaffRole;
  expiresAt: string;
}

/** A pending invitation as listed in the panel (the token is never listed). */
export interface PendingInvitation {
  id: string;
  staffId: string;
  expiresAt: string;
  createdAt: string;
}

/** Why an invitation link can no longer be used. */
export const INVITATION_UNUSABLE = ["EXPIRED", "USED", "REVOKED"] as const;
export type InvitationUnusableReason = (typeof INVITATION_UNUSABLE)[number];
