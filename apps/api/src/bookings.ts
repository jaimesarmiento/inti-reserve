import { and, eq, sql } from "drizzle-orm";
import { localDateOf, type Booking, type BookingStatus, type CreateBookingData } from "@inti-reserve/shared";
import { staffSlotsForDay } from "./availability";
import { EXCLUSION_VIOLATION, pgErrorCode, type Tx } from "./db/client";
import { bookings, customers, services, staff, staffServices } from "./db/schema";
import type { BusinessRow } from "./middleware/session";

/**
 * Lógica de reservas compartida por la página pública y el panel.
 * Todas las funciones corren dentro de withTenant (RLS activo).
 */

export type BookingRow = typeof bookings.$inferSelect;

/** Fila de la base de datos → forma del dominio compartido (instantes ISO en UTC). */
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
  };
}

/** Profesionales activos que realizan el servicio (opcionalmente, solo uno). */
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
 * Crea una reserva. Valida servicio, profesional, horario laboral, descansos y
 * anticipación; la superposición con otras citas la garantiza en última
 * instancia la exclusion constraint (ver `isOverlapError`).
 *
 * Desde el panel (`fromPanel`) se pueden agendar servicios ocultos y sin
 * anticipación mínima (llamadas, clientes sin cita).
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
        // Conserva la fecha del primer consentimiento; si lo retira, se borra.
        consentAt: sql`case when excluded.marketing_consent then coalesce(${customers.consentAt}, excluded.consent_at) else null end`,
      },
    })
    .returning({ id: customers.id });

  const status: BookingStatus = service.depositCents > 0 ? "pending_deposit" : "confirmed";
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
      depositCents: service.depositCents,
      notes: input.notes,
    })
    .returning();
  return { kind: "created", booking: toBooking(row!) };
}

/** Mueve una cita a otro horario o profesional, validando que el nuevo hueco esté libre. */
export async function rescheduleBooking(
  tx: Tx,
  business: BusinessRow,
  id: string,
  to: { staffId: string; startsAt: string },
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

  // La duración se conserva de la cita original (quedó congelada al reservar).
  const durationMin = Math.round((current.endsAt.getTime() - current.startsAt.getTime()) / 60_000);
  const startsAt = new Date(to.startsAt);
  const date = localDateOf(startsAt.getTime(), business.timeZone);
  const slots = await staffSlotsForDay(tx, business, durationMin, staffIds, date, Date.now(), {
    ignoreNotice: true,
    excludeBookingId: id,
  });
  if (!slots.get(to.staffId)?.includes(startsAt.getTime())) return { kind: "unavailable", message: UNAVAILABLE };

  const [row] = await tx
    .update(bookings)
    .set({
      staffId: to.staffId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + durationMin * 60_000),
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, id))
    .returning();
  return { kind: "created", booking: toBooking(row!) };
}

/** ¿El error es la exclusion constraint (otra cita ocupó el horario al mismo tiempo)? */
export const isOverlapError = (err: unknown) => pgErrorCode(err) === EXCLUSION_VIOLATION;
