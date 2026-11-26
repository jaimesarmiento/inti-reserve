import { and, asc, eq, gt, lt } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  addDays,
  availabilityQuerySchema,
  createBookingSchema,
  dateRangeQuerySchema,
  rescheduleSchema,
  updateBookingSchema,
  walkInSchema,
  zonedToUtc,
} from "@inti-reserve/shared";
import { staffSlotsForDay } from "../../availability";
import {
  createBooking,
  createWalkIn,
  isOverlapError,
  rescheduleBooking,
  staffForService,
  toBooking,
} from "../../bookings";
import { withTenant } from "../../db/client";
import { expireUnpaidDeposits } from "../../deposits";
import { bookings, services } from "../../db/schema";
import { validate } from "../../lib/validate";
import type { PanelEnv } from "../../middleware/session";

const OVERLAP = "Alguien acaba de ocupar ese horario. Elige otro, por favor.";

/**
 * Panel agenda: bookings, availability, creating from the panel, status
 * changes and rescheduling. A "staff" role can only modify their own bookings;
 * owner and admin can modify all of them.
 */
export const agendaRoutes = new Hono<PanelEnv>()
  .get("/bookings", validate("query", dateRangeQuerySchema), async (c) => {
    const { from, to } = c.req.valid("query");
    const business = c.get("business");
    const start = new Date(zonedToUtc(from, 0, business.timeZone));
    const end = new Date(zonedToUtc(addDays(to, 1), 0, business.timeZone));
    const rows = await withTenant(business.id, async (tx) => {
      await expireUnpaidDeposits(tx);
      return tx
        .select()
        .from(bookings)
        .where(and(lt(bookings.startsAt, end), gt(bookings.endsAt, start)))
        .orderBy(asc(bookings.startsAt));
    });
    return c.json({ bookings: rows.map(toBooking) });
  })

  .get(
    "/availability",
    validate("query", availabilityQuerySchema.extend({ excludeBookingId: z.uuid().optional() })),
    async (c) => {
      const { serviceId, staffId, date, excludeBookingId } = c.req.valid("query");
      const business = c.get("business");
      const result = await withTenant(business.id, async (tx) => {
        const [service] = await tx.select().from(services).where(eq(services.id, serviceId));
        if (!service) return null;
        let durationMin = service.durationMin;
        // When rescheduling, use the booking's frozen duration, not the service's current one.
        if (excludeBookingId) {
          const [b] = await tx.select().from(bookings).where(eq(bookings.id, excludeBookingId));
          if (b) durationMin = Math.round((b.endsAt.getTime() - b.startsAt.getTime()) / 60_000);
        }
        const staffIds = await staffForService(tx, serviceId, staffId);
        const slots = await staffSlotsForDay(tx, business, durationMin, staffIds, date, Date.now(), {
          ignoreNotice: true,
          excludeBookingId,
        });
        return [...slots].map(([id, s]) => ({ staffId: id, slots: s.map((ms) => new Date(ms).toISOString()) }));
      });
      if (!result) return c.json({ error: "Servicio no encontrado" }, 404);
      return c.json({ date, staff: result });
    },
  )

  .post("/bookings", validate("json", createBookingSchema), async (c) => {
    const input = c.req.valid("json");
    const { role, staffId } = c.get("membership");
    if (role === "staff" && input.staffId !== staffId) {
      return c.json({ error: "Solo puedes agendar en tu propia agenda" }, 403);
    }
    const business = c.get("business");
    try {
      const outcome = await withTenant(business.id, (tx) => createBooking(tx, business, input, { fromPanel: true }));
      if (outcome.kind === "not_found") return c.json({ error: outcome.message }, 404);
      if (outcome.kind === "unavailable") return c.json({ error: outcome.message }, 409);
      return c.json({ booking: outcome.booking }, 201);
    } catch (err) {
      if (isOverlapError(err)) return c.json({ error: OVERLAP }, 409);
      throw err;
    }
  })

  /** "Atender ahora": a customer without a booking, served right away. */
  .post("/walk-ins", validate("json", walkInSchema), async (c) => {
    const input = c.req.valid("json");
    const { role, staffId } = c.get("membership");
    if (role === "staff" && input.staffId !== staffId) {
      return c.json({ error: "Solo puedes registrar clientes en tu propia agenda" }, 403);
    }
    const business = c.get("business");
    try {
      const outcome = await withTenant(business.id, (tx) => createWalkIn(tx, business, input));
      if (outcome.kind === "not_found") return c.json({ error: outcome.message }, 404);
      if (outcome.kind === "unavailable") return c.json({ error: outcome.message }, 409);
      return c.json({ booking: outcome.booking }, 201);
    } catch (err) {
      if (isOverlapError(err)) return c.json({ error: OVERLAP }, 409);
      throw err;
    }
  })

  .patch("/bookings/:id", validate("json", updateBookingSchema), async (c) => {
    const id = c.req.param("id");
    const patch = c.req.valid("json");
    const { role, staffId } = c.get("membership");
    const business = c.get("business");

    const result = await withTenant(business.id, async (tx) => {
      const [current] = await tx.select().from(bookings).where(eq(bookings.id, id));
      if (!current) return { status: 404 as const, error: "Reserva no encontrada" };
      if (role === "staff" && current.staffId !== staffId) {
        return { status: 403 as const, error: "Solo puedes modificar tus propias citas" };
      }
      const started = current.startsAt.getTime() <= Date.now();
      if ((patch.status === "completed" || patch.status === "no_show") && !started) {
        return { status: 409 as const, error: "No se puede marcar asistencia de una cita que aún no empieza" };
      }

      const next: Partial<typeof bookings.$inferInsert> = { updatedAt: new Date() };
      if (patch.depositPaid !== undefined) {
        next.depositPaid = patch.depositPaid;
        // Receiving the deposit confirms the booking.
        if (patch.depositPaid && current.status === "pending_deposit" && !patch.status) next.status = "confirmed";
      }
      if (patch.status) next.status = patch.status;
      if (patch.reminded !== undefined) next.reminderSentAt = patch.reminded ? new Date() : null;

      const [row] = await tx.update(bookings).set(next).where(eq(bookings.id, id)).returning();
      return { status: 200 as const, booking: toBooking(row!) };
    });

    if (result.status !== 200) return c.json({ error: result.error }, result.status);
    return c.json({ booking: result.booking });
  })

  .post("/bookings/:id/reschedule", validate("json", rescheduleSchema), async (c) => {
    const id = c.req.param("id");
    const to = c.req.valid("json");
    const { role, staffId } = c.get("membership");
    const business = c.get("business");
    try {
      const outcome = await withTenant(business.id, async (tx) => {
        if (role === "staff") {
          const [current] = await tx.select({ staffId: bookings.staffId }).from(bookings).where(eq(bookings.id, id));
          if (current && (current.staffId !== staffId || to.staffId !== staffId)) {
            return { kind: "forbidden" as const };
          }
        }
        return rescheduleBooking(tx, business, id, to);
      });
      if (outcome.kind === "forbidden") return c.json({ error: "Solo puedes mover tus propias citas" }, 403);
      if (outcome.kind === "not_found") return c.json({ error: outcome.message }, 404);
      if (outcome.kind === "unavailable") return c.json({ error: outcome.message }, 409);
      return c.json({ booking: outcome.booking });
    } catch (err) {
      if (isOverlapError(err)) return c.json({ error: OVERLAP }, 409);
      throw err;
    }
  });
