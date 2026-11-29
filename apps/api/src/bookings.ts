import { and, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import {
  ANONYMOUS_CUSTOMER_NAME,
  BLOCKING_STATUSES,
  depositDueAt,
  localDateOf,
  requiredDepositCents,
  type Booking,
  type BookingStatus,
  type CreateBookingData,
  type WalkInData,
} from "@inti-reserve/shared";
import { staffSlotsForDay } from "./availability";
import { expireUnpaidDeposits } from "./deposits";
import { bookingCode } from "./lib/booking-links";
import { EXCLUSION_VIOLATION, pgErrorCode, type Tx } from "./db/client";
import { bookings, customers, services, staff, staffServices } from "./db/schema";
import type { BusinessRow } from "./middleware/session";

/**
 * Booking logic shared by the public page and the panel.
 * Every function runs inside withTenant (RLS active).
 */

export type BookingRow = typeof bookings.$inferSelect;

/** Database row → shared domain shape (ISO instants in UTC). */
export function toBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    businessId: row.businessId,
    staffId: row.staffId,
    serviceId: row.serviceId,
    customerId: row.customerId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status,
    priceCents: row.priceCents,
    depositCents: row.depositCents,
    depositPaid: row.depositPaid,
    createdAt: row.createdAt.toISOString(),
    notes: row.notes ?? undefined,
    reminderSentAt: row.reminderSentAt?.toISOString() ?? null,
    depositDueAt: row.depositDueAt?.toISOString() ?? null,
    walkIn: row.walkIn,
    manageCode: bookingCode(row.businessId, row.id),
  };
}

/** Active staff members who perform the service (optionally just one). */
export async function staffForService(tx: Tx, serviceId: string, staffId?: string): Promise<string[]> {
  const rows = await tx
    .select({ id: staff.id })
    .from(staffServices)
    .innerJoin(staff, eq(staff.id, staffServices.staffId))
    .where(and(eq(staffServices.serviceId, serviceId), eq(staff.active, true)));
  const ids = rows.map((r) => r.id);
  return staffId ? ids.filter((id) => id === staffId) : ids;
}

export type BookingOutcome =
  | { kind: "created"; booking: Booking }
  | { kind: "not_found"; message: string }
  | { kind: "unavailable"; message: string };

const UNAVAILABLE = "Ese horario ya no está disponible. Elige otro, por favor.";

/**
 * Creates a booking. Validates service, staff member, working hours, time off
 * and notice; overlap with other bookings is ultimately guaranteed by the
 * exclusion constraint (see `isOverlapError`).
 *
 * From the panel (`fromPanel`) hidden services can be booked and there is no
 * minimum notice (phone calls, walk-ins).
 */
export async function createBooking(
  tx: Tx,
  business: BusinessRow,
  input: CreateBookingData,
  { fromPanel = false }: { fromPanel?: boolean } = {},
): Promise<BookingOutcome> {
  const [service] = await tx
    .select()
    .from(services)
    .where(and(eq(services.id, input.serviceId), fromPanel ? undefined : eq(services.active, true)));
  if (!service) return { kind: "not_found", message: "Servicio no encontrado" };

  const staffIds = await staffForService(tx, service.id, input.staffId);
  if (staffIds.length === 0) return { kind: "not_found", message: "El profesional no realiza este servicio" };

  const startsAt = new Date(input.startsAt);
  const date = localDateOf(startsAt.getTime(), business.timeZone);
  const slots = await staffSlotsForDay(tx, business, service.durationMin, staffIds, date, Date.now(), {
    ignoreNotice: fromPanel,
  });
  if (!slots.get(input.staffId)?.includes(startsAt.getTime())) return { kind: "unavailable", message: UNAVAILABLE };

  const consentAt = input.customer.marketingConsent ? new Date() : null;
  const [customer] = await tx
    .insert(customers)
    .values({
      businessId: business.id,
      name: input.customer.name,
      phone: input.customer.phone,
      marketingConsent: input.customer.marketingConsent,
      consentAt,
    })
    .onConflictDoUpdate({
      target: [customers.businessId, customers.phone],
      set: {
        name: input.customer.name,
        marketingConsent: sql`excluded.marketing_consent`,
        // Keep the date of the first consent; clear it if consent is withdrawn.
        consentAt: sql`case when excluded.marketing_consent then coalesce(${customers.consentAt}, excluded.consent_at) else null end`,
      },
    })
    .returning({ id: customers.id });

  // Who pays the deposit depends on the business policy and the customer's history here.
  const [history] = await tx
    .select({
      completed: sql<number>`count(*) filter (where ${bookings.status} = 'completed')::int`,
      noShows: sql<number>`count(*) filter (where ${bookings.status} = 'no_show')::int`,
    })
    .from(bookings)
    .where(eq(bookings.customerId, customer!.id));
  const depositCents = requiredDepositCents({
    policy: business.depositPolicy,
    serviceDepositCents: service.depositCents,
    yapeNumber: business.yapeNumber,
    history: history ?? { completed: 0, noShows: 0 },
    // Only the panel may skip it; the public page cannot.
    waived: fromPanel && input.waiveDeposit === true,
  });
  const status: BookingStatus = depositCents > 0 ? "pending_deposit" : "confirmed";
  const now = Date.now();
  const [row] = await tx
    .insert(bookings)
    .values({
      businessId: business.id,
      staffId: input.staffId,
      serviceId: service.id,
      customerId: customer!.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + service.durationMin * 60_000),
      status,
      priceCents: service.priceCents,
      depositCents,
      depositDueAt: depositCents > 0 ? new Date(depositDueAt(now, startsAt.getTime(), business.depositHoldMin)) : null,
      notes: input.notes,
    })
    .returning();
  return { kind: "created", booking: toBooking(row!) };
}

