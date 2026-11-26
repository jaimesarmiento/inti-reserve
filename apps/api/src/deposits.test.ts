import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Booking, BusinessSettingsInput, Service } from "@inti-reserve/shared";
import { client, db, withTenant } from "./db/client";
import { bookings, businesses, user } from "./db/schema";
import type { StaffOut } from "./routes/panel/config";
import { RUN, anonymous, at, closedWeek, nextWeekday, signUp, type Client } from "./test/http";

/**
 * Risk-based deposits and the release of unpaid slots, against a real
 * Postgres. Skipped without DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("deposit policy", () => {
  const slug = `test-${RUN}-dep`;
  const tuesday = nextWeekday(2);
  let owner: Client;
  let businessId: string;
  let staffId: string;
  let service: Service & { id: string };
  let phoneSeq = 0;

  const settings: BusinessSettingsInput = {
    name: "Barbería Depósitos",
    slug,
    yapeNumber: "987000111",
    minNoticeMin: 60,
    maxAdvanceDays: 30,
    slotStepMin: 15,
    depositPolicy: "new_or_no_show",
    depositHoldMin: 120,
  };
  const setPolicy = async (patch: Partial<BusinessSettingsInput>) =>
    expect((await owner.json("PATCH", "/api/panel/business", { ...settings, ...patch })).status).toBe(200);

  /** A new phone number per customer. */
  const nextPhone = () => `9870${String(++phoneSeq).padStart(5, "0")}`;

  async function bookOnline(time: string, phone = nextPhone(), extra: Record<string, unknown> = {}) {
    const res = await anonymous().json<{ booking: Booking }>("POST", `/api/public/${slug}/bookings`, {
      serviceId: service.id,
      staffId,
      startsAt: at(tuesday, time),
      customer: { name: "Cliente", phone },
      ...extra,
    });
    expect(res.status).toBe(201);
    return res.body.booking;
  }

  /** Sets a booking's outcome directly, to build a customer's history. */
  const setStatus = (id: string, status: Booking["status"]) =>
    withTenant(businessId, (tx) => tx.update(bookings).set({ status }).where(eq(bookings.id, id)));

  /** Makes the deposit's hold time run out. */
  const expireHold = (id: string) =>
    withTenant(businessId, (tx) =>
      tx
        .update(bookings)
        .set({ depositDueAt: new Date(Date.now() - 60_000) })
        .where(eq(bookings.id, id)),
    );

  const statusInPanel = async (id: string) =>
    (
      await owner.json<{ bookings: Booking[] }>("GET", `/api/panel/bookings?from=${tuesday}&to=${tuesday}`)
    ).body.bookings.find((b) => b.id === id)?.status;

  beforeAll(async () => {
    owner = await signUp("dep-owner");
    const created = await owner.json("POST", "/api/account/onboarding", {
      businessName: "Barbería Depósitos",
      slug,
      ownerName: "Rosa",
    });
    expect(created.status).toBe(201);
    const svc = await owner.json<{ service: Service & { id: string } }>("POST", "/api/panel/services", {
      name: "Corte",
      durationMin: 30,
      priceCents: 3000,
      depositCents: 1000,
      active: true,
    });
    service = svc.body.service;
    const team = await owner.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
    staffId = team.body.staff[0]!.id;
    await owner.json("PATCH", `/api/panel/staff/${staffId}`, {
      name: "Rosa",
      role: "owner",
      color: "#f59e0b",
      serviceIds: [service.id],
      weeklyHours: { ...closedWeek, 2: [{ start: "09:00", end: "19:00" }] },
    });
    const [biz] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.slug, slug));
    businessId = biz!.id;
    await setPolicy({});
  });

  afterAll(async () => {
    await db.delete(businesses).where(like(businesses.slug, `test-${RUN}-%`));
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
    await client.end();
  });

  it("asks a first-time customer for the deposit, due after the hold time", async () => {
    const before = Date.now();
    const booking = await bookOnline("09:00");
    expect(booking).toMatchObject({ status: "pending_deposit", depositCents: 1000 });
    const due = Date.parse(booking.depositDueAt!);
    expect(due).toBeGreaterThanOrEqual(before + 120 * 60_000 - 1000);
    expect(due).toBeLessThan(Date.now() + 121 * 60_000);
  });

  it("lets a returning customer without no-shows book with no deposit", async () => {
    const phone = nextPhone();
    const first = await bookOnline("09:30", phone);
    await setStatus(first.id, "completed");

    const again = await bookOnline("10:00", phone);
    expect(again).toMatchObject({ status: "confirmed", depositCents: 0, depositDueAt: null });
  });

  it("asks again a customer who missed a booking", async () => {
    const phone = nextPhone();
    const visit = await bookOnline("10:30", phone);
    await setStatus(visit.id, "completed");
    const missed = await bookOnline("11:00", phone);
    await setStatus(missed.id, "no_show");

    expect(await bookOnline("11:30", phone)).toMatchObject({ status: "pending_deposit", depositCents: 1000 });
  });

  it("only the panel can waive the deposit", async () => {
    const online = await bookOnline("12:00", nextPhone(), { waiveDeposit: true });
    expect(online.status).toBe("pending_deposit");

    const panel = await owner.json<{ booking: Booking }>("POST", "/api/panel/bookings", {
      serviceId: service.id,
      staffId,
      startsAt: at(tuesday, "12:30"),
      customer: { name: "Cliente de confianza", phone: nextPhone() },
      waiveDeposit: true,
    });
    expect(panel.body.booking).toMatchObject({ status: "confirmed", depositCents: 0 });
  });

  it("asks no one when the policy is 'never'", async () => {
    await setPolicy({ depositPolicy: "never" });
    expect(await bookOnline("13:00")).toMatchObject({ status: "confirmed", depositCents: 0 });
    await setPolicy({});
  });

  it("asks no one when there is no Yape number to pay to", async () => {
    await setPolicy({ yapeNumber: undefined, depositPolicy: "always" });
    expect(await bookOnline("13:30")).toMatchObject({ status: "confirmed", depositCents: 0 });
    await setPolicy({});
  });

  it("releases the slot when the deposit is overdue", async () => {
    const booking = await bookOnline("14:00");
    const slots = async () =>
      (
        await anonymous().json<{ staff: { slots: string[] }[] }>(
          "GET",
          `/api/public/${slug}/availability?serviceId=${service.id}&date=${tuesday}`,
        )
      ).body.staff[0]!.slots;
    expect(await slots()).not.toContain(at(tuesday, "14:00"));

    await expireHold(booking.id);
    expect(await slots()).toContain(at(tuesday, "14:00"));
    expect(await statusInPanel(booking.id)).toBe("cancelled");
  });

  it("a paid deposit never expires", async () => {
    const booking = await bookOnline("15:00");
    await owner.json("PATCH", `/api/panel/bookings/${booking.id}`, { depositPaid: true });
    await expireHold(booking.id);
    expect(await statusInPanel(booking.id)).toBe("confirmed");
  });
});
