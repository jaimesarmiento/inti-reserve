import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";
import { Hono } from "hono";
import {
  businessSettingsSchema,
  formatHHMM,
  parseHHMM,
  serviceInputSchema,
  staffInputSchema,
  timeOffInputSchema,
  type Service,
  type StaffInput,
  type StaffMember,
  type WeeklyHours,
} from "@inti-reserve/shared";
import { toBooking } from "../../bookings";
import { UNIQUE_VIOLATION, db, pgErrorCode, withTenant, type Tx } from "../../db/client";
import { bookings, businesses, services, staff, staffServices, timeOff, workingHours } from "../../db/schema";
import { validate } from "../../lib/validate";
import { requireRole, type PanelEnv } from "../../middleware/session";

/** Only owner and admin change the configuration; everyone can read it. */
const canEdit = requireRole("owner", "admin");

type ServiceRow = typeof services.$inferSelect;
const toService = (s: ServiceRow): Service & { id: string } => ({
  id: s.id,
  name: s.name,
  description: s.description ?? undefined,
  durationMin: s.durationMin,
  priceCents: s.priceCents,
  depositCents: s.depositCents,
  rebookAfterDays: s.rebookAfterDays ?? undefined,
  active: s.active,
});

export type StaffOut = StaffMember & { active: boolean; hasAccount: boolean };

