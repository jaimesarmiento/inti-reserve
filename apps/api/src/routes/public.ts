import { zValidator } from "@hono/zod-validator";
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { z } from "zod";
import {
  availabilityQuerySchema,
  createBookingSchema,
  daysBetween,
  localDateOf,
  type BookingStatus,
} from "@inti-reserve/shared";
import { staffSlotsForDay } from "../availability";
import { EXCLUSION_VIOLATION, db, pgErrorCode, withTenant, type Tx } from "../db/client";
import { bookings, businesses, customers, services, staff, staffServices } from "../db/schema";

/** Rutas públicas: lo que ve el cliente final, sin cuenta. */
export const publicRoutes = new Hono();

/** zValidator con errores legibles: { error, fields: { "customer.phone": "…" } }. */
const validate = <T extends "json" | "query", S extends z.ZodType>(target: T, schema: S) =>
  zValidator(target, schema, (result, c) => {
    if (result.success) return;
    const fields = Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
    return c.json({ error: result.error.issues[0]?.message ?? "Datos inválidos", fields }, 400);
  });

async function findBusiness(slug: string) {
  const [business] = await db.select().from(businesses).where(eq(businesses.slug, slug)).limit(1);
  return business;
}

async function staffForService(tx: Tx, serviceId: string, staffId?: string) {
  const rows = await tx
    .select({ id: staff.id })
    .from(staffServices)
    .innerJoin(staff, eq(staff.id, staffServices.staffId))
    .where(and(eq(staffServices.serviceId, serviceId), eq(staff.active, true)));
  const ids = rows.map((r) => r.id);
  return staffId ? ids.filter((id) => id === staffId) : ids;
}

publicRoutes.get("/:slug", async (c) => {
  const business = await findBusiness(c.req.param("slug"));
  if (!business) return c.json({ error: "Negocio no encontrado" }, 404);

  const data = await withTenant(business.id, async (tx) => {
    const [serviceRows, staffRows, links] = await Promise.all([
      tx.select().from(services).where(eq(services.active, true)).orderBy(services.name),
      tx.select({ id: staff.id, name: staff.name, color: staff.color }).from(staff).where(eq(staff.active, true)),
      tx.select().from(staffServices),
    ]);
    return {
      services: serviceRows.map(({ businessId: _b, createdAt: _c, ...s }) => s),
      staff: staffRows.map((s) => ({
        ...s,
        serviceIds: links.filter((l) => l.staffId === s.id).map((l) => l.serviceId),
      })),
    };
  });

  const { id, slug, name, description, address, phone, timeZone, maxAdvanceDays, yapeNumber } = business;
  return c.json({
    business: { id, slug, name, description, address, phone, timeZone, maxAdvanceDays, yapeNumber },
    ...data,
  });
});

publicRoutes.get("/:slug/availability", validate("query", availabilityQuerySchema), async (c) => {
  const business = await findBusiness(c.req.param("slug"));
  if (!business) return c.json({ error: "Negocio no encontrado" }, 404);
  const { serviceId, staffId, date } = c.req.valid("query");

  const now = Date.now();
  const offset = daysBetween(localDateOf(now, business.timeZone), date);
  if (offset < 0 || offset > business.maxAdvanceDays) return c.json({ date, staff: [] });

  const result = await withTenant(business.id, async (tx) => {
    const [service] = await tx
      .select()
      .from(services)
      .where(and(eq(services.id, serviceId), eq(services.active, true)));
    if (!service) return null;
    const staffIds = await staffForService(tx, serviceId, staffId);
    const slots = await staffSlotsForDay(tx, business, service.durationMin, staffIds, date, now);
    return [...slots].map(([id, s]) => ({ staffId: id, slots: s.map((ms) => new Date(ms).toISOString()) }));
  });

  if (!result) return c.json({ error: "Servicio no encontrado" }, 404);
  return c.json({ date, staff: result });
});

publicRoutes.post("/:slug/bookings", validate("json", createBookingSchema), async (c) => {
  const business = await findBusiness(c.req.param("slug"));
  if (!business) return c.json({ error: "Negocio no encontrado" }, 404);
  const input = c.req.valid("json");
  const startsAt = new Date(input.startsAt);
  const date = localDateOf(startsAt.getTime(), business.timeZone);

  try {
    const outcome = await withTenant(business.id, async (tx) => {
      const [service] = await tx
        .select()
        .from(services)
        .where(and(eq(services.id, input.serviceId), eq(services.active, true)));
      if (!service) return { kind: "not_found" as const };

      const staffIds = await staffForService(tx, service.id, input.staffId);
      if (staffIds.length === 0) return { kind: "not_found" as const };

      // Valida horario laboral, descansos y anticipación. La superposición con
      // otras citas la garantiza finalmente la exclusion constraint.
      const slots = await staffSlotsForDay(tx, business, service.durationMin, staffIds, date, Date.now());
      if (!slots.get(input.staffId)?.includes(startsAt.getTime())) return { kind: "unavailable" as const };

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
            consentAt: sql`case when excluded.marketing_consent then coalesce(${customers.consentAt}, excluded.consent_at) else null end`,
          },
        })
        .returning({ id: customers.id });

      const status: BookingStatus = service.depositCents > 0 ? "pending_deposit" : "confirmed";
      const [booking] = await tx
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
      return { kind: "created" as const, booking: booking! };
    });

    if (outcome.kind === "not_found") return c.json({ error: "Servicio o profesional no encontrado" }, 404);
    if (outcome.kind === "unavailable") return c.json({ error: "Ese horario ya no está disponible" }, 409);
    return c.json({ booking: outcome.booking }, 201);
  } catch (err) {
    if (pgErrorCode(err) === EXCLUSION_VIOLATION) {
      return c.json({ error: "Alguien acaba de reservar ese horario. Elige otro, por favor." }, 409);
    }
    throw err;
  }
});
