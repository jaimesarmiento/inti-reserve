import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Booking, Customer, Service } from "@inti-reserve/shared";
import { client, db, withTenant } from "./db/client";
import { businesses, staff, user } from "./db/schema";
import type { StaffOut } from "./routes/panel/config";
import { RUN, closedWeek, signUp, type Client } from "./test/http";

/**
 * "Atender ahora" (walk-ins) against a real Postgres. Skipped without DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("walk-ins", () => {
  const slug = `test-${RUN}-walkin`;
  let owner: Client;
  let barber: Client & { email: string };
  let businessId: string;
  let service: Service & { id: string };
  let rosaId: string;
  let leoId: string;
  let anaId: string;

  const walkIn = (as: Client, body: Record<string, unknown>) =>
    as.json<{ booking: Booking; error?: string }>("POST", "/api/panel/walk-ins", { serviceId: service.id, ...body });
  const customersList = async () =>
    (await owner.json<{ customers: (Customer & { visits: number })[] }>("GET", "/api/panel/customers")).body.customers;

  async function addStaff(name: string) {
    const res = await owner.json<{ staff: StaffOut }>("POST", "/api/panel/staff", {
      name,
      role: "staff",
      color: "#0ea5e9",
      serviceIds: [service.id],
      // Closed all week: walk-ins do not depend on working hours.
      weeklyHours: closedWeek,
    });
    return res.body.staff.id;
  }

  beforeAll(async () => {
    owner = await signUp("walkin-owner");
    const created = await owner.json("POST", "/api/account/onboarding", {
      businessName: "Barbería Sin Cita",
      slug,
      ownerName: "Rosa",
    });
    expect(created.status).toBe(201);
    service = (
      await owner.json<{ service: Service & { id: string } }>("POST", "/api/panel/services", {
        name: "Corte",
        durationMin: 30,
        priceCents: 3000,
        depositCents: 1000,
        active: true,
      })
    ).body.service;
    const team = await owner.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
    rosaId = team.body.staff[0]!.id;
    await owner.json("PATCH", `/api/panel/staff/${rosaId}`, {
      name: "Rosa",
      role: "owner",
      color: "#f59e0b",
      serviceIds: [service.id],
      weeklyHours: closedWeek,
    });
    leoId = await addStaff("Leo");
    anaId = await addStaff("Ana");

    // Leo signs in to the panel with the staff role.
    barber = await signUp("walkin-barber");
    const [biz] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, slug));
    businessId = biz!.id;
    const [u] = await db.select({ id: user.id }).from(user).where(eq(user.email, barber.email));
    await withTenant(businessId, (tx) => tx.update(staff).set({ userId: u!.id }).where(eq(staff.id, leoId)));
  });

  afterAll(async () => {
    await db.delete(businesses).where(like(businesses.slug, `test-${RUN}-%`));
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
    await client.end();
  });

  it("records an anonymous walk-in that starts now, already attended and without a deposit", async () => {
    const before = Date.now();
    const res = await walkIn(owner, { staffId: rosaId, name: "Señor de la gorra" });

    expect(res.status).toBe(201);
    const booking = res.body.booking;
    expect(booking).toMatchObject({ status: "completed", walkIn: true, depositCents: 0, notes: "Señor de la gorra" });
    expect(Date.parse(booking.startsAt)).toBeGreaterThan(before - 60_000);
    expect(Date.parse(booking.endsAt) - Date.parse(booking.startsAt)).toBe(30 * 60_000);

    const anonymous = (await customersList()).find((c) => c.id === booking.customerId)!;
    expect(anonymous).toMatchObject({ name: "Cliente de paso", marketingConsent: false });
    expect(anonymous.phone).toBeUndefined();
  });

  it("refuses a second walk-in for a staff member who is busy right now", async () => {
    const res = await walkIn(owner, { staffId: rosaId });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Ese profesional tiene otra cita en ese horario.");
  });

  it("reuses the single anonymous customer for every walk-in without a phone", async () => {
    const first = (await customersList()).filter((c) => !c.phone);
    const res = await walkIn(owner, { staffId: anaId });
    expect(res.status).toBe(201);

    const anonymous = (await customersList()).filter((c) => !c.phone);
    expect(anonymous).toHaveLength(1);
    expect(anonymous[0]!.id).toBe(first[0]!.id);
    expect(anonymous[0]!.visits).toBe(2);
  });

  it("with a phone, keeps the customer so they can be invited back, without ever revoking consent", async () => {
    // A staff member can register walk-ins in their own chair.
    const res = await walkIn(barber, {
      staffId: leoId,
      name: "Mario Paz",
      phone: "987 123 456",
      marketingConsent: true,
    });
    expect(res.status).toBe(201);
    const mario = (await customersList()).find((c) => c.phone === "+51987123456")!;
    expect(mario).toMatchObject({ name: "Mario Paz", marketingConsent: true });

    // Next time he comes in (another free chair), the name and consent are kept even if left blank.
    const otherChair = await addStaff("Ana 2");
    expect((await walkIn(owner, { staffId: otherChair, phone: "987123456" })).status).toBe(201);
    expect((await customersList()).find((c) => c.phone === "+51987123456")).toMatchObject({
      name: "Mario Paz",
      marketingConsent: true,
    });
  });

  it("a staff member cannot register a walk-in in someone else's chair", async () => {
    const res = await walkIn(barber, { staffId: rosaId });
    expect(res.status).toBe(403);
  });
});