/** Moves a booking to another time or staff member, checking the new slot is free. */
export async function rescheduleBooking(
  tx: Tx,
  business: BusinessRow,
  id: string,
  to: { staffId: string; startsAt: string },
  // The panel moves bookings without minimum notice; a customer (via their link) does not.
  { fromPanel = true }: { fromPanel?: boolean } = {},
): Promise<BookingOutcome> {
  const [current] = await tx.select().from(bookings).where(eq(bookings.id, id));
  if (!current) return { kind: "not_found", message: "Reserva no encontrada" };
  if (current.status !== "confirmed" && current.status !== "pending_deposit") {
    return { kind: "unavailable", message: "Solo se pueden reprogramar citas pendientes o confirmadas" };
  }
  const [service] = await tx.select().from(services).where(eq(services.id, current.serviceId));
  const staffIds = await staffForService(tx, current.serviceId, to.staffId);
  if (!service || staffIds.length === 0) {
    return { kind: "not_found", message: "El profesional no realiza este servicio" };
  }

  // Keep the original booking's duration (it was frozen at booking time).
  const durationMin = Math.round((current.endsAt.getTime() - current.startsAt.getTime()) / 60_000);
  const startsAt = new Date(to.startsAt);
  const date = localDateOf(startsAt.getTime(), business.timeZone);
  const slots = await staffSlotsForDay(tx, business, durationMin, staffIds, date, Date.now(), {
    ignoreNotice: fromPanel,
    excludeBookingId: id,
  });
  if (!slots.get(to.staffId)?.includes(startsAt.getTime())) return { kind: "unavailable", message: UNAVAILABLE };

  const [row] = await tx
    .update(bookings)
    .set({
      staffId: to.staffId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + durationMin * 60_000),
      // A reminder with the old time no longer counts.
      reminderSentAt: null,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, id))
    .returning();
  return { kind: "created", booking: toBooking(row!) };
}

/** Is the error the exclusion constraint (another booking took the slot at the same time)? */
export const isOverlapError = (err: unknown) => pgErrorCode(err) === EXCLUSION_VIOLATION;

/**
 * "Atender ahora": records a customer who came in without a booking and is
 * being served right now. It starts now, is already attended (completed), and
 * blocks the staff member's time so nobody books it online. Without a phone,
 * the visit goes to the business's anonymous customer and the name, if any,
 * stays as a note.
 */
export async function createWalkIn(tx: Tx, business: BusinessRow, input: WalkInData): Promise<BookingOutcome> {
  const [service] = await tx.select().from(services).where(eq(services.id, input.serviceId));
  if (!service) return { kind: "not_found", message: "Servicio no encontrado" };
  if ((await staffForService(tx, service.id, input.staffId)).length === 0) {
    return { kind: "not_found", message: "El profesional no realiza este servicio" };
  }

  // Overdue unpaid deposits must not block the chair.
  await expireUnpaidDeposits(tx);
  const startsAt = new Date(Math.floor(Date.now() / 60_000) * 60_000);
  const endsAt = new Date(startsAt.getTime() + service.durationMin * 60_000);
  const [busy] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.staffId, input.staffId),
        inArray(bookings.status, [...BLOCKING_STATUSES]),
        lt(bookings.startsAt, endsAt),
        gt(bookings.endsAt, startsAt),
      ),
    )
    .limit(1);
  if (busy) return { kind: "unavailable", message: "Ese profesional tiene otra cita en ese horario." };

  const customerId = input.phone
    ? await upsertWalkInCustomer(tx, business.id, input.phone, input.name, input.marketingConsent)
    : await anonymousCustomer(tx, business.id);

  const [row] = await tx
    .insert(bookings)
    .values({
      businessId: business.id,
      staffId: input.staffId,
      serviceId: service.id,
      customerId,
      startsAt,
      endsAt,
      status: "completed",
      priceCents: service.priceCents,
      depositCents: 0,
      walkIn: true,
      notes: input.phone ? undefined : input.name || undefined,
    })
    .returning();
  return { kind: "created", booking: toBooking(row!) };
}

/** A walk-in with a phone: new customer, or the existing one (consent is never revoked here). */
async function upsertWalkInCustomer(tx: Tx, businessId: string, phone: string, name?: string, consent = false) {
  const [row] = await tx
    .insert(customers)
    .values({
      businessId,
      phone,
      name: name || "Cliente",
      marketingConsent: consent,
      consentAt: consent ? new Date() : null,
    })
    .onConflictDoUpdate({
      target: [customers.businessId, customers.phone],
      set: {
        // Keep the known name unless a new one was typed.
        name: name ? sql`excluded.name` : sql`${customers.name}`,
        marketingConsent: sql`${customers.marketingConsent} or excluded.marketing_consent`,
        consentAt: sql`coalesce(${customers.consentAt}, excluded.consent_at)`,
      },
    })
    .returning({ id: customers.id });
  return row!.id;
}

/** The business's single anonymous customer, created on first use. */
export async function anonymousCustomer(tx: Tx, businessId: string) {
  const find = () =>
    tx
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.businessId, businessId), isNull(customers.phone)));
  const [existing] = await find();
  if (existing) return existing.id;
  // The partial unique index makes a concurrent insert a no-op.
  await tx.insert(customers).values({ businessId, name: ANONYMOUS_CUSTOMER_NAME, phone: null }).onConflictDoNothing();
  const [created] = await find();
  return created!.id;
}
