import { like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Booking, Service } from "@inti-reserve/shared";
import { client, db, withTenant } from "../db/client";
import { businesses, staff, user } from "../db/schema";
import type { StaffOut } from "./panel/config";
import { RUN, anonymous, at, closedWeek, nextWeekday, signUp, type Client } from "../test/http";

/**
 * Panel integration tests against a real Postgres (migrations applied and a
 * non-superuser role, so RLS applies). Skipped without DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("API del panel", () => {
  let owner: Client;
  let ownerStaffId: string;
  let service: Service & { id: string };
  let ownerTimeOffId: string;
  const slug = `test-${RUN}-salon`;
  const tuesday = nextWeekday(2);

  beforeAll(async () => {
    owner = await signUp("owner");
    const created = await owner.json("POST", "/api/account/onboarding", {
      businessName: "Salón de Prueba",
      slug,
      ownerName: "Rosa",
    });
    expect(created.status).toBe(201);

    const svc = await owner.json<{ service: Service & { id: string } }>("POST", "/api/panel/services", {
      name: "Manicure",
      durationMin: 60,
      priceCents: 4000,
      depositCents: 1000,
      rebookAfterDays: 21,
      active: true,
    });
    expect(svc.status).toBe(201);
    service = svc.body.service;

    const team = await owner.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
    ownerStaffId = team.body.staff[0]!.id;
    // Rosa does manicures on Tuesdays from 10:00 to 14:00.
    const saved = await owner.json("PATCH", `/api/panel/staff/${ownerStaffId}`, {
      name: "Rosa",
      role: "owner",
      color: "#f59e0b",
      serviceIds: [service.id],
      weeklyHours: { ...closedWeek, 2: [{ start: "10:00", end: "14:00" }] },
    });
    expect(saved.status).toBe(200);

    // A Yape number is needed to ask for deposits.
    const settings = await owner.json("PATCH", "/api/panel/business", {
      name: "Salón de Prueba",
      slug,
      yapeNumber: "987000111",
      minNoticeMin: 60,
      maxAdvanceDays: 30,
      slotStepMin: 15,
      depositPolicy: "always",
      depositHoldMin: 120,
    });
    expect(settings.status).toBe(200);
  });

  afterAll(async () => {
    await db.delete(businesses).where(like(businesses.slug, `test-${RUN}-%`));
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
    await client.end();
  });

  describe("account and onboarding", () => {
    it("answers 401 on the panel without a session", async () => {
      expect((await anonymous().json("GET", "/api/panel/bookings?from=2026-01-01&to=2026-01-02")).status).toBe(401);
    });

    it("/me returns the business and the role", async () => {
      const me = await owner.json<{ businesses: { slug: string; role: string }[] }>("GET", "/api/account/me");
      expect(me.body.businesses).toEqual([expect.objectContaining({ slug, role: "owner" })]);
    });

    it("an account without a business gets 403 NO_BUSINESS and can onboard; slugs are unique", async () => {
      const newcomer = await signUp("newcomer");
      const panel = await newcomer.json<{ code: string }>("GET", "/api/panel/business");
      expect(panel).toEqual({ status: 403, body: expect.objectContaining({ code: "NO_BUSINESS" }) });

      const taken = await newcomer.json("GET", `/api/account/slug-availability?slug=${slug}`);
      expect(taken.body).toEqual({ available: false });
      const dup = await newcomer.json("POST", "/api/account/onboarding", {
        businessName: "Otro",
        slug,
        ownerName: "Leo",
      });
      expect(dup.status).toBe(409);
    });

    it("does not allow a second business for the same account", async () => {
      const again = await owner.json("POST", "/api/account/onboarding", {
        businessName: "Otro más",
        slug: `test-${RUN}-second`,
        ownerName: "Rosa",
      });
      expect(again.status).toBe(409);
    });
  });

  describe("agenda", () => {
    let booking: Booking;

    it("the public page offers the service and its slots", async () => {
      const pub = await anonymous().json<{ services: { name: string }[] }>("GET", `/api/public/${slug}`);
      expect(pub.body.services.map((s) => s.name)).toEqual(["Manicure"]);
      const av = await anonymous().json<{ staff: { slots: string[] }[] }>(
        "GET",
        `/api/public/${slug}/availability?serviceId=${service.id}&date=${tuesday}`,
      );
      expect(av.body.staff[0]!.slots.slice(0, 2)).toEqual([at(tuesday, "10:00"), at(tuesday, "10:15")]);
    });

    it("creates a booking from the panel; with a deposit it stays pending", async () => {
      const res = await owner.json<{ booking: Booking }>("POST", "/api/panel/bookings", {
        serviceId: service.id,
        staffId: ownerStaffId,
        startsAt: at(tuesday, "10:00"),
        customer: { name: "Clienta Uno", phone: "987 000 001", marketingConsent: true },
      });
      expect(res.status).toBe(201);
      booking = res.body.booking;
      expect(booking).toMatchObject({ status: "pending_deposit", priceCents: 4000, depositCents: 1000 });
    });

    it("rejects an overlapping booking (409) and one outside working hours (409)", async () => {
      const base = { serviceId: service.id, staffId: ownerStaffId, customer: { name: "Otra", phone: "987000002" } };
      expect(
        (await owner.json("POST", "/api/panel/bookings", { ...base, startsAt: at(tuesday, "10:30") })).status,
      ).toBe(409);
      expect(
        (await owner.json("POST", "/api/panel/bookings", { ...base, startsAt: at(tuesday, "13:30") })).status,
      ).toBe(409);
    });

    it("receiving the deposit confirms the booking", async () => {
      const res = await owner.json<{ booking: Booking }>("PATCH", `/api/panel/bookings/${booking.id}`, {
        depositPaid: true,
      });
      expect(res.body.booking).toMatchObject({ status: "confirmed", depositPaid: true });
    });

    it("does not allow marking attendance before the start time", async () => {
      const res = await owner.json("PATCH", `/api/panel/bookings/${booking.id}`, { status: "completed" });
      expect(res.status).toBe(409);
    });

    it("records when the reminder was sent, and can undo it", async () => {
      const path = `/api/panel/bookings/${booking.id}`;
      const sent = await owner.json<{ booking: Booking }>("PATCH", path, { reminded: true });
      expect(sent.status).toBe(200);
      expect(Date.now() - Date.parse(sent.body.booking.reminderSentAt!)).toBeLessThan(60_000);

      const undone = await owner.json<{ booking: Booking }>("PATCH", path, { reminded: false });
      expect(undone.body.booking.reminderSentAt).toBeNull();

      // Reminded again: the reschedule below must clear it.
      await owner.json("PATCH", path, { reminded: true });
    });

    it("reschedules to a free slot and frees the previous one", async () => {
      const moved = await owner.json<{ booking: Booking }>("POST", `/api/panel/bookings/${booking.id}/reschedule`, {
        staffId: ownerStaffId,
        startsAt: at(tuesday, "12:00"),
      });
      expect(moved.status).toBe(200);
      expect(moved.body.booking.startsAt).toBe(at(tuesday, "12:00"));
      // A reminder with the old time no longer counts.
      expect(moved.body.booking.reminderSentAt).toBeNull();

      const av = await owner.json<{ staff: { slots: string[] }[] }>(
        "GET",
        `/api/panel/availability?serviceId=${service.id}&date=${tuesday}`,
      );
      expect(av.body.staff[0]!.slots).toContain(at(tuesday, "10:00"));
      expect(av.body.staff[0]!.slots).not.toContain(at(tuesday, "12:00"));
    });

    it("lists bookings in range and summarizes customers", async () => {
      const list = await owner.json<{ bookings: Booking[] }>(
        "GET",
        `/api/panel/bookings?from=${tuesday}&to=${tuesday}`,
      );
      expect(list.body.bookings.map((b) => b.id)).toEqual([booking.id]);
      const customers = await owner.json<{ customers: { name: string; nextBooking?: string }[] }>(
        "GET",
        "/api/panel/customers",
      );
      expect(customers.body.customers).toEqual([
        expect.objectContaining({ name: "Clienta Uno", nextBooking: at(tuesday, "12:00") }),
      ]);
    });

    it("time off returns the bookings that must be moved, with their customer links", async () => {
      const res = await owner.json<{ id: string; conflicts: number; affected: Booking[] }>(
        "POST",
        "/api/panel/time-off",
        {
          staffId: ownerStaffId,
          startsAt: at(tuesday, "11:30"),
          endsAt: at(tuesday, "13:00"),
          reason: "Trámite",
        },
      );
      expect(res.status).toBe(201);
      expect(res.body.conflicts).toBe(1);
      expect(res.body.affected).toEqual([
        expect.objectContaining({ startsAt: at(tuesday, "12:00"), manageCode: expect.any(String) }),
      ]);
      ownerTimeOffId = res.body.id;
    });
  });

  describe("role permissions", () => {
    let staffUser: Client;

    beforeAll(async () => {
      staffUser = await signUp("staff-member");
      const [biz] = await db.select({ businessId: businesses.id }).from(businesses).where(like(businesses.slug, slug));
      const businessId = biz!.businessId;
      const [u] = await db
        .select({ id: user.id })
        .from(user)
        .where(like(user.email, `staff-member-${RUN}%`));
      // Until the invitation flow exists, the account is linked directly in the database.
      await withTenant(businessId, (tx) =>
        tx.insert(staff).values({ businessId, userId: u!.id, name: "Leo", role: "staff" }),
      );
    });

    it("a staff member sees the agenda but cannot change the configuration", async () => {
      expect((await staffUser.json("GET", "/api/panel/staff")).status).toBe(200);
      const res = await staffUser.json("POST", "/api/panel/services", {
        name: "Pedicure",
        durationMin: 45,
        priceCents: 3000,
        depositCents: 0,
        active: true,
      });
      expect(res.status).toBe(403);
    });

    it("a staff member cannot modify other people's bookings", async () => {
      const list = await staffUser.json<{ bookings: Booking[] }>(
        "GET",
        `/api/panel/bookings?from=${tuesday}&to=${tuesday}`,
      );
      const foreign = list.body.bookings[0]!;
      expect((await staffUser.json("PATCH", `/api/panel/bookings/${foreign.id}`, { status: "cancelled" })).status).toBe(
        403,
      );
      expect((await staffUser.json("PATCH", `/api/panel/bookings/${foreign.id}`, { reminded: true })).status).toBe(403);
    });

    it("a staff member can block their own time, but not someone else's", async () => {
      const me = await staffUser.json<{ businesses: { staffId: string }[] }>("GET", "/api/account/me");
      const ownId = me.body.businesses[0]!.staffId;
      const block = (staffId: string) =>
        staffUser.json("POST", "/api/panel/time-off", {
          staffId,
          startsAt: at(tuesday, "18:00"),
          endsAt: at(tuesday, "19:00"),
          reason: "Imprevisto",
        });
      expect((await block(ownId)).status).toBe(201);
      expect((await block(ownerStaffId)).status).toBe(403);
      // Nor remove the owner's.
      expect((await staffUser.json("DELETE", `/api/panel/time-off/${ownerTimeOffId}`)).status).toBe(404);
    });

    it("a business cannot be left without an owner", async () => {
      const res = await owner.json("PATCH", `/api/panel/staff/${ownerStaffId}`, {
        name: "Rosa",
        role: "admin",
        color: "#f59e0b",
        serviceIds: [service.id],
        weeklyHours: closedWeek,
      });
      expect(res.status).toBe(409);
    });
  });

  describe("tenant isolation", () => {
    let other: Client;

    beforeAll(async () => {
      other = await signUp("other-business");
      await other.json("POST", "/api/account/onboarding", {
        businessName: "Otro Negocio",
        slug: `test-${RUN}-other-business`,
        ownerName: "Max",
      });
    });

    it("does not see another business's bookings, customers or services", async () => {
      const bookingsRes = await other.json<{ bookings: Booking[] }>(
        "GET",
        `/api/panel/bookings?from=${tuesday}&to=${tuesday}`,
      );
      expect(bookingsRes.body.bookings).toEqual([]);
      expect((await other.json<{ customers: unknown[] }>("GET", "/api/panel/customers")).body.customers).toEqual([]);
      expect((await other.json<{ services: unknown[] }>("GET", "/api/panel/services")).body.services).toEqual([]);
    });

    it("cannot touch a foreign booking even knowing its id (RLS hides it: 404)", async () => {
      const foreign = (
        await owner.json<{ bookings: Booking[] }>("GET", `/api/panel/bookings?from=${tuesday}&to=${tuesday}`)
      ).body.bookings[0]!;
      expect((await other.json("PATCH", `/api/panel/bookings/${foreign.id}`, { status: "cancelled" })).status).toBe(
        404,
      );
    });

    it("cannot pick a business it does not belong to with X-Business-Id", async () => {
      const [biz] = await db.select({ id: businesses.id }).from(businesses).where(like(businesses.slug, slug));
      const res = await other.json("GET", "/api/panel/bookings?from=2026-01-01&to=2026-01-02", undefined, {
        "x-business-id": biz!.id,
      });
      expect(res.status).toBe(403);
    });

    it("cannot assign another business's services", async () => {
      const team = await other.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
      const res = await other.json("PATCH", `/api/panel/staff/${team.body.staff[0]!.id}`, {
        name: "Max",
        role: "owner",
        color: "#0ea5e9",
        serviceIds: [service.id],
        weeklyHours: closedWeek,
      });
      expect(res.status).toBe(400);
    });
  });
});
