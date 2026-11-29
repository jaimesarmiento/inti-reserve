import type { DepositPolicy } from "./deposits";

/**
 * Domain model shared by the API and the frontend.
 * Instants are ISO 8601 strings in UTC.
 * Wall times (09:00) are interpreted in the business's time zone.
 */

export const BOOKING_STATUSES = [
  "pending_deposit", // booked, waiting for the deposit (manual Yape)
  "confirmed",
  "cancelled",
  "completed", // the customer showed up
  "no_show", // the customer did not show up
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Statuses that occupy the staff member's time. */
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
  timeZone: string; // e.g. "America/Lima"
  /** Minimum notice to book, in minutes. */
  minNoticeMin: number;
  /** How many days ahead customers can book. */
  maxAdvanceDays: number;
  /** Granularity of offered start times, in minutes. */
  slotStepMin: number;
  yapeNumber?: string;
  /** Who pays a service's deposit when booking online. */
  depositPolicy: DepositPolicy;
  /** Minutes to send the deposit before the slot is released. */
  depositHoldMin: number;
}

export interface Service {
  id: string;
  name: string;
  description?: string;
  durationMin: number;
  priceCents: number;
  /** Required deposit (0 = none). */
  depositCents: number;
  /** Recommended days until the next visit (for rebooking suggestions). */
  rebookAfterDays?: number;
  active: boolean;
}

export interface TimeRange {
  /** "HH:MM" in business-local time. */
  start: string;
  end: string;
}

/** Index 0 = Sunday … 6 = Saturday (same as Date#getDay). */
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
  /** E.164, e.g. "+51987654321". Missing only for the anonymous walk-in customer. */
  phone?: string;
  /** Agreed to receive reminders and rebooking suggestions. */
  marketingConsent: boolean;
  /** When they agreed (kept as evidence of consent). */
  consentAt?: string;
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
  /** When the customer was reminded of this booking; null if not yet (or since the last reschedule). */
  reminderSentAt?: string | null;
  /** Unpaid deposits past this instant are cancelled and the slot released. */
  depositDueAt?: string | null;
  /** Recorded with "Atender ahora": the customer came in without a booking. */
  walkIn?: boolean;
  /** Code of the customer's own link (/cita/<code>) to see, reschedule or cancel it. */
  manageCode?: string;
}

/** A booking as its customer sees it through their link. */
export interface ManagedBooking {
  status: BookingStatus;
  startsAt: string;
  endsAt: string;
  serviceName: string;
  staffName: string;
  priceCents: number;
  depositCents: number;
  depositPaid: boolean;
  depositDueAt: string | null;
  /** Still upcoming and active: it can be rescheduled or cancelled. */
  canChange: boolean;
  /** The customer's current choice about reminders and visit invitations. */
  marketingConsent: boolean;
  business: {
    name: string;
    slug: string;
    address?: string;
    phone?: string;
    yapeNumber?: string;
    timeZone: string;
    maxAdvanceDays: number;
  };
}

export interface Interval {
  start: number; // epoch ms, inclusive
  end: number; // epoch ms, exclusive
}
