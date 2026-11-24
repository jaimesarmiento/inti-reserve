import { like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Booking, Service } from "@inti-reserve/shared";
import { client, db, withTenant } from "../db/client";
import { businesses, staff, user } from "../db/schema";
import type { StaffOut } from "./panel/config";
import { RUN, anonymous, at, closedWeek, nextWeekday, signUp, type Client } from "../test/http";

/**
 * Tests de integración del panel contra un Postgres real (migraciones aplicadas
 * y un rol sin superusuario, para que RLS se aplique). Se omiten sin DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("API del panel", () => {
  let owner: Client;
  let ownerStaffId: string;
  let service: Service & { id: string };
  const slug = `test-${RUN}-salon`;
  const tuesday = nextWeekday(2);

  beforeAll(async () => {
    owner = await signUp("duena");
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
    // Rosa hace manicure los martes de 10:00 a 14:00.
    const saved = await owner.json("PATCH", `/api/panel/staff/${ownerStaffId}`, {
      name: "Rosa",
      role: "owner",
      color: "#f59e0b",
      serviceIds: [service.id],
      weeklyHours: { ...closedWeek, 2: [{ start: "10:00", end: "14:00" }] },
    });
    expect(saved.status).toBe(200);
  });

  afterAll(async () => {
    await db.delete(businesses).where(like(businesses.slug, `test-${RUN}-%`));
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
    await client.end();
  });

  describe("cuenta y alta de negocio", () => {
    it("sin sesión, el panel responde 401", async () => {
      expect((await anonymous().json("GET", "/api/panel/bookings?from=2026-01-01&to=2026-01-02")).status).toBe(401);
    });

    it("/me devuelve el negocio y el rol", async () => {
      const me = await owner.json<{ businesses: { slug: string; role: string }[] }>("GET", "/api/account/me");
      expect(me.body.businesses).toEqual([expect.objectContaining({ slug, role: "owner" })]);
    });

    it("una cuenta sin negocio recibe 403 NO_BUSINESS y puede darse de alta; la dirección es única", async () => {
      const nuevo = await signUp("nuevo");
      const panel = await nuevo.json<{ code: string }>("GET", "/api/panel/business");
      expect(panel).toEqual({ status: 403, body: expect.objectContaining({ code: "NO_BUSINESS" }) });

      const taken = await nuevo.json("GET", `/api/account/slug-disponible?slug=${slug}`);
      expect(taken.body).toEqual({ available: false });
      const dup = await nuevo.json("POST", "/api/account/onboarding", { businessName: "Otro", slug, ownerName: "Leo" });
      expect(dup.status).toBe(409);
    });

    it("no se puede crear un segundo negocio con la misma cuenta", async () => {
      const again = await owner.json("POST", "/api/account/onboarding", {
        businessName: "Otro más",
        slug: `test-${RUN}-otro`,
        ownerName: "Rosa",
      });
      expect(again.status).toBe(409);
    });
  });

  describe("agenda", () => {
    let booking: Booking;

    it("la página pública ofrece el servicio y sus horarios", async () => {
      const pub = await anonymous().json<{ services: { name: string }[] }>("GET", `/api/public/${slug}`);
      expect(pub.body.services.map((s) => s.name)).toEqual(["Manicure"]);
      const av = await anonymous().json<{ staff: { slots: string[] }[] }>(
        "GET",
        `/api/public/${slug}/availability?serviceId=${service.id}&date=${tuesday}`,
      );
      expect(av.body.staff[0]!.slots.slice(0, 2)).toEqual([at(tuesday, "10:00"), at(tuesday, "10:15")]);
    });

    it("crea una cita desde el panel; con adelanto queda pendiente", async () => {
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

    it("rechaza otra cita superpuesta (409) y fuera del horario laboral (409)", async () => {
      const base = { serviceId: service.id, staffId: ownerStaffId, customer: { name: "Otra", phone: "987000002" } };
      expect(
        (await owner.json("POST", "/api/panel/bookings", { ...base, startsAt: at(tuesday, "10:30") })).status,
      ).toBe(409);
      expect(
        (await owner.json("POST", "/api/panel/bookings", { ...base, startsAt: at(tuesday, "13:30") })).status,
      ).toBe(409);
    });

    it("recibir el adelanto confirma la cita", async () => {
      const res = await owner.json<{ booking: Booking }>("PATCH", `/api/panel/bookings/${booking.id}`, {
        depositPaid: true,
      });
      expect(res.body.booking).toMatchObject({ status: "confirmed", depositPaid: true });
    });

    it("no permite marcar asistencia antes de la hora", async () => {
      const res = await owner.json("PATCH", `/api/panel/bookings/${booking.id}`, { status: "completed" });
      expect(res.status).toBe(409);
    });

    it("reprograma a un hueco libre y libera el anterior", async () => {
      const moved = await owner.json<{ booking: Booking }>("POST", `/api/panel/bookings/${booking.id}/reschedule`, {
        staffId: ownerStaffId,
        startsAt: at(tuesday, "12:00"),
      });
      expect(moved.status).toBe(200);
      expect(moved.body.booking.startsAt).toBe(at(tuesday, "12:00"));

      const av = await owner.json<{ staff: { slots: string[] }[] }>(
        "GET",
        `/api/panel/availability?serviceId=${service.id}&date=${tuesday}`,
      );
      expect(av.body.staff[0]!.slots).toContain(at(tuesday, "10:00"));
      expect(av.body.staff[0]!.slots).not.toContain(at(tuesday, "12:00"));
    });

    it("lista las citas del rango y resume a los clientes", async () => {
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

    it("un descanso que pisa citas avisa cuántas hay que mover", async () => {
      const res = await owner.json<{ conflicts: number }>("POST", "/api/panel/time-off", {
        staffId: ownerStaffId,
        startsAt: at(tuesday, "11:30"),
        endsAt: at(tuesday, "13:00"),
        reason: "Trámite",
      });
      expect(res).toEqual({ status: 201, body: expect.objectContaining({ conflicts: 1 }) });
    });
  });

  describe("permisos por rol", () => {
    let staffUser: Client;

    beforeAll(async () => {
      staffUser = await signUp("profesional");
      const [biz] = await db.select({ businessId: businesses.id }).from(businesses).where(like(businesses.slug, slug));
      const businessId = biz!.businessId;
      const [u] = await db
        .select({ id: user.id })
        .from(user)
        .where(like(user.email, `profesional-${RUN}%`));
      // Hasta que exista el flujo de invitaciones, se vincula directamente en la base de datos.
      await withTenant(businessId, (tx) =>
        tx.insert(staff).values({ businessId, userId: u!.id, name: "Leo", role: "staff" }),
      );
    });

    it("un profesional ve la agenda pero no cambia la configuración", async () => {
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

    it("un profesional no modifica citas de otros", async () => {
      const list = await staffUser.json<{ bookings: Booking[] }>(
        "GET",
        `/api/panel/bookings?from=${tuesday}&to=${tuesday}`,
      );
      const ajena = list.body.bookings[0]!;
      expect((await staffUser.json("PATCH", `/api/panel/bookings/${ajena.id}`, { status: "cancelled" })).status).toBe(
        403,
      );
    });

    it("el negocio no puede quedarse sin dueño", async () => {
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

  describe("aislamiento entre negocios", () => {
    let otro: Client;

    beforeAll(async () => {
      otro = await signUp("otro-negocio");
      await otro.json("POST", "/api/account/onboarding", {
        businessName: "Otro Negocio",
        slug: `test-${RUN}-otro-negocio`,
        ownerName: "Max",
      });
    });

    it("no ve citas, clientes ni servicios de otro negocio", async () => {
      const bookingsRes = await otro.json<{ bookings: Booking[] }>(
        "GET",
        `/api/panel/bookings?from=${tuesday}&to=${tuesday}`,
      );
      expect(bookingsRes.body.bookings).toEqual([]);
      expect((await otro.json<{ customers: unknown[] }>("GET", "/api/panel/customers")).body.customers).toEqual([]);
      expect((await otro.json<{ services: unknown[] }>("GET", "/api/panel/services")).body.services).toEqual([]);
    });

    it("no puede tocar una cita ajena aunque conozca su id (RLS la oculta: 404)", async () => {
      const ajena = (
        await owner.json<{ bookings: Booking[] }>("GET", `/api/panel/bookings?from=${tuesday}&to=${tuesday}`)
      ).body.bookings[0]!;
      expect((await otro.json("PATCH", `/api/panel/bookings/${ajena.id}`, { status: "cancelled" })).status).toBe(404);
    });

    it("no puede elegir un negocio al que no pertenece con X-Business-Id", async () => {
      const [biz] = await db.select({ id: businesses.id }).from(businesses).where(like(businesses.slug, slug));
      const res = await otro.json("GET", "/api/panel/bookings?from=2026-01-01&to=2026-01-02", undefined, {
        "x-business-id": biz!.id,
      });
      expect(res.status).toBe(403);
    });

    it("no puede asignarse servicios de otro negocio", async () => {
      const team = await otro.json<{ staff: StaffOut[] }>("GET", "/api/panel/staff");
      const res = await otro.json("PATCH", `/api/panel/staff/${team.body.staff[0]!.id}`, {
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
