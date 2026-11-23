import { eq } from "drizzle-orm";
import { client, db, withTenant } from "./client";
import { businesses, services, staff, staffServices, workingHours } from "./schema";

/** Datos de demostración: una barbería con dos profesionales. Idempotente por slug. */
const SLUG = "barberia-inti";

async function main() {
  const existing = await db.select().from(businesses).where(eq(businesses.slug, SLUG));
  if (existing.length > 0) {
    console.log(`Ya existe "${SLUG}", no se vuelve a sembrar.`);
    return;
  }

  const [business] = await db
    .insert(businesses)
    .values({
      slug: SLUG,
      name: "Barbería Inti",
      description: "Cortes clásicos y modernos en Miraflores",
      address: "Av. Larco 123, Miraflores",
      phone: "+51987000111",
      yapeNumber: "987000111",
      slotStepMin: 15,
      minNoticeMin: 60,
    })
    .returning();
  const businessId = business!.id;

  await withTenant(businessId, async (tx) => {
    const svc = await tx
      .insert(services)
      .values([
        { businessId, name: "Corte clásico", durationMin: 45, priceCents: 3000, rebookAfterDays: 21 },
        {
          businessId,
          name: "Corte + barba",
          durationMin: 60,
          priceCents: 4500,
          depositCents: 1000,
          rebookAfterDays: 21,
        },
        { businessId, name: "Perfilado de barba", durationMin: 30, priceCents: 2000, rebookAfterDays: 14 },
      ])
      .returning();
    const team = await tx
      .insert(staff)
      .values([
        { businessId, name: "Carlos", role: "owner", color: "#f59e0b" },
        { businessId, name: "Diego", color: "#0ea5e9" },
      ])
      .returning();

    await tx
      .insert(staffServices)
      .values(team.flatMap((st) => svc.map((sv) => ({ businessId, staffId: st.id, serviceId: sv.id }))));

    // Martes a sábado, 10:00–14:00 y 15:00–20:00.
    await tx.insert(workingHours).values(
      team.flatMap((st) =>
        [2, 3, 4, 5, 6].flatMap((weekday) => [
          { businessId, staffId: st.id, weekday, startMin: 600, endMin: 840 },
          { businessId, staffId: st.id, weekday, startMin: 900, endMin: 1200 },
        ]),
      ),
    );
  });

  console.log(`Sembrado "${SLUG}".`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => client.end());
