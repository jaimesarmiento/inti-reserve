import { like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Booking, ManagedBooking, Service } from "@inti-reserve/shared";
import { client, db } from "../db/client";
import { businesses, user } from "../db/schema";
import { bookingCode, readBookingCode } from "../lib/booking-links";
import { RUN, anonymous, at, closedWeek, nextWeekday, signUp, type Client } from "../test/http";
import type { StaffOut } from "./panel/config";

describe("booking links", () => {
  const business = "6f1c9a52-6b0e-4a7e-9a3e-1d2c3b4a5f60";
  const booking = "0b8e7d6c-5a4f-4e3d-8c2b-1a0f9e8d7c6b";

  it("round-trips the ids and rejects any change", () => {
    const code = bookingCode(business, booking);
    expect(code).toMatch(/^[A-Za-z0-9_-]{66}$/);
    expect(readBookingCode(code)).toEqual({ businessId: business, bookingId: booking });

    const flipped = code.slice(0, 30) + (code[30] === "A" ? "B" : "A") + code.slice(31);
    // Even the last character, whose spare bits do not change the decoded bytes.
    const lastChar = code.slice(0, 65) + (code[65] === "A" ? "B" : "A");
    expect(readBookingCode(lastChar)).toBeNull();
    expect(readBookingCode(flipped)).toBeNull();
    expect(readBookingCode(code.slice(0, 65))).toBeNull();
    expect(readBookingCode("not-a-code")).toBeNull();
  });
});

/**
 * A customer manages their own booking through /cita/<code>, against a real
 * Postgres. Skipped without DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("manage a booking through its link", () => {
  const slug = `test-${RUN}-cita`;
  const tuesday = nextWeekday(2);
  let owner: Client;
  let staffId: string;
  let service: Service & { id: string };
  let phoneSeq = 0;

  const book = async (time: string) => {
    const res = await anonymous().json<{ booking: Booking }>("POST", `/api/public/${slug}/bookings`, {
      serviceId: service.id,
      staffId,
      startsAt: at(tuesday, time),
      customer: { name: "Clienta", phone: `98760${String(++phoneSeq).padStart(4, "0")}` },
    });
    expect(res.status).toBe(201);
    return res.body.booking;
  };
  const get = (code: string) => anonymous().json<{ booking: ManagedBooking }>("GET", `/api/bookings/${code}`);
  const slotsFor = async (code: string) =>
    (await anonymous().json<{ slots: string[] }>("GET", `/api/bookings/${code}/availability?date=${tuesday}`)).body
      .slots;

  beforeAll(async () => {
    owner = await signUp("cita-owner");
    expect(
      (
        await owner.json("POST", "/api/account/onboarding", {
          businessName: "Barbería Enlaces",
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
  });

  afterAll(async () => {
    await db.delete(businesses).where(like(businesses.slug, `test-${RUN}-%`));
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
    await client.end();
  });

  it("the booking carries its link code, and the link shows it", async () => {
    const booking = await book("09:00");
    expect(booking.manageCode).toMatch(/^[A-Za-z0-9_-]{66}$/);

    const res = await get(booking.manageCode!);
    expect(res.status).toBe(200);
    expect(res.body.booking).toMatchObject({
      status: "confirmed",
      serviceName: "Corte",
      staffName: "Rosa",
      canChange: true,
      business: { name: "Barbería Enlaces", slug },
    });

    // The panel gets the same code, to put it in reminders.
    const list = await owner.json<{ bookings: Booking[] }>("GET", `/api/panel/bookings?from=${tuesday}&to=${tuesday}`);
    expect(list.body.bookings.find((b) => b.id === booking.id)?.manageCode).toBe(booking.manageCode);
  });

  it("an altered link finds nothing", async () => {
    const booking = await book("09:30");
    const code = booking.manageCode!;
    const altered = code.slice(0, -1) + (code.endsWith("A") ? "B" : "A");
    expect((await get(altered)).status).toBe(404);
    expect((await anonymous().json("POST", `/api/bookings/${altered}/cancel`)).status).toBe(404);
  });

  it("offers the booking's own time as free, so it can move a little", async () => {
    const booking = await book("10:00");
    const slots = await slotsFor(booking.manageCode!);
    expect(slots).toContain(at(tuesday, "10:00"));
    expect(slots).toContain(at(tuesday, "10:15"));
    // The 9:00 and 9:30 bookings of other customers are still taken.
    expect(slots).not.toContain(at(tuesday, "09:00"));
  });

  it("reschedules to a free time and releases the previous one", async () => {
    const booking = await book("11:00");
    const moved = await anonymous().json<{ booking: ManagedBooking }>(
      "POST",
      `/api/bookings/${booking.manageCode}/reschedule`,
      { startsAt: at(tuesday, "12:00") },
    );
    expect(moved.status).toBe(200);
    expect(moved.body.booking.startsAt).toBe(at(tuesday, "12:00"));

    const other = await book("11:00"); // the old time is free again
    expect(other.startsAt).toBe(at(tuesday, "11:00"));

    const taken = await anonymous().json<{ error: string }>("POST", `/api/bookings/${booking.manageCode}/reschedule`, {
      startsAt: at(tuesday, "09:00"),
    });
    expect(taken.status).toBe(409);
  });

  it("cancels, and then the link can no longer change it", async () => {
    const booking = await book("12:30");
    const cancelled = await anonymous().json<{ booking: ManagedBooking }>(
      "POST",
      `/api/bookings/${booking.manageCode}/cancel`,
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking).toMatchObject({ status: "cancelled", canChange: false });

    expect((await anonymous().json("POST", `/api/bookings/${booking.manageCode}/cancel`)).status).toBe(409);
    const reschedule = await anonymous().json<{ error: string }>(
      "POST",
      `/api/bookings/${booking.manageCode}/reschedule`,
      { startsAt: at(tuesday, "10:30") },
    );
    expect(reschedule.status).toBe(409);
    expect(reschedule.body.error).toBe("Esta cita ya no se puede cambiar.");
  });
});
