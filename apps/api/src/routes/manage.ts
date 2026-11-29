import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { consentSchema, daysBetween, localDateOf, localDateSchema, type ManagedBooking } from "@inti-reserve/shared";
import { staffSlotsForDay } from "../availability";
import { isOverlapError, rescheduleBooking } from "../bookings";
import { db, withTenant, type Tx } from "../db/client";
import { bookings, businesses, customers, services, staff } from "../db/schema";
import { readBookingCode } from "../lib/booking-links";
import { validate } from "../lib/validate";
import { expireUnpaidDeposits } from "../deposits";
import type { BusinessRow } from "../middleware/session";

/**
 * A customer's own booking, through the signed link /cita/<code>: see it,
 * check free times, reschedule (same staff member and service, with the
 * business's minimum notice) or cancel. No account needed.
 */
export const manageRoutes = new Hono();

const GONE = "Esta cita ya no se puede cambiar.";

type Loaded = { business: BusinessRow; bookingId: string };

/** Resolves the code to its business, or null if the link is not valid. */
async function resolve(code: string): Promise<Loaded | null> {
  const ids = readBookingCode(code);
  if (!ids) return null;
  const [business] = await db.select().from(businesses).where(eq(businesses.id, ids.businessId));
  return business ? { business, bookingId: ids.bookingId } : null;
}

