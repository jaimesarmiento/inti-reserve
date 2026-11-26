import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { availabilityQuerySchema, createBookingSchema, daysBetween, localDateOf } from "@inti-reserve/shared";
import { staffSlotsForDay } from "../availability";
import { createBooking, isOverlapError, staffForService } from "../bookings";
import { db, withTenant } from "../db/client";
import { businesses, services, staff, staffServices } from "../db/schema";
import { validate } from "../lib/validate";

/** Public routes: what the end customer sees, without an account. */
export const publicRoutes = new Hono();

async function findBusiness(slug: string) {
  const [business] = await db.select().from(businesses).where(eq(businesses.slug, slug)).limit(1);
  return business;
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
    const staffOut = staffRows.map((s) => ({
      ...s,
      serviceIds: links.filter((l) => l.staffId === s.id).map((l) => l.serviceId),
    }));
    return {
      // Only services some active staff member performs: otherwise the customer would get no slots.
      services: serviceRows
        .filter((s) => staffOut.some((st) => st.serviceIds.includes(s.id)))
        .map(({ businessId: _b, createdAt: _c, ...s }) => s),
      staff: staffOut,
    };
  });

  // Public business data, without internal timestamps. The page uses the booking rules to display slots.
  const {
    id,
    slug,
    name,
    description,
    address,
    phone,
    timeZone,
    minNoticeMin,
    maxAdvanceDays,
    slotStepMin,
    yapeNumber,
    depositPolicy,
    depositHoldMin,
  } = business;
  return c.json({
    business: {
      id,
      slug,
      name,
      description,
      address,
      phone,
      timeZone,
      minNoticeMin,
      maxAdvanceDays,
      slotStepMin,
      yapeNumber,
      depositPolicy,
      depositHoldMin,
    },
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

  const offset = daysBetween(
    localDateOf(Date.now(), business.timeZone),
    localDateOf(Date.parse(input.startsAt), business.timeZone),
  );
  if (offset > business.maxAdvanceDays)
    return c.json({ error: "Esa fecha todavía no está abierta para reservas" }, 409);

  try {
    const outcome = await withTenant(business.id, (tx) => createBooking(tx, business, input));
    if (outcome.kind === "not_found") return c.json({ error: outcome.message }, 404);
    if (outcome.kind === "unavailable") return c.json({ error: outcome.message }, 409);
    return c.json({ booking: outcome.booking }, 201);
  } catch (err) {
    if (isOverlapError(err)) {
      return c.json({ error: "Alguien acaba de reservar ese horario. Elige otro, por favor." }, 409);
    }
    throw err;
  }
});