/** The business's team with services and weekly hours (shared domain shape). */
async function loadStaff(tx: Tx): Promise<StaffOut[]> {
  const [rows, links, hours] = await Promise.all([
    tx.select().from(staff).orderBy(asc(staff.createdAt)),
    tx.select().from(staffServices),
    tx.select().from(workingHours).orderBy(asc(workingHours.startMin)),
  ]);
  return rows.map((s) => {
    const weeklyHours: WeeklyHours = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    for (const h of hours.filter((h) => h.staffId === s.id)) {
      weeklyHours[h.weekday as keyof WeeklyHours].push({ start: formatHHMM(h.startMin), end: formatHHMM(h.endMin) });
    }
    return {
      id: s.id,
      name: s.name,
      role: s.role,
      color: s.color,
      active: s.active,
      hasAccount: s.userId !== null,
      serviceIds: links.filter((l) => l.staffId === s.id).map((l) => l.serviceId),
      weeklyHours,
    };
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Are all IDs services of this business? (RLS only exposes its own.) */
async function servicesExist(tx: Tx, ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  if (!ids.every((id) => UUID.test(id))) return false;
  const rows = await tx.select({ id: services.id }).from(services).where(inArray(services.id, ids));
  return rows.length === new Set(ids).size;
}

/** Replaces the staff member's services and hours with the given ones. */
async function writeStaffDetails(tx: Tx, businessId: string, staffId: string, input: StaffInput) {
  await tx.delete(staffServices).where(eq(staffServices.staffId, staffId));
  if (input.serviceIds.length) {
    await tx.insert(staffServices).values(input.serviceIds.map((serviceId) => ({ businessId, staffId, serviceId })));
  }
  await tx.delete(workingHours).where(eq(workingHours.staffId, staffId));
  const rows = Object.entries(input.weeklyHours).flatMap(([weekday, ranges]) =>
    ranges.map((r) => ({
      businessId,
      staffId,
      weekday: Number(weekday),
      startMin: parseHHMM(r.start),
      endMin: parseHHMM(r.end),
    })),
  );
  if (rows.length) await tx.insert(workingHours).values(rows);
}

export const configRoutes = new Hono<PanelEnv>()
  // ---- Business ----
  .get("/business", (c) => {
    const {
      id,
      slug,
      name,
      description,
      address,
      phone,
      yapeNumber,
      timeZone,
      minNoticeMin,
      maxAdvanceDays,
      slotStepMin,
      depositPolicy,
      depositHoldMin,
    } = c.get("business");
    return c.json({
      business: {
        id,
        slug,
        name,
        description,
        address,
        phone,
        yapeNumber,
        timeZone,
        minNoticeMin,
        maxAdvanceDays,
        slotStepMin,
        depositPolicy,
        depositHoldMin,
      },
    });
  })

  .patch("/business", canEdit, validate("json", businessSettingsSchema), async (c) => {
    const input = c.req.valid("json");
    const nullable = (v: string | undefined) => v ?? null;
    try {
      const [row] = await db
        .update(businesses)
        .set({
          ...input,
          description: nullable(input.description),
          address: nullable(input.address),
          phone: nullable(input.phone),
          yapeNumber: nullable(input.yapeNumber),
        })
        .where(eq(businesses.id, c.get("business").id))
        .returning();
      return c.json({ business: row });
    } catch (err) {
      if (pgErrorCode(err) === UNIQUE_VIOLATION) {
        return c.json({ error: "Esa dirección ya está en uso", fields: { slug: "Esa dirección ya está en uso" } }, 409);
      }
      throw err;
    }
  })

  // ---- Services ----
  .get("/services", async (c) => {
    const rows = await withTenant(c.get("business").id, (tx) => tx.select().from(services).orderBy(asc(services.name)));
    return c.json({ services: rows.map(toService) });
  })

  .post("/services", canEdit, validate("json", serviceInputSchema), async (c) => {
    const businessId = c.get("business").id;
    const input = c.req.valid("json");
    const [row] = await withTenant(businessId, (tx) =>
      tx
        .insert(services)
        .values({ ...input, businessId })
        .returning(),
    );
    return c.json({ service: toService(row!) }, 201);
  })

  .patch("/services/:id", canEdit, validate("json", serviceInputSchema), async (c) => {
    const input = c.req.valid("json");
    // Existing bookings keep their price and duration: they were frozen at booking time.
    const [row] = await withTenant(c.get("business").id, (tx) =>
      tx
        .update(services)
        .set({
          ...input,
          description: input.description ?? null,
          rebookAfterDays: input.rebookAfterDays ?? null,
        })
        .where(eq(services.id, c.req.param("id")))
        .returning(),
    );
    if (!row) return c.json({ error: "Servicio no encontrado" }, 404);
    return c.json({ service: toService(row) });
  })

  // ---- Team and working hours ----
  .get("/staff", async (c) => {
    const list = await withTenant(c.get("business").id, loadStaff);
    return c.json({ staff: list });
  })

  .post("/staff", canEdit, validate("json", staffInputSchema), async (c) => {
    const businessId = c.get("business").id;
    const input = c.req.valid("json");
    if (input.role === "owner" && c.get("membership").role !== "owner") {
      return c.json({ error: "Solo un dueño puede agregar a otro dueño" }, 403);
    }
    const member = await withTenant(businessId, async (tx) => {
      if (!(await servicesExist(tx, input.serviceIds))) return null;
      const [row] = await tx
        .insert(staff)
        .values({ businessId, name: input.name, role: input.role, color: input.color })
        .returning();
      await writeStaffDetails(tx, businessId, row!.id, input);
      return (await loadStaff(tx)).find((s) => s.id === row!.id)!;
    });
    if (!member) return c.json({ error: "Algún servicio no existe en este negocio" }, 400);
    return c.json({ staff: member }, 201);
  })

  .patch("/staff/:id", canEdit, validate("json", staffInputSchema), async (c) => {
    const businessId = c.get("business").id;
    const id = c.req.param("id");
    const input = c.req.valid("json");
    const me = c.get("membership");

    const result = await withTenant(businessId, async (tx) => {
      const [current] = await tx.select().from(staff).where(eq(staff.id, id));
      if (!current) return { status: 404 as const, error: "Profesional no encontrado" };
      if (!(await servicesExist(tx, input.serviceIds))) {
        return { status: 400 as const, error: "Algún servicio no existe en este negocio" };
      }
      if ((input.role === "owner" || current.role === "owner") && input.role !== current.role && me.role !== "owner") {
        return { status: 403 as const, error: "Solo un dueño puede cambiar el rol de dueño" };
      }
      if (current.role === "owner" && input.role !== "owner") {
        const owners = await tx
          .select({ id: staff.id })
          .from(staff)
          .where(and(eq(staff.role, "owner"), eq(staff.active, true)));
        if (owners.length <= 1) return { status: 409 as const, error: "El negocio necesita al menos un dueño" };
      }
      await tx.update(staff).set({ name: input.name, role: input.role, color: input.color }).where(eq(staff.id, id));
      await writeStaffDetails(tx, businessId, id, input);
      return { status: 200 as const, staff: (await loadStaff(tx)).find((s) => s.id === id)! };
    });

    if (result.status !== 200) return c.json({ error: result.error }, result.status);
    return c.json({ staff: result.staff });
  })

  // ---- Time off ----
  .get("/time-off", async (c) => {
    const rows = await withTenant(c.get("business").id, (tx) =>
      tx.select().from(timeOff).where(gt(timeOff.endsAt, new Date())).orderBy(asc(timeOff.startsAt)),
    );
    return c.json({
      timeOff: rows.map((t) => ({
        id: t.id,
        staffId: t.staffId,
        startsAt: t.startsAt.toISOString(),
        endsAt: t.endsAt.toISOString(),
        reason: t.reason ?? undefined,
      })),
    });
  })

  // A staff member may block their own time (an emergency); owner and admin, anyone's.
  .post("/time-off", validate("json", timeOffInputSchema), async (c) => {
    const businessId = c.get("business").id;
    const input = c.req.valid("json");
    const { role, staffId } = c.get("membership");
    if (role === "staff" && input.staffId !== staffId) {
      return c.json({ error: "Solo puedes bloquear tu propio horario" }, 403);
    }
    const result = await withTenant(businessId, async (tx) => {
      const [member] = UUID.test(input.staffId)
        ? await tx.select({ id: staff.id }).from(staff).where(eq(staff.id, input.staffId))
        : [];
      if (!member) return null;
      const [row] = await tx
        .insert(timeOff)
        .values({
          businessId,
          staffId: input.staffId,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          reason: input.reason,
        })
        .returning();
      // Active bookings inside the time off: the business must reschedule them.
      const affected = await tx
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.staffId, input.staffId),
            inArray(bookings.status, ["confirmed", "pending_deposit"]),
            lt(bookings.startsAt, new Date(input.endsAt)),
            gt(bookings.endsAt, new Date(input.startsAt)),
          ),
        )
        .orderBy(asc(bookings.startsAt));
      return { id: row!.id, conflicts: affected.length, affected: affected.map(toBooking) };
    });
    if (!result) return c.json({ error: "Profesional no encontrado" }, 404);
    return c.json(result, 201);
  })

  .delete("/time-off/:id", async (c) => {
    const { role, staffId } = c.get("membership");
    const deleted = await withTenant(c.get("business").id, (tx) =>
      tx
        .delete(timeOff)
        .where(
          and(
            eq(timeOff.id, c.req.param("id")),
            // A staff member can only remove their own.
            role === "staff" ? eq(timeOff.staffId, staffId) : undefined,
          ),
        )
        .returning({ id: timeOff.id }),
    );
    if (deleted.length === 0) return c.json({ error: "Descanso no encontrado" }, 404);
    return c.body(null, 204);
  });
