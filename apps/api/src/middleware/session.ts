import { and, asc, eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { StaffRole } from "@inti-reserve/shared";
import { auth } from "../auth";
import { db, withUser } from "../db/client";
import { businesses, staff } from "../db/schema";

export interface Membership {
  businessId: string;
  staffId: string;
  role: StaffRole;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export type BusinessRow = typeof businesses.$inferSelect;

export type PanelEnv = {
  Variables: {
    user: AuthUser;
    membership: Membership;
    business: BusinessRow;
  };
};

/** Requires a valid Better Auth session (cookie). Answers 401 otherwise. */
export const requireAuth = createMiddleware<{ Variables: { user: AuthUser } }>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "Inicia sesión para continuar" }, 401);
  const { id, name, email } = session.user;
  c.set("user", { id, name, email });
  await next();
});

/** The user's active memberships. RLS only shows their own (staff_own_membership policy). */
export function membershipsOf(userId: string) {
  return withUser(userId, (tx) =>
    tx
      .select({ businessId: staff.businessId, staffId: staff.id, role: staff.role })
      .from(staff)
      .where(and(eq(staff.userId, userId), eq(staff.active, true)))
      // Oldest membership first: a stable default when the client sends no X-Business-Id.
      .orderBy(asc(staff.createdAt)),
  );
}

/**
 * Resolves the active business and the user's role. If they belong to several
 * businesses, the client picks one with the `X-Business-Id` header.
 * 403 if they belong to none (the frontend sends them to onboarding).
 */
export const requireBusiness = createMiddleware<PanelEnv>(async (c, next) => {
  const user = c.get("user");
  const memberships = await membershipsOf(user.id);
  const wanted = c.req.header("x-business-id");
  const membership = wanted ? memberships.find((m) => m.businessId === wanted) : memberships[0];
  if (!membership) {
    return c.json({ error: "Tu cuenta no pertenece a ningún negocio", code: "NO_BUSINESS" }, 403);
  }
  const [business] = await db.select().from(businesses).where(eq(businesses.id, membership.businessId));
  if (!business) return c.json({ error: "Negocio no encontrado" }, 404);
  c.set("membership", membership);
  c.set("business", business);
  await next();
});

/** Restricts a route to some roles (e.g. only owner and admin change the configuration). */
export const requireRole = (...roles: StaffRole[]) =>
  createMiddleware<PanelEnv>(async (c, next) => {
    if (!roles.includes(c.get("membership").role)) {
      return c.json({ error: "Tu rol no permite hacer este cambio" }, 403);
    }
    await next();
  });
