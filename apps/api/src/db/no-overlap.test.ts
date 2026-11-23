import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { EXCLUSION_VIOLATION, client, db, pgErrorCode, withTenant } from "./client";
import { bookings, businesses, customers, services, staff } from "./schema";

/**
 * Test de integración contra un Postgres real con las migraciones aplicadas.
 * Se omite si no hay DATABASE_URL (p. ej. `pnpm db:up && pnpm db:migrate` primero).
 */
describe.skipIf(!process.env.DATABASE_URL)("exclusion constraint de reservas", () => {
  afterAll(async () => {
    await client.end();
  });

  it("solo una de dos reservas simultáneas y superpuestas tiene éxito", async () => {
    const [business] = await db
      .insert(businesses)
      .values({ slug: `test-${crypto.randomUUID().slice(0, 8)}`, name: "Test" })
      .returning();
    const bId = business!.id;

    try {
      const { staffId, serviceId, customerId } = await withTenant(bId, async (tx) => {
        const [st] = await tx.insert(staff).values({ businessId: bId, name: "Ana" }).returning();
        const [sv] = await tx
          .insert(services)
          .values({ businessId: bId, name: "Corte", durationMin: 60, priceCents: 3000 })
          .returning();
        const [cu] = await tx
          .insert(customers)
          .values({ businessId: bId, name: "Luis", phone: "+51987654321" })
          .returning();
        return { staffId: st!.id, serviceId: sv!.id, customerId: cu!.id };
      });

      const attempt = (start: string, end: string) =>
        withTenant(bId, (tx) =>
          tx.insert(bookings).values({
            businessId: bId,
            staffId,
            serviceId,
            customerId,
            startsAt: new Date(start),
            endsAt: new Date(end),
            priceCents: 3000,
          }),
        );

      // 10:00–11:00 y 10:30–11:30 al mismo tiempo, en conexiones distintas.
      const results = await Promise.allSettled([
        attempt("2026-12-01T15:00:00Z", "2026-12-01T16:00:00Z"),
        attempt("2026-12-01T15:30:00Z", "2026-12-01T16:30:00Z"),
      ]);
      const rejected = results.filter((r) => r.status === "rejected");
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(pgErrorCode((rejected[0] as PromiseRejectedResult).reason)).toBe(EXCLUSION_VIOLATION);

      // Una cita contigua (11:00–12:00) sí está permitida.
      await expect(attempt("2026-12-01T16:30:00Z", "2026-12-01T17:30:00Z")).resolves.toBeDefined();

      // RLS: sin negocio activo no se ve ninguna reserva; con otro negocio, tampoco.
      expect(await db.select().from(bookings).where(eq(bookings.businessId, bId))).toHaveLength(0);
      expect(await withTenant(crypto.randomUUID(), (tx) => tx.select().from(bookings))).toHaveLength(0);
      expect(await withTenant(bId, (tx) => tx.select().from(bookings))).toHaveLength(2);
    } finally {
      // Fuera de withTenant, RLS oculta las reservas y el DELETE no borraría nada.
      await withTenant(bId, (tx) => tx.delete(bookings).where(eq(bookings.businessId, bId)));
      await db.delete(businesses).where(eq(businesses.id, bId));
    }
  });
});
