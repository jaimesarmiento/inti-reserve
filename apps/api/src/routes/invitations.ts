import { and, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { InvitationPreview, InvitationUnusableReason } from "@inti-reserve/shared";
import { UNIQUE_VIOLATION, pgErrorCode, setTenant, withInvitationToken, type Tx } from "../db/client";
import { businesses, invitations, staff } from "../db/schema";
import { hashToken, isTokenShaped } from "../lib/tokens";
import { requireAuth, type AuthUser } from "../middleware/session";

type InvitationRow = typeof invitations.$inferSelect;

/** Why an invitation can no longer be used, or null if it is usable. */
export function unusableReason(inv: InvitationRow, now = Date.now()): InvitationUnusableReason | null {
  if (inv.revokedAt) return "REVOKED";
  if (inv.acceptedAt) return "USED";
  if (inv.expiresAt.getTime() <= now) return "EXPIRED";
  return null;
}

const GONE_MESSAGE: Record<InvitationUnusableReason, string> = {
  EXPIRED: "Esta invitación venció. Pide al negocio que te envíe una nueva.",
  USED: "Esta invitación ya fue usada.",
  REVOKED: "Esta invitación fue cancelada por el negocio.",
};

const NOT_FOUND = { error: "Invitación no encontrada", code: "NOT_FOUND" } as const;

/** Reads the invitation identified by the token (RLS exposes only that row). */
async function findByToken(tx: Tx, token: string) {
  const [inv] = await tx
    .select()
    .from(invitations)
    .where(eq(invitations.tokenHash, hashToken(token)));
  return inv;
}

const gone = (c: Context, reason: InvitationUnusableReason) =>
  c.json({ error: GONE_MESSAGE[reason], code: reason }, 410);

/**
 * Invitation links (`/invitacion/:token` in the web app). Previewing is public;
 * accepting requires a session: the invitee signs up or logs in first.
 */
export const invitationRoutes = new Hono<{ Variables: { user: AuthUser } }>()
  .get("/:token", async (c) => {
    const token = c.req.param("token");
    if (!isTokenShaped(token)) return c.json(NOT_FOUND, 404);

    const result = await withInvitationToken(hashToken(token), async (tx) => {
      const inv = await findByToken(tx, token);
      if (!inv) return null;
      const reason = unusableReason(inv);
      if (reason) return { reason };
      await setTenant(tx, inv.businessId);
      const [row] = await tx
        .select({ businessName: businesses.name, staffName: staff.name, role: staff.role })
        .from(staff)
        .innerJoin(businesses, eq(businesses.id, staff.businessId))
        .where(eq(staff.id, inv.staffId));
      const preview: InvitationPreview = { ...row!, expiresAt: inv.expiresAt.toISOString() };
      return { preview };
    });

    if (!result) return c.json(NOT_FOUND, 404);
    if ("reason" in result) return gone(c, result.reason!);
    return c.json({ invitation: result.preview });
  })

  .post("/:token/accept", requireAuth, async (c) => {
    const token = c.req.param("token");
    if (!isTokenShaped(token)) return c.json(NOT_FOUND, 404);
    const user = c.get("user");

    try {
      const result = await withInvitationToken(hashToken(token), async (tx) => {
        const found = await findByToken(tx, token);
        if (!found) return { status: 404 as const };
        await setTenant(tx, found.businessId);

        // Lock the invitation: two simultaneous accepts cannot both pass the checks below.
        const [inv] = await tx.select().from(invitations).where(eq(invitations.id, found.id)).for("update");
        const reason = unusableReason(inv!);
        if (reason) return { status: 410 as const, reason };

        const [alreadyMember] = await tx
          .select({ id: staff.id })
          .from(staff)
          .where(and(eq(staff.businessId, inv!.businessId), eq(staff.userId, user.id)));
        if (alreadyMember) return { status: 409 as const };

        // The staff record may have been linked or deactivated after the link was sent.
        const [member] = await tx.select().from(staff).where(eq(staff.id, inv!.staffId)).for("update");
        if (!member || member.userId || !member.active) return { status: 410 as const, reason: "REVOKED" as const };

        await tx.update(staff).set({ userId: user.id }).where(eq(staff.id, member.id));
        await tx
          .update(invitations)
          .set({ acceptedAt: new Date(), acceptedByUserId: user.id })
          .where(eq(invitations.id, inv!.id));
        const [business] = await tx
          .select({ id: businesses.id, name: businesses.name, slug: businesses.slug })
          .from(businesses)
          .where(eq(businesses.id, inv!.businessId));
        return { status: 200 as const, business: business! };
      });

      if (result.status === 404) return c.json(NOT_FOUND, 404);
      if (result.status === 410) return gone(c, result.reason);
      if (result.status === 409) {
        return c.json({ error: "Ya formas parte de este negocio.", code: "ALREADY_MEMBER" }, 409);
      }
      return c.json({ business: result.business });
    } catch (err) {
      // staff_business_user: this account got linked to the business concurrently.
      if (pgErrorCode(err) === UNIQUE_VIOLATION) {
        return c.json({ error: "Ya formas parte de este negocio.", code: "ALREADY_MEMBER" }, 409);
      }
      throw err;
    }
  });
