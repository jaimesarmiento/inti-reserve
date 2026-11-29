import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Booking, Customer, ManagedBooking, Service } from "@inti-reserve/shared";
import { client, db, withTenant } from "../db/client";
import { businesses, staff, user } from "../db/schema";
import { RUN, anonymous, at, closedWeek, nextWeekday, signUp, type Client } from "../test/http";
import type { StaffOut } from "./panel/config";

/**
 * Consent and erasure of customer data (Peru's Law 29733), against a real
 * Postgres. Skipped without DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("customer privacy", () => {
  const slug = `test-${RUN}-priv`;
  const tuesday = nextWeekday(2);
  let owner: Client;
  let barber: Client & { email: string };
  let staffId: string;
  let service: Service & { id: string };

  const book = async (time: string, phone: string, marketingConsent: boolean) => {
    const res = await anonymous().json<{ booking: Booking }>("POST", `/api/public/${slug}/bookings`, {
      serviceId: service.id,
      staffId,
      startsAt: at(tuesday, time),
      customer: { name: "Clienta Privada", phone, marketingConsent },
    });
    expect(res.status).toBe(201);
    return res.body.booking;
  };
  const customersList = async () =>
    (await owner.json<{ customers: (Customer & { visits: number })[] }>("GET", "/api/panel/customers")).body.customers;

  beforeAll(async () => {
    owner = await signUp("priv-owner");
    expect(
      (
        await owner.json("POST", "/api/account/onboarding", {
          businessName: "Barbería Privada",
          slug,
          ownerName: "Rosa",
        })
      ).status,
    ).toBe(201);
    service = (
      await owner.json<{ service: Service & { id: string } }>("POST", "/api/panel/services", {
        name: "Corte",
        durationMin: 30,
        priceCents: 3000,
        depositCents: 0,
        active: true,
      })
    ).body.service;
    staffId = (await owner.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff")).body.staff[0]!.id;
    await owner.json("PATCH", `/api/panel/staff/${staffId}`, {
      name: "Rosa",
      role: "owner",
      color: "#f59e0b",
      serviceIds: [service.id],
      weeklyHours: { ...closedWeek, 2: [{ start: "09:00", end: "13:00" }] },
    });

    // A staff member who signs in to the panel.
    barber = await signUp("priv-barber");
    const [biz] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, slug));
    const [u] = await db.select({ id: user.id }).from(user).where(eq(user.email, barber.email));
    await withTenant(biz!.id, (tx) =>
      tx.insert(staff).values({ businessId: biz!.id, userId: u!.id, name: "Leo", role: "staff" }),
    );
  });

  afterAll(async () => {
    await db.delete(businesses).where(like(businesses.slug, `test-${RUN}-%`));
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
    await client.end();
  });

  it("keeps when consent was given, and clears it when withdrawn from the panel", async () => {
    await book("09:00", "987100001", true);
    const customer = (await customersList()).find((c) => c.phone === "+51987100001")!;
    expect(customer.marketingConsent).toBe(true);
    expect(Date.now() - Date.parse(customer.consentAt!)).toBeLessThan(60_000);

    // Anyone on the team can record that the customer asked to stop.
    const res = await barber.json<{ customer: Customer }>("PATCH", `/api/panel/customers/${customer.id}/consent`, {
      marketingConsent: false,
    });
    expect(res.status).toBe(200);
    expect(res.body.customer.marketingConsent).toBe(false);
    expect(res.body.customer.consentAt).toBeUndefined();
  });

  it("lets the customer opt out and back in from their booking link", async () => {
    const booking = await book("09:30", "987100002", true);
    const optOut = await anonymous().json<{ booking: ManagedBooking }>(
      "POST",
      `/api/bookings/${booking.manageCode}/consent`,
      { marketingConsent: false },
    );
    expect(optOut.status).toBe(200);
    expect(optOut.body.booking.marketingConsent).toBe(false);
    expect((await customersList()).find((c) => c.phone === "+51987100002")!.marketingConsent).toBe(false);

    const optIn = await anonymous().json<{ booking: ManagedBooking }>(
      "POST",
      `/api/bookings/${booking.manageCode}/consent`,
      { marketingConsent: true },
    );
    expect(optIn.body.booking.marketingConsent).toBe(true);
  });

  it("erases a customer's personal data but keeps their visits as anonymous", async () => {
    const booking = await book("10:00", "987100003", true);
    const customer = (await customersList()).find((c) => c.phone === "+51987100003")!;

    // Not while a booking is upcoming.
    const blocked = await owner.json<{ error: string }>("DELETE", `/api/panel/customers/${customer.id}`);
    expect(blocked.status).toBe(409);

    // A staff member cannot erase customers.
    expect((await barber.json("DELETE", `/api/panel/customers/${customer.id}`)).status).toBe(403);

    await owner.json("PATCH", `/api/panel/bookings/${booking.id}`, { status: "cancelled" });
    expect((await owner.json("DELETE", `/api/panel/customers/${customer.id}`)).status).toBe(204);

    const after = await customersList();
    expect(after.some((c) => c.phone === "+51987100003")).toBe(false);
    const list = await owner.json<{ bookings: Booking[] }>("GET", `/api/panel/bookings?from=${tuesday}&to=${tuesday}`);
    const moved = list.body.bookings.find((b) => b.id === booking.id)!;
    expect(after.find((c) => c.id === moved.customerId)).toMatchObject({ name: "Cliente de paso" });
    expect((await owner.json("DELETE", `/api/panel/customers/${customer.id}`)).status).toBe(404);
  });
});
