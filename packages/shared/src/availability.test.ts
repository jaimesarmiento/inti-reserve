import { describe, expect, it } from "vitest";
import { computeSlots } from "./availability";
import { localTimeOf, zonedToUtc } from "./time";
import type { WeeklyHours } from "./types";

const TZ = "America/Lima"; // UTC-5, sin horario de verano
const empty: WeeklyHours = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
// 2026-11-24 es martes (2)
const hours: WeeklyHours = {
  ...empty,
  2: [
    { start: "09:00", end: "13:00" },
    { start: "14:00", end: "16:00" },
  ],
};
const DATE = "2026-11-24";
const longAgo = Date.parse("2026-01-01T00:00:00Z");

const times = (slots: number[]) => slots.map((s) => localTimeOf(s, TZ));

describe("zonedToUtc", () => {
  it("convierte hora de Lima a UTC", () => {
    expect(new Date(zonedToUtc(DATE, 9 * 60, TZ)).toISOString()).toBe("2026-11-24T14:00:00.000Z");
  });
  it("respeta horario de verano (Madrid)", () => {
    expect(new Date(zonedToUtc("2026-07-01", 10 * 60, "Europe/Madrid")).toISOString()).toBe("2026-07-01T08:00:00.000Z");
  });
});

describe("computeSlots", () => {
  const base = { date: DATE, timeZone: TZ, stepMin: 30, weeklyHours: hours, busy: [], now: longAgo, minNoticeMin: 0 };

  it("genera horarios dentro de cada tramo laboral, sin pasarse del cierre", () => {
    const slots = computeSlots({ ...base, durationMin: 60 });
    expect(times(slots)).toEqual([
      "09:00",
      "09:30",
      "10:00",
      "10:30",
      "11:00",
      "11:30",
      "12:00",
      "14:00",
      "14:30",
      "15:00",
    ]);
  });

  it("no ofrece nada en días sin horario", () => {
    expect(computeSlots({ ...base, date: "2026-11-23", durationMin: 30 })).toEqual([]);
  });

  it("excluye horarios que se superponen con citas, pero permite empezar justo al terminar otra", () => {
    const busy = [{ start: zonedToUtc(DATE, 10 * 60, TZ), end: zonedToUtc(DATE, 11 * 60, TZ) }];
    const slots = computeSlots({ ...base, durationMin: 60, busy });
    expect(times(slots)).toEqual(["09:00", "11:00", "11:30", "12:00", "14:00", "14:30", "15:00"]);
  });

  it("respeta la anticipación mínima", () => {
    const now = zonedToUtc(DATE, 10 * 60 + 5, TZ); // 10:05
    const slots = computeSlots({ ...base, durationMin: 30, now, minNoticeMin: 60 });
    expect(times(slots)[0]).toBe("11:30");
  });

  it("servicios largos que no caben en ningún tramo no ofrecen horarios", () => {
    expect(computeSlots({ ...base, durationMin: 300 })).toEqual([]);
  });
});
