import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { consentSchema, rebookSuggestions, type Customer } from "@inti-reserve/shared";
import { anonymousCustomer, toBooking } from "../../bookings";
import { withTenant } from "../../db/client";
import { bookings, customers, services } from "../../db/schema";
import { validate } from "../../lib/validate";
import { requireRole, type PanelEnv } from "../../middleware/session";

type CustomerRow = typeof customers.$inferSelect;
const toCustomer = (c: CustomerRow): Customer => ({
  id: c.id,
  name: c.name,
  phone: c.phone ?? undefined,
  marketingConsent: c.marketingConsent,
  consentAt: c.consentAt?.toISOString(),
  notes: c.notes ?? undefined,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const customerRoutes = new Hono<PanelEnv>()
  /** Customers with a history summary computed in Postgres. */
  .get("/customers", async (c) => {
    const rows = await withTenant(c.get("business").id, (tx) =>
      tx
        .select({
          customer: customers,
          visits: sql<number>`count(${bookings.id}) filter (where ${bookings.status} = 'completed')`.mapWith(Number),
          noShows: sql<number>`count(${bookings.id}) filter (where ${bookings.status} = 'no_show')`.mapWith(Number),
          cancellations: sql<number>`count(${bookings.id}) filter (where ${bookings.status} = 'cancelled')`.mapWith(
            Number,
          ),
          spentCents:
            sql<number>`coalesce(sum(${bookings.priceCents}) filter (where ${bookings.status} = 'completed'), 0)`.mapWith(
              Number,
            ),
          lastVisit: sql<string | null>`max(${bookings.startsAt}) filter (where ${bookings.status} = 'completed')`,
          nextBooking: sql<
            string | null
          >`min(${bookings.startsAt}) filter (where ${bookings.status} in ('confirmed', 'pending_deposit') and ${bookings.startsAt} >= now())`,
        })
        .from(customers)
        .leftJoin(bookings, sql`${bookings.customerId} = ${customers.id}`)
        .groupBy(customers.id)
        .orderBy(
          sql`max(${bookings.startsAt}) filter (where ${bookings.status} = 'completed') desc nulls last`,
          asc(customers.name),
        ),
    );
    const iso = (v: string | null) => (v ? new Date(v).toISOString() : undefined);
    return c.json({
      customers: rows.map((r) => ({
        ...toCustomer(r.customer),
        visits: r.visits,
        noShows: r.noShows,
        cancellations: r.cancellations,
        spentCents: r.spentCents,
        lastVisit: iso(r.lastVisit),
        nextBooking: iso(r.nextBooking),
      })),
    });
  })

  /** Customers due for their next visit (same rule as the prototype, in @inti-reserve/shared). */
  .get(
    "/rebook",
    validate("query", z.object({ windowDays: z.coerce.number().int().min(0).max(60).default(7) })),
    async (c) => {
      const business = c.get("business");
      const { windowDays } = c.req.valid("query");
      const data = await withTenant(business.id, async (tx) => {
        const [bookingRows, customerRows, serviceRows] = await Promise.all([
          tx.select().from(bookings),
          tx.select().from(customers),
          tx.select().from(services),
        ]);
        return rebookSuggestions(
          bookingRows.map(toBooking),
          customerRows.map(toCustomer),
          serviceRows.map((s) => ({
            ...s,
            description: s.description ?? undefined,
            rebookAfterDays: s.rebookAfterDays ?? undefined,
          })),
          { now: Date.now(), timeZone: business.timeZone, windowDays },
        );
      });
      return c.json({ suggestions: data });
    },
  )

  /**
   * Records a customer's choice about reminders and visit invitations (e.g. they
   * asked by WhatsApp to stop receiving them). Anyone on the team may record it.
   */
  .patch("/customers/:id/consent", validate("json", consentSchema), async (c) => {
    const id = c.req.param("id");
    if (!UUID.test(id)) return c.json({ error: "Cliente no encontrado" }, 404);
    const { marketingConsent } = c.req.valid("json");
    const [row] = await withTenant(c.get("business").id, (tx) =>
      tx
        .update(customers)
        .set({
          marketingConsent,
          // Keep the date of the first consent; clear it when withdrawn.
          consentAt: marketingConsent ? sql`coalesce(${customers.consentAt}, now())` : null,
        })
        .where(and(eq(customers.id, id), sql`${customers.phone} is not null`))
        .returning(),
    );
    if (!row) return c.json({ error: "Cliente no encontrado" }, 404);
    return c.json({ customer: toCustomer(row) });
  })

  /**
   * Right to erasure (Peru's Law 29733): deletes the customer's name and phone.
   * Their past visits move to the anonymous customer, so the business keeps its
   * statistics without personal data. Not allowed while a booking is upcoming.
   */
  .delete("/customers/:id", requireRole("owner", "admin"), async (c) => {
    const id = c.req.param("id");
    if (!UUID.test(id)) return c.json({ error: "Cliente no encontrado" }, 404);
    const businessId = c.get("business").id;
    const result = await withTenant(businessId, async (tx) => {
      const [customer] = await tx.select().from(customers).where(eq(customers.id, id));
      if (!customer || !customer.phone) return 404 as const;
      const [upcoming] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.customerId, id),
            inArray(bookings.status, ["confirmed", "pending_deposit"]),
            gt(bookings.endsAt, new Date()),
          ),
        )
        .limit(1);
      if (upcoming) return 409 as const;
      const anonymousId = await anonymousCustomer(tx, businessId);
      await tx.update(bookings).set({ customerId: anonymousId }).where(eq(bookings.customerId, id));
      await tx.delete(customers).where(eq(customers.id, id));
      return 204 as const;
    });
    if (result === 404) return c.json({ error: "Cliente no encontrado" }, 404);
    if (result === 409) {
      return c.json({ error: "Tiene una cita próxima: cancélala o espera a que pase antes de borrar sus datos." }, 409);
    }
    return c.body(null, 204);
  });
