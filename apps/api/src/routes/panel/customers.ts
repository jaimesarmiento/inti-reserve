import { asc, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { rebookSuggestions, type Customer } from "@inti-reserve/shared";
import { toBooking } from "../../bookings";
import { withTenant } from "../../db/client";
import { bookings, customers, services } from "../../db/schema";
import { validate } from "../../lib/validate";
import type { PanelEnv } from "../../middleware/session";

type CustomerRow = typeof customers.$inferSelect;
const toCustomer = (c: CustomerRow): Customer => ({
  id: c.id,
  name: c.name,
  phone: c.phone ?? undefined,
  marketingConsent: c.marketingConsent,
  notes: c.notes ?? undefined,
});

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
  );
