import { addDays, localDateOf, zonedToUtc } from "@inti-reserve/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demoApi } from "./demo";

const TZ = "America/Lima";
const FIRST_VISIT = new Date("2026-11-24T14:00:00.000Z"); // Tuesday, 9:00 a.m. in Lima

/** Moves the clock; only Date is faked, so the demo's simulated latency still runs. */
const at = (date: Date) => vi.setSystemTime(date);
const later = (days: number, hours = 0) => new Date(FIRST_VISIT.getTime() + (days * 24 + hours) * 3_600_000);

const today = () => localDateOf(Date.now(), TZ);
const customService = async () =>
  (await demoApi.getDashboard()).services.some((s) => s.name === "Servicio del visitante");

/** The demo looks alive: bookings today, and nothing in the past still waiting to happen. */
async function expectCurrentAgenda() {
  const day = today();
  const bookings = await demoApi.listBookings(addDays(day, -60), addDays(day, 14));
  expect(bookings.filter((b) => localDateOf(Date.parse(b.startsAt), TZ) === day).length).toBeGreaterThan(0);
  const startOfToday = zonedToUtc(day, 0, TZ);
  const stale = bookings.filter(
    (b) => (b.status === "confirmed" || b.status === "pending_deposit") && Date.parse(b.endsAt) < startOfToday,
  );
  expect(stale).toEqual([]);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(FIRST_VISIT);
});
afterEach(() => vi.useRealTimers());

describe("demo data over time", () => {
  beforeEach(async () => {
    await demoApi.saveService(undefined, {
      name: "Servicio del visitante",
      durationMin: 30,
      priceCents: 2000,
      depositCents: 0,
      active: true,
    });
  });

  it("keeps a visitor's changes for the rest of the day", async () => {
    at(later(0, 14)); // 11:00 p.m. the same day
    expect(await customService()).toBe(true);
    await expectCurrentAgenda();
  });

  it.each([
    ["the next morning", later(1)],
    ["three days later", later(3)],
    ["a month later", later(30)],
  ])("starts again with a current agenda %s", async (_, when) => {
    at(when);
    expect(await customService()).toBe(false);
    await expectCurrentAgenda();
  });
});

it("regenerates data saved before the demo recorded its day", async () => {
  await demoApi.getDashboard();
  const key = Object.keys(localStorage).find((k) => k.startsWith("inti-reserve:demo:"))!;
  const saved = JSON.parse(localStorage.getItem(key)!);
  delete saved.seededOn;
  localStorage.setItem(key, JSON.stringify(saved));

  at(later(10));
  await expectCurrentAgenda();
});
