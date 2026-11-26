import { describe, expect, it } from "vitest";
import { businessSettingsSchema, serviceInputSchema, timeOffInputSchema, weeklyHoursSchema } from "./config-schemas";

const closed = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };

describe("weeklyHoursSchema", () => {
  it("accepts split shifts that do not touch", () => {
    const ok = {
      ...closed,
      2: [
        { start: "10:00", end: "14:00" },
        { start: "15:00", end: "20:00" },
      ],
    };
    expect(weeklyHoursSchema.safeParse(ok).success).toBe(true);
  });
  it("accepts adjacent ranges (one ends at 14:00, the next starts at 14:00)", () => {
    const ok = {
      ...closed,
      2: [
        { start: "10:00", end: "14:00" },
        { start: "14:00", end: "18:00" },
      ],
    };
    expect(weeklyHoursSchema.safeParse(ok).success).toBe(true);
  });
  it("rejects overlapping and inverted ranges", () => {
    expect(
      weeklyHoursSchema.safeParse({
        ...closed,
        2: [
          { start: "10:00", end: "14:00" },
          { start: "13:00", end: "18:00" },
        ],
      }).success,
    ).toBe(false);
    expect(weeklyHoursSchema.safeParse({ ...closed, 2: [{ start: "18:00", end: "10:00" }] }).success).toBe(false);
  });
});

describe("serviceInputSchema", () => {
  const base = { name: "Corte", durationMin: 45, priceCents: 3000, depositCents: 0, active: true };
  it("accepts a valid service", () => {
    expect(serviceInputSchema.safeParse(base).success).toBe(true);
  });
  it("rejects a deposit above the price and odd durations", () => {
    expect(serviceInputSchema.safeParse({ ...base, depositCents: 5000 }).success).toBe(false);
    expect(serviceInputSchema.safeParse({ ...base, durationMin: 42 }).success).toBe(false);
  });
});

describe("timeOffInputSchema", () => {
  it("rejects time off that ends before it starts", () => {
    const r = timeOffInputSchema.safeParse({
      staffId: "s",
      startsAt: "2026-12-01T15:00:00Z",
      endsAt: "2026-12-01T14:00:00Z",
    });
    expect(r.success).toBe(false);
  });
});

describe("businessSettingsSchema", () => {
  const base = {
    name: "Barbería Inti",
    slug: "barberia-inti",
    minNoticeMin: 60,
    maxAdvanceDays: 30,
    slotStepMin: 15,
    depositPolicy: "always" as const,
    depositHoldMin: 120,
  };
  it("normalizes the Yape number and rejects unsupported slot steps", () => {
    expect(businessSettingsSchema.safeParse({ ...base, depositHoldMin: 45 }).success).toBe(false);
    expect(businessSettingsSchema.safeParse({ ...base, depositPolicy: "sometimes" }).success).toBe(false);
    expect(businessSettingsSchema.parse({ ...base, yapeNumber: "987 000 111" }).yapeNumber).toBe("987000111");
    expect(businessSettingsSchema.safeParse({ ...base, slotStepMin: 7 }).success).toBe(false);
    expect(businessSettingsSchema.safeParse({ ...base, slug: "Barbería Inti" }).success).toBe(false);
  });
});
