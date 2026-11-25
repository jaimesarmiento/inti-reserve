import { and, count, eq, gt, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { INVITATION_TTL_DAYS, staffStatusSchema, type PendingInvitation } from "@inti-reserve/shared";
import { withTenant, type Tx } from "../../db/client";
import { bookings, invitations, staff } from "../../db/schema";
import { generateToken, hashToken } from "../../lib/tokens";
import { validate } from "../../lib/validate";
import { requireRole, type PanelEnv } from "../../middleware/session";

const canManageTeam = requireRole("owner", "admin");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pending = not accepted, not revoked and not expired. */
const pending = () =>
  and(isNull(invitations.acceptedAt), isNull(invitations.revokedAt), gt(invitations.expiresAt, new Date()));

const toPending = (inv: typeof invitations.$inferSelect): PendingInvitation => ({
  id: inv.id,
  staffId: inv.staffId,
  expiresAt: inv.expiresAt.toISOString(),
  createdAt: inv.createdAt.toISOString(),
});

async function revokePendingFor(tx: Tx, staffId: string) {
  await tx
    .update(invitations)
    .set({ revokedAt: new Date() })
    .where(and(eq(invitations.staffId, staffId), pending()));
}

/**
 * Team access: invitation links for staff members without an account, and
 * activating/deactivating staff. Only owner and admin manage the team.
 */
export const teamRoutes = new Hono<PanelEnv>()
  .get("/invitations", async (c) => {
    const rows = await withTenant(c.get("business").id, (tx) => tx.select().from(invitations).where(pending()));
    return c.json({ invitations: rows.map(toPending) });
  })

  .post("/staff/:id/invitations", canManageTeam, async (c) => {
    const staffId = c.req.param("id");
    if (!UUID.test(staffId)) return c.json({ error: "Profesional no encontrado" }, 404);
    const me = c.get("membership");

    const result = await withTenant(c.get("business").id, async (tx) => {
      const [member] = await tx.select().from(staff).where(eq(staff.id, staffId));
      if (!member) return { status: 404 as const, error: "Profesional no encontrado" };
      if (member.userId) return { status: 409 as const, error: "Este profesional ya tiene cuenta" };
      if (!member.active) return { status: 409 as const, error: "Reactiva al profesional antes de invitarlo" };
      // Only an owner may hand out an owner seat.
      if (member.role === "owner" && me.role !== "owner") {
        return { status: 403 as const, error: "Solo un dueño puede invitar a otro dueño" };
      }

      // One live link per staff member: a new invitation replaces the previous one.
      await revokePendingFor(tx, staffId);
      const token = generateToken();
      const [inv] = await tx
        .insert(invitations)
        .values({
          businessId: member.businessId,
          staffId,
          tokenHash: hashToken(token),
          createdByUserId: c.get("user").id,
          expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000),
        })
        .returning();
      return { status: 201 as const, invitation: toPending(inv!), token };
    });

    if (result.status !== 201) return c.json({ error: result.error }, result.status);
    // The raw token is returned exactly once; only its hash is stored.
    return c.json({ invitation: result.invitation, token: result.token }, 201);
  })

  .delete("/invitations/:id", canManageTeam, async (c) => {
    const id = c.req.param("id");
    if (!UUID.test(id)) return c.json({ error: "Invitación no encontrada" }, 404);
    const revoked = await withTenant(c.get("business").id, (tx) =>
      tx
        .update(invitations)
        .set({ revokedAt: new Date() })
        .where(and(eq(invitations.id, id), pending()))
        .returning({ id: invitations.id }),
    );
    if (revoked.length === 0) return c.json({ error: "Invitación no encontrada o ya no está pendiente" }, 404);
    return c.body(null, 204);
  })

  .patch("/staff/:id/status", canManageTeam, validate("json", staffStatusSchema), async (c) => {
    const staffId = c.req.param("id");
    if (!UUID.test(staffId)) return c.json({ error: "Profesional no encontrado" }, 404);
    const { active } = c.req.valid("json");
    const me = c.get("membership");

    const result = await withTenant(c.get("business").id, async (tx) => {
      const [member] = await tx.select().from(staff).where(eq(staff.id, staffId));
      if (!member) return { status: 404 as const, error: "Profesional no encontrado" };

      if (!active) {
        if (member.id === me.staffId) return { status: 409 as const, error: "No puedes desactivarte a ti mismo" };
        if (member.role === "owner") {
          if (me.role !== "owner")
            return { status: 403 as const, error: "Solo un dueño puede desactivar a otro dueño" };
          const [ownerCount] = await tx
            .select({ owners: count() })
            .from(staff)
            .where(and(eq(staff.role, "owner"), eq(staff.active, true)));
          if ((ownerCount?.owners ?? 0) <= 1)
            return { status: 409 as const, error: "El negocio necesita al menos un dueño activo" };
        }
        // A deactivated member cannot be invited either.
        await revokePendingFor(tx, staffId);
      }

      await tx.update(staff).set({ active }).where(eq(staff.id, staffId));
      // Bookings already scheduled are not cancelled automatically: the business decides.
      const [upcomingCount] = await tx
        .select({ upcoming: count() })
        .from(bookings)
        .where(
          and(
            eq(bookings.staffId, staffId),
            inArray(bookings.status, ["confirmed", "pending_deposit"]),
            gt(bookings.startsAt, new Date()),
          ),
        );
      return { status: 200 as const, active, upcomingBookings: upcomingCount?.upcoming ?? 0 };
    });

    if (result.status !== 200) return c.json({ error: result.error }, result.status);
    return c.json({ active: result.active, upcomingBookings: result.upcomingBookings });
  });
