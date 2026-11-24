import { eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { onboardingSchema, slugSchema } from "@inti-reserve/shared";
import { z } from "zod";
import { UNIQUE_VIOLATION, db, pgErrorCode } from "../db/client";
import { businesses, staff, workingHours } from "../db/schema";
import { validate } from "../lib/validate";
import { membershipsOf, requireAuth } from "../middleware/session";

/** Cuenta del usuario: quién soy, a qué negocios pertenezco y alta de un negocio nuevo. */
export const accountRoutes = new Hono<{ Variables: { user: { id: string; name: string; email: string } } }>()
  .use(requireAuth)

  .get("/me", async (c) => {
    const user = c.get("user");
    const memberships = await membershipsOf(user.id);
    const list = memberships.length
      ? await db
          .select({ id: businesses.id, name: businesses.name, slug: businesses.slug })
          .from(businesses)
          .where(
            inArray(
              businesses.id,
              memberships.map((m) => m.businessId),
            ),
          )
      : [];
    return c.json({
      user,
      businesses: list.map((b) => ({ ...b, role: memberships.find((m) => m.businessId === b.id)!.role })),
    });
  })

  /** ¿Está libre esta dirección? Para validar el formulario de alta mientras se escribe. */
  .get("/slug-disponible", validate("query", z.object({ slug: slugSchema })), async (c) => {
    const [row] = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.slug, c.req.valid("query").slug));
    return c.json({ available: !row });
  })

  .post("/onboarding", validate("json", onboardingSchema), async (c) => {
    const user = c.get("user");
    const input = c.req.valid("json");

    // MVP: una cuenta crea un solo negocio. (Ser invitado a otros negocios llegará con el equipo.)
    if ((await membershipsOf(user.id)).some((m) => m.role === "owner")) {
      return c.json({ error: "Tu cuenta ya tiene un negocio" }, 409);
    }

    try {
      const business = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(businesses)
          .values({ name: input.businessName, slug: input.slug })
          .returning();
        const businessId = created!.id;
        // A partir de aquí las tablas del negocio exigen el tenant activo (RLS).
        await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);
        const [owner] = await tx
          .insert(staff)
          .values({ businessId, userId: user.id, name: input.ownerName, role: "owner" })
          .returning();
        // Horario inicial de lunes a sábado, 10:00–19:00; se ajusta luego en "Equipo y horarios".
        await tx.insert(workingHours).values(
          [1, 2, 3, 4, 5, 6].map((weekday) => ({
            businessId,
            staffId: owner!.id,
            weekday,
            startMin: 600,
            endMin: 1140,
          })),
        );
        return created!;
      });
      return c.json({ business: { id: business.id, name: business.name, slug: business.slug } }, 201);
    } catch (err) {
      if (pgErrorCode(err) === UNIQUE_VIOLATION) {
        return c.json({ error: "Esa dirección ya está en uso", fields: { slug: "Esa dirección ya está en uso" } }, 409);
      }
      throw err;
    }
  });
