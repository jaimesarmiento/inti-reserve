import { and, eq, lt, sql } from "drizzle-orm";
import type { Tx } from "./db/client";
import { bookings } from "./db/schema";

/**
 * Cancels unpaid bookings whose deposit is past due, releasing their slots.
 *
 * Runs lazily, right before availability or the agenda is read, instead of on
 * a timer: the slot only matters when someone looks at it, and it needs no
 * extra process. Inside `withTenant`, RLS limits it to the current business.
 */
export async function expireUnpaidDeposits(tx: Tx) {
  await tx
    .update(bookings)
    .set({ status: "cancelled", updatedAt: new Date() })
    .where(
      and(
        eq(bookings.status, "pending_deposit"),
        eq(bookings.depositPaid, false),
        lt(bookings.depositDueAt, sql`now()`),
      ),
    );
}