/** The booking as the customer sees it (no internal ids beyond what the page needs). */
async function view(tx: Tx, business: BusinessRow, bookingId: string): Promise<ManagedBooking | null> {
  await expireUnpaidDeposits(tx);
  const [row] = await tx
    .select({
      booking: bookings,
      serviceName: services.name,
      staffName: staff.name,
      marketingConsent: customers.marketingConsent,
    })
    .from(bookings)
    .innerJoin(customers, eq(customers.id, bookings.customerId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(staff, eq(staff.id, bookings.staffId))
    .where(eq(bookings.id, bookingId));
  if (!row) return null;
  const b = row.booking;
  return {
    status: b.status,
    startsAt: b.startsAt.toISOString(),
    endsAt: b.endsAt.toISOString(),
    serviceName: row.serviceName,
    staffName: row.staffName,
    priceCents: b.priceCents,
    depositCents: b.depositCents,
    depositPaid: b.depositPaid,
    depositDueAt: b.depositDueAt?.toISOString() ?? null,
    canChange: (b.status === "confirmed" || b.status === "pending_deposit") && b.startsAt.getTime() > Date.now(),
    marketingConsent: row.marketingConsent,
    business: {
      name: business.name,
      slug: business.slug,
      address: business.address ?? undefined,
      phone: business.phone ?? undefined,
      yapeNumber: business.yapeNumber ?? undefined,
      timeZone: business.timeZone,
      maxAdvanceDays: business.maxAdvanceDays,
    },
  };
}

manageRoutes.get("/:code", async (c) => {
  const found = await resolve(c.req.param("code"));
  if (!found) return c.json({ error: "Enlace no válido" }, 404);
  const booking = await withTenant(found.business.id, (tx) => view(tx, found.business, found.bookingId));
  return booking ? c.json({ booking }) : c.json({ error: "Enlace no válido" }, 404);
});

manageRoutes.get("/:code/availability", validate("query", z.object({ date: localDateSchema })), async (c) => {
  const found = await resolve(c.req.param("code"));
  if (!found) return c.json({ error: "Enlace no válido" }, 404);
  const { business, bookingId } = found;
  const { date } = c.req.valid("query");

  const slots = await withTenant(business.id, async (tx) => {
    const [b] = await tx.select().from(bookings).where(eq(bookings.id, bookingId));
    if (!b) return null;
    const offset = daysBetween(localDateOf(Date.now(), business.timeZone), date);
    if (offset < 0 || offset > business.maxAdvanceDays) return [];
    const durationMin = Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000);
    // Its own time does not count as taken: moving 15 minutes later is allowed.
    const byStaff = await staffSlotsForDay(tx, business, durationMin, [b.staffId], date, Date.now(), {
      excludeBookingId: b.id,
    });
    return (byStaff.get(b.staffId) ?? []).map((ms) => new Date(ms).toISOString());
  });
  if (!slots) return c.json({ error: "Enlace no válido" }, 404);
  return c.json({ date, slots });
});

/** The customer opts in or out of reminders and visit invitations from their link. */
manageRoutes.post("/:code/consent", validate("json", consentSchema), async (c) => {
  const found = await resolve(c.req.param("code"));
  if (!found) return c.json({ error: "Enlace no válido" }, 404);
  const { business, bookingId } = found;
  const { marketingConsent } = c.req.valid("json");
  const booking = await withTenant(business.id, async (tx) => {
    const [b] = await tx.select({ customerId: bookings.customerId }).from(bookings).where(eq(bookings.id, bookingId));
    if (!b) return null;
    await tx
      .update(customers)
      .set({
        marketingConsent,
        consentAt: marketingConsent ? sql`coalesce(${customers.consentAt}, now())` : null,
      })
      .where(eq(customers.id, b.customerId));
    return view(tx, business, bookingId);
  });
  return booking ? c.json({ booking }) : c.json({ error: "Enlace no válido" }, 404);
});

manageRoutes.post("/:code/cancel", async (c) => {
  const found = await resolve(c.req.param("code"));
  if (!found) return c.json({ error: "Enlace no válido" }, 404);
  const { business, bookingId } = found;

  const result = await withTenant(business.id, async (tx) => {
    const current = await view(tx, business, bookingId);
    if (!current) return { status: 404 as const };
    if (!current.canChange) return { status: 409 as const };
    await tx.update(bookings).set({ status: "cancelled", updatedAt: new Date() }).where(eq(bookings.id, bookingId));
    return { status: 200 as const, booking: (await view(tx, business, bookingId))! };
  });
  if (result.status === 404) return c.json({ error: "Enlace no válido" }, 404);
  if (result.status === 409) return c.json({ error: GONE }, 409);
  return c.json({ booking: result.booking });
});

manageRoutes.post("/:code/reschedule", validate("json", z.object({ startsAt: z.iso.datetime() })), async (c) => {
  const found = await resolve(c.req.param("code"));
  if (!found) return c.json({ error: "Enlace no válido" }, 404);
  const { business, bookingId } = found;
  const { startsAt } = c.req.valid("json");

  const offset = daysBetween(
    localDateOf(Date.now(), business.timeZone),
    localDateOf(Date.parse(startsAt), business.timeZone),
  );
  if (offset > business.maxAdvanceDays) return c.json({ error: "Esa fecha todavía no está abierta" }, 409);

  try {
    const result = await withTenant(business.id, async (tx) => {
      const current = await view(tx, business, bookingId);
      if (!current) return { status: 404 as const };
      if (!current.canChange) return { status: 409 as const, error: GONE };
      const [b] = await tx.select({ staffId: bookings.staffId }).from(bookings).where(eq(bookings.id, bookingId));
      // Same staff member; the customer is subject to the minimum notice, unlike the panel.
      const outcome = await rescheduleBooking(
        tx,
        business,
        bookingId,
        { staffId: b!.staffId, startsAt },
        {
          fromPanel: false,
        },
      );
      if (outcome.kind !== "created") return { status: 409 as const, error: outcome.message };
      return { status: 200 as const, booking: (await view(tx, business, bookingId))! };
    });
    if (result.status === 404) return c.json({ error: "Enlace no válido" }, 404);
    if (result.status === 409) return c.json({ error: result.error }, 409);
    return c.json({ booking: result.booking });
  } catch (err) {
    if (isOverlapError(err)) return c.json({ error: "Alguien acaba de ocupar ese horario. Elige otro." }, 409);
    throw err;
  }
});
