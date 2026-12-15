import {
  addDays,
  localDateOf,
  zonedToUtc,
  type Booking,
  type Business,
  type Customer,
  type Service,
  type PendingInvitation,
  type TimeOff,
  type WeeklyHours,
} from "@inti-reserve/shared";
import type { PanelStaff } from "./api/types";

/**
 * Demo data. Generated relative to "today" so there is always a day agenda and
 * customers due for a visit.
 */

export interface DemoState {
  business: Business;
  services: Service[];
  staff: PanelStaff[];
  customers: Customer[];
  bookings: Booking[];
  timeOff: TimeOff[];
  /** Pending team invitations (missing in data saved by older demo versions). */
  invitations?: PendingInvitation[];
  /**
   * Local day the sample data was generated for. Every date is relative to it,
   * so the demo regenerates the data on a later day (missing in older saves).
   */
  seededOn?: string;
}

const TZ = "America/Lima";

const splitShift = (): WeeklyHours => {
  const shift = [
    { start: "10:00", end: "14:00" },
    { start: "15:00", end: "20:00" },
  ];
  return { 0: [], 1: shift, 2: shift, 3: shift, 4: shift, 5: shift, 6: [{ start: "09:00", end: "18:00" }] };
};

export function createDemoState(now = Date.now()): DemoState {
  const business: Business = {
    id: "biz-inti",
    slug: "barberia-inti",
    name: "Barbería Inti",
    description: "Cortes clásicos y modernos en Miraflores",
    address: "Av. Larco 123, Miraflores",
    phone: "+51987000111",
    timeZone: TZ,
    minNoticeMin: 60,
    maxAdvanceDays: 21,
    slotStepMin: 15,
    yapeNumber: "987 000 111",
    // The recommended policy: regulars book without paying anything up front.
    depositPolicy: "new_or_no_show",
    depositHoldMin: 120,
  };

  const services: Service[] = [
    {
      id: "svc-corte",
      name: "Corte clásico",
      description: "Tijera o máquina, lavado incluido",
      durationMin: 45,
      priceCents: 3000,
      depositCents: 0,
      rebookAfterDays: 21,
      active: true,
    },
    {
      id: "svc-combo",
      name: "Corte + barba",
      description: "Corte completo y perfilado con toalla caliente",
      durationMin: 60,
      priceCents: 4500,
      depositCents: 1000,
      rebookAfterDays: 21,
      active: true,
    },
    {
      id: "svc-barba",
      name: "Perfilado de barba",
      description: "Navaja y aceites",
      durationMin: 30,
      priceCents: 2000,
      depositCents: 0,
      rebookAfterDays: 14,
      active: true,
    },
    {
      id: "svc-tinte",
      name: "Tinte / decoloración",
      description: "Incluye diagnóstico previo",
      durationMin: 120,
      priceCents: 12000,
      depositCents: 3000,
      rebookAfterDays: 45,
      active: true,
    },
  ];

  // Carlos (the owner) signs in to the panel; Diego has no account yet, so he can be invited.
  const staff: PanelStaff[] = [
    {
      id: "stf-carlos",
      active: true,
      hasAccount: true,
      name: "Carlos",
      role: "owner",
      color: "#f59e0b",
      serviceIds: ["svc-corte", "svc-combo", "svc-barba", "svc-tinte"],
      weeklyHours: splitShift(),
    },
    {
      id: "stf-diego",
      active: true,
      hasAccount: false,
      name: "Diego",
      role: "staff",
      color: "#0ea5e9",
      serviceIds: ["svc-corte", "svc-combo", "svc-barba"],
      weeklyHours: splitShift(),
    },
  ];

  const names = [
    "Luis Quispe",
    "Andrés Mamani",
    "Jorge Flores",
    "Renzo Huamán",
    "Miguel Rojas",
    "Bruno Chávez",
    "Piero Torres",
    "Kevin Vargas",
    "Álvaro Ramos",
    "Sebastián Díaz",
  ];
  const customers: Customer[] = names.map((name, i) => ({
    id: `cus-${i + 1}`,
    name,
    phone: `+519${String(87654300 + i * 7).padStart(8, "0")}`,
    marketingConsent: i !== 4,
  }));

  const today = localDateOf(now, TZ);
  const bookings: Booking[] = [];
  let seq = 1;
  const add = (
    customerIdx: number,
    serviceId: string,
    staffId: string,
    dayOffset: number,
    time: string,
    status: Booking["status"],
    depositPaid = false,
  ) => {
    const service = services.find((s) => s.id === serviceId)!;
    const [h, m] = time.split(":").map(Number) as [number, number];
    const start = zonedToUtc(addDays(today, dayOffset), h * 60 + m, TZ);
    bookings.push({
      id: `bkg-${seq++}`,
      businessId: business.id,
      staffId,
      serviceId,
      customerId: customers[customerIdx]!.id,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + service.durationMin * 60_000).toISOString(),
      status,
      priceCents: service.priceCents,
      depositCents: service.depositCents,
      depositPaid,
      createdAt: new Date(start - 3 * 86_400_000).toISOString(),
      manageCode: `demo-bkg-${seq - 1}`,
    });
  };

  // History: visits completed weeks ago → rebooking candidates.
  add(0, "svc-corte", "stf-carlos", -24, "11:00", "completed");
  add(1, "svc-combo", "stf-diego", -19, "16:00", "completed", true);
  add(2, "svc-barba", "stf-carlos", -15, "17:30", "completed");
  add(3, "svc-corte", "stf-diego", -30, "10:30", "completed");
  add(3, "svc-corte", "stf-diego", -8, "10:30", "no_show");
  add(4, "svc-corte", "stf-carlos", -26, "12:00", "completed"); // no consent
  add(5, "svc-corte", "stf-carlos", -10, "15:00", "completed");
  add(8, "svc-tinte", "stf-carlos", -40, "15:00", "completed", true);
  // Regular customers (they have an upcoming booking, so they are not rebooking candidates).
  add(6, "svc-corte", "stf-diego", -28, "12:00", "completed");
  add(7, "svc-combo", "stf-carlos", -33, "16:00", "completed", true);
  add(9, "svc-barba", "stf-diego", -21, "17:00", "completed");
  add(5, "svc-corte", "stf-diego", -35, "11:00", "completed");

  // Today's and the next days' agenda.
  add(6, "svc-corte", "stf-carlos", 0, "10:00", "completed");
  add(7, "svc-combo", "stf-carlos", 0, "11:00", "confirmed", true);
  add(9, "svc-barba", "stf-diego", 0, "10:30", "confirmed");
  add(5, "svc-combo", "stf-diego", 0, "16:00", "pending_deposit");
  add(2, "svc-corte", "stf-carlos", 0, "17:00", "confirmed");
  add(0, "svc-corte", "stf-diego", 1, "11:00", "cancelled");
  add(9, "svc-corte", "stf-carlos", 2, "15:30", "confirmed");
  // (No upcoming bookings for Luis, Andrés, Renzo and Álvaro: they are the rebooking candidates.)
  add(7, "svc-barba", "stf-carlos", 1, "10:00", "confirmed");
  add(4, "svc-tinte", "stf-carlos", 1, "15:30", "pending_deposit");
  add(6, "svc-combo", "stf-diego", 1, "12:00", "confirmed", true);
  add(2, "svc-corte", "stf-diego", 2, "10:15", "confirmed");
  add(7, "svc-corte", "stf-diego", 2, "17:00", "confirmed");
  add(5, "svc-combo", "stf-carlos", 3, "11:30", "confirmed", true);
  add(6, "svc-corte", "stf-diego", 4, "16:00", "confirmed");
  add(9, "svc-barba", "stf-carlos", 5, "10:30", "confirmed");
  add(4, "svc-combo", "stf-diego", 5, "11:00", "pending_deposit");

  // Time off and one-off blocks.
  const block = (staffId: string, dayOffset: number, from: number, to: number, reason: string): TimeOff => {
    const date = addDays(today, dayOffset);
    return {
      id: `off-${staffId}-${dayOffset}`,
      staffId,
      startsAt: new Date(zonedToUtc(date, from, TZ)).toISOString(),
      endsAt: new Date(zonedToUtc(date, to, TZ)).toISOString(),
      reason,
    };
  };
  const timeOff: TimeOff[] = [
    block("stf-diego", 1, 15 * 60, 17 * 60, "Trámite personal"),
    block("stf-carlos", 4, 0, 24 * 60, "Día libre"),
  ];

  return { business, services, staff, customers, bookings, timeOff, invitations: [], seededOn: today };
}
