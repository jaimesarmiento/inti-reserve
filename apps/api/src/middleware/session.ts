import { and, eq } from "drizzle-orm";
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

/** Exige una sesión válida de Better Auth (cookie). Responde 401 si no hay. */
export const requireAuth = createMiddleware<{ Variables: { user: AuthUser } }>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "Inicia sesión para continuar" }, 401);
  const { id, name, email } = session.user;
  c.set("user", { id, name, email });
  await next();
});

/** Membresías activas del usuario. RLS solo le deja ver las suyas (política staff_own_membership). */
export function membershipsOf(userId: string) {
  return withUser(userId, (tx) =>
    tx
      .select({ businessId: staff.businessId, staffId: staff.id, role: staff.role })
      .from(staff)
      .where(and(eq(staff.userId, userId), eq(staff.active, true))),
  );
}

/**
 * Resuelve el negocio activo y el rol del usuario. Si pertenece a varios
 * negocios, el cliente elige con la cabecera `X-Business-Id`.
 * 403 si no pertenece a ninguno (el frontend lo lleva al alta de negocio).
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

/** Restringe una ruta a ciertos roles (p. ej. solo dueño y administrador cambian la configuración). */
export const requireRole = (...roles: StaffRole[]) =>
  createMiddleware<PanelEnv>(async (c, next) => {
    if (!roles.includes(c.get("membership").role)) {
      return c.json({ error: "Tu rol no permite hacer este cambio" }, 403);
    }
    await next();
  });
