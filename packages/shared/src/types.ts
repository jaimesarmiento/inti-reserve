/**
 * Modelo de dominio compartido entre la API y el frontend.
 * Los instantes se representan como strings ISO 8601 en UTC.
 * Las horas "de pared" (09:00) se interpretan en la zona horaria del negocio.
 */

export const BOOKING_STATUSES = [
  "pending_deposit", // reservada, esperando adelanto (Yape manual)
  "confirmed",
  "cancelled",
  "completed", // el cliente asistió
  "no_show", // el cliente no se presentó
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Estados que ocupan el horario del profesional. */
export const BLOCKING_STATUSES: readonly BookingStatus[] = ["pending_deposit", "confirmed", "completed"];

export const STAFF_ROLES = ["owner", "admin", "staff"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export interface Business {
  id: string;
  slug: string;
  name: string;
  description?: string;
  address?: string;
  phone?: string;
  timeZone: string; // p. ej. "America/Lima"
  /** Anticipación mínima para reservar, en minutos. */
  minNoticeMin: number;
  /** Hasta cuántos días en el futuro se puede reservar. */
  maxAdvanceDays: number;
  /** Granularidad de los horarios ofrecidos, en minutos. */
  slotStepMin: number;
  yapeNumber?: string;
}

export interface Service {
  id: string;
  name: string;
  description?: string;
  durationMin: number;
  priceCents: number;
  /** Adelanto requerido (0 = sin adelanto). */
  depositCents: number;
  /** Días recomendados hasta la próxima visita (para "volver a reservar"). */
  rebookAfterDays?: number;
  active: boolean;
}

export interface TimeRange {
  /** "HH:MM" en hora local del negocio. */
  start: string;
  end: string;
}

/** Índice 0 = domingo … 6 = sábado (igual que Date#getDay). */
export type WeeklyHours = Record<0 | 1 | 2 | 3 | 4 | 5 | 6, TimeRange[]>;

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  serviceIds: string[];
  weeklyHours: WeeklyHours;
  color: string;
}

export interface TimeOff {
  id: string;
  staffId: string;
  startsAt: string;
  endsAt: string;
  reason?: string;
}

export interface Customer {
  id: string;
  name: string;
  /** E.164, p. ej. "+51987654321". */
  phone: string;
  /** Consintió recibir recordatorios y sugerencias de nueva visita. */
  marketingConsent: boolean;
  notes?: string;
}

export interface Booking {
  id: string;
  businessId: string;
  staffId: string;
  serviceId: string;
  customerId: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  priceCents: number;
  depositCents: number;
  depositPaid: boolean;
  createdAt: string;
  notes?: string;
}

export interface Interval {
  start: number; // epoch ms, inclusivo
  end: number; // epoch ms, exclusivo
}
