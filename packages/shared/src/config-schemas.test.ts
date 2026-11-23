import { describe, expect, it } from "vitest";
import { businessSettingsSchema, serviceInputSchema, timeOffInputSchema, weeklyHoursSchema } from "./config-schemas";

const closed = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };

describe("weeklyHoursSchema", () => {
  it("acepta turnos partidos que no se tocan", () => {
    const ok = {
      ...closed,
      2: [
        { start: "10:00", end: "14:00" },
        { start: "15:00", end: "20:00" },
      ],
    };
    expect(weeklyHoursSchema.safeParse(ok).success).toBe(true);
  });
  it("acepta tramos contiguos (14:00 termina, 14:00 empieza)", () => {
    const ok = {
      ...closed,
      2: [
        { start: "10:00", end: "14:00" },
        { start: "14:00", end: "18:00" },
      ],
    };
    expect(weeklyHoursSchema.safeParse(ok).success).toBe(true);
  });
  it("rechaza tramos superpuestos y tramos invertidos", () => {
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
  it("acepta un servicio válido", () => {
    expect(serviceInputSchema.safeParse(base).success).toBe(true);
  });
  it("rechaza adelanto mayor al precio y duraciones raras", () => {
    expect(serviceInputSchema.safeParse({ ...base, depositCents: 5000 }).success).toBe(false);
    expect(serviceInputSchema.safeParse({ ...base, durationMin: 42 }).success).toBe(false);
  });
});

describe("timeOffInputSchema", () => {
  it("rechaza un descanso que termina antes de empezar", () => {
    const r = timeOffInputSchema.safeParse({
      staffId: "s",
      startsAt: "2026-12-01T15:00:00Z",
      endsAt: "2026-12-01T14:00:00Z",
    });
    expect(r.success).toBe(false);
  });
});

describe("businessSettingsSchema", () => {
  const base = { name: "Barbería Inti", slug: "barberia-inti", minNoticeMin: 60, maxAdvanceDays: 30, slotStepMin: 15 };
  it("normaliza el Yape y rechaza intervalos no permitidos", () => {
    expect(businessSettingsSchema.parse({ ...base, yapeNumber: "987 000 111" }).yapeNumber).toBe("987000111");
    expect(businessSettingsSchema.safeParse({ ...base, slotStepMin: 7 }).success).toBe(false);
    expect(businessSettingsSchema.safeParse({ ...base, slug: "Barbería Inti" }).success).toBe(false);
  });
});
