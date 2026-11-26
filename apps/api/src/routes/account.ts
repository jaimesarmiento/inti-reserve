import { eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { onboardingSchema, slugSchema } from "@inti-reserve/shared";
import { z } from "zod";
import { UNIQUE_VIOLATION, db, pgErrorCode } from "../db/client";
import { businesses, staff, workingHours } from "../db/schema";
import { validate } from "../lib/validate";
import { membershipsOf, requireAuth } from "../middleware/session";

/** The user's account: who am I, which businesses I belong to, and creating a new business. */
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
      // Same order as the memberships (oldest first), with the user's own staff id and role.
      businesses: memberships.map((m) => ({
        ...list.find((b) => b.id === m.businessId)!,
        role: m.role,
        staffId: m.staffId,
      })),
    });
  })

  /** Is this slug free? Validates the onboarding form while typing. */
  .get("/slug-availability", validate("query", z.object({ slug: slugSchema })), async (c) => {
    const [row] = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.slug, c.req.valid("query").slug));
    return c.json({ available: !row });
  })

  .post("/onboarding", validate("json", onboardingSchema), async (c) => {
    const user = c.get("user");
    const input = c.req.valid("json");

    // MVP: an account creates a single business. (Being invited to other businesses comes with team invitations.)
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
        // From here on, business tables require the active tenant (RLS).
        await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);
        const [owner] = await tx
          .insert(staff)
          .values({ businessId, userId: user.id, name: input.ownerName, role: "owner" })
          .returning();
        // Initial hours Monday to Saturday, 10:00–19:00; adjusted later under "Equipo y horarios".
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
