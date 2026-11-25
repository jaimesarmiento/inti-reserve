import { describe, expect, it } from "vitest";
import { rebookSuggestions } from "./rebooking";
import { peruMobileSchema } from "./schemas";
import type { Booking, Customer, Service } from "./types";

const TZ = "America/Lima";
const service: Service = {
  id: "s1",
  name: "Corte clásico",
  durationMin: 45,
  priceCents: 3000,
  depositCents: 0,
  rebookAfterDays: 21,
  active: true,
};
const customer = (id: string, marketingConsent = true): Customer => ({
  id,
  name: id,
  phone: "+51987654321",
  marketingConsent,
});
const booking = (customerId: string, startsAt: string, status: Booking["status"]): Booking => ({
  id: `${customerId}-${startsAt}`,
  businessId: "b1",
  staffId: "st1",
  serviceId: "s1",
  customerId,
  startsAt,
  endsAt: startsAt,
  status,
  priceCents: 3000,
  depositCents: 0,
  depositPaid: false,
  createdAt: startsAt,
});

const now = Date.parse("2026-11-23T15:00:00Z"); // 23 nov, 10:00 en Lima

describe("rebookSuggestions", () => {
  it("sugiere a quien ya cumplió el intervalo y excluye casos no aplicables", () => {
    const customers = [
      customer("atrasado"),
      customer("pronto"),
      customer("lejano"),
      customer("sin-permiso", false),
      customer("con-cita"),
    ];
    const bookings = [
      booking("atrasado", "2026-10-20T15:00:00Z", "completed"), // vence 10 nov
      booking("pronto", "2026-11-05T15:00:00Z", "completed"), // vence 26 nov
      booking("lejano", "2026-11-20T15:00:00Z", "completed"), // vence 11 dic
      booking("sin-permiso", "2026-10-01T15:00:00Z", "completed"),
      booking("con-cita", "2026-10-01T15:00:00Z", "completed"),
      booking("con-cita", "2026-11-28T15:00:00Z", "confirmed"),
    ];
    const result = rebookSuggestions(bookings, customers, [service], { now, timeZone: TZ, windowDays: 7 });
    expect(result.map((r) => [r.customer.id, r.dueDate, r.daysUntilDue])).toEqual([
      ["atrasado", "2026-11-10", -13],
      ["pronto", "2026-11-26", 3],
    ]);
  });

  it("usa la visita atendida más reciente, ignorando ausencias", () => {
    const bookings = [
      booking("c", "2026-09-01T15:00:00Z", "completed"),
      booking("c", "2026-11-01T15:00:00Z", "completed"),
      booking("c", "2026-11-15T15:00:00Z", "no_show"),
    ];
    const [r] = rebookSuggestions(bookings, [customer("c")], [service], { now, timeZone: TZ, windowDays: 7 });
    expect(r?.lastVisitDate).toBe("2026-11-01");
  });
});

describe("peruMobileSchema", () => {
  it.each(["987654321", "+51 987 654 321", "51987654321", "987-654-321"])("normaliza %s", (input) => {
    expect(peruMobileSchema.parse(input)).toBe("+51987654321");
  });
  it.each(["12345678", "887654321", "+1 987654321"])("rechaza %s", (input) => {
    expect(peruMobileSchema.safeParse(input).success).toBe(false);
  });
});

describe("slugSchema y slugify", () => {
  it("propone una dirección limpia a partir del nombre", async () => {
    const { slugify } = await import("./schemas");
    expect(slugify("Barbería El Estilo")).toBe("barberia-el-estilo");
    expect(slugify("  Uñas & Pestañas  ")).toBe("unas-pestanas");
  });

  it("rechaza direcciones reservadas por la app", async () => {
    const { slugSchema } = await import("./schemas");
    expect(slugSchema.safeParse("panel").success).toBe(false);
    expect(slugSchema.safeParse("entrar").success).toBe(false);
    expect(slugSchema.safeParse("barberia-inti").success).toBe(true);
  });
});
