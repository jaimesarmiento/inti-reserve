import {
  BLOCKING_STATUSES,
  businessSettingsSchema,
  serviceInputSchema,
  staffInputSchema,
  timeOffInputSchema,
  type BusinessSettingsInput,
  type ServiceInput,
  type StaffInput,
  type TimeOff,
  type TimeOffInput,
  addDays,
  computeSlots,
  createBookingSchema,
  daysBetween,
  localDateOf,
  rebookSuggestions,
  zonedToUtc,
  type Booking,
  type BookingStatus,
  type Business,
  type CreateBookingInput,
  type Customer,
  type RebookSuggestion,
  type Service,
  type StaffMember,
} from "@inti-reserve/shared";
import { createDemoState, type DemoState } from "./mock-data";

/**
 * Cliente de datos del frontend.
 *
 * El prototipo usa una implementación simulada que guarda todo en
 * localStorage y reutiliza la misma lógica de disponibilidad que la API real
 * (@inti-reserve/shared). Cuando la API esté lista, se reemplaza esta
 * implementación por llamadas fetch con la misma interfaz.
 */

export interface PublicBusiness {
  business: Business;
  services: Service[];
  staff: Pick<StaffMember, "id" | "name" | "color" | "serviceIds">[];
}

export interface StaffSlots {
  staffId: string;
  slots: string[];
}

export interface CustomerSummary extends Customer {
  visits: number;
  noShows: number;
  cancellations: number;
  lastVisit?: string;
  nextBooking?: string;
  spentCents: number;
}

export class ConflictError extends Error {}
export class NotFoundError extends Error {}

const STORAGE_KEY = "inti-reserve:demo:v4";
const latency = () => new Promise((r) => setTimeout(r, 120 + Math.random() * 180));

function load(): DemoState {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as DemoState;
    } catch {
      /* datos corruptos: se regeneran */
    }
  }
  const fresh = createDemoState();
  save(fresh);
  return fresh;
}

function save(state: DemoState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function requireBusiness(state: DemoState, slug: string) {
  if (state.business.slug !== slug) throw new NotFoundError("Negocio no encontrado");
  return state.business;
}

interface SlotOptions {
  /** Ignora esta reserva al calcular ocupación (para reprogramar). */
  excludeBookingId?: string;
  /** Desde el panel no se exige anticipación mínima (clientes sin cita, llamadas). */
  ignoreNotice?: boolean;
}

function slotsFor(
  state: DemoState,
  staff: StaffMember,
  service: Service,
  date: string,
  now: number,
  opts: SlotOptions = {},
): number[] {
  const { business } = state;
  const busy = [
    ...state.bookings.filter(
      (b) => b.staffId === staff.id && b.id !== opts.excludeBookingId && BLOCKING_STATUSES.includes(b.status),
    ),
    ...state.timeOff.filter((t) => t.staffId === staff.id),
  ].map((b) => ({ start: Date.parse(b.startsAt), end: Date.parse(b.endsAt) }));

  return computeSlots({
    date,
    timeZone: business.timeZone,
    durationMin: service.durationMin,
    stepMin: business.slotStepMin,
    weeklyHours: staff.weeklyHours,
    busy,
    now: opts.ignoreNotice ? now - 60 * 60_000 * 24 : now,
    minNoticeMin: opts.ignoreNotice ? 0 : business.minNoticeMin,
  });
}

function availability(
  state: DemoState,
  q: { serviceId: string; date: string; staffId?: string },
  opts: SlotOptions = {},
): StaffSlots[] {
  const service = state.services.find((s) => s.id === q.serviceId);
  if (!service) throw new NotFoundError("Servicio no encontrado");
  const now = Date.now();
  return state.staff
    .filter((st) => st.serviceIds.includes(service.id) && (!q.staffId || st.id === q.staffId))
    .map((st) => ({
      staffId: st.id,
      slots: slotsFor(state, st, service, q.date, now, opts)
        .filter((ms) => opts.ignoreNotice || ms >= now)
        .map((ms) => new Date(ms).toISOString()),
    }));
}

function insertBooking(state: DemoState, input: CreateBookingInput, opts: SlotOptions): Booking {
  const data = createBookingSchema.parse(input);
  const { business } = state;
  const service = state.services.find((s) => s.id === data.serviceId);
  const staff = state.staff.find((s) => s.id === data.staffId);
  if (!service || !staff?.serviceIds.includes(service.id)) throw new NotFoundError("Servicio no encontrado");

  // Equivalente simulado de la exclusion constraint de Postgres.
  const start = Date.parse(data.startsAt);
  const date = localDateOf(start, business.timeZone);
  if (!slotsFor(state, staff, service, date, Date.now(), opts).includes(start)) {
    throw new ConflictError("Ese horario ya no está disponible. Elige otro, por favor.");
  }

  let customer = state.customers.find((c) => c.phone === data.customer.phone);
  if (customer) {
    customer.name = data.customer.name;
    customer.marketingConsent = data.customer.marketingConsent;
  } else {
    customer = { id: `cus-${crypto.randomUUID()}`, ...data.customer };
    state.customers.push(customer);
  }

  const booking: Booking = {
    id: `bkg-${crypto.randomUUID()}`,
    businessId: business.id,
    staffId: staff.id,
    serviceId: service.id,
    customerId: customer.id,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + service.durationMin * 60_000).toISOString(),
    status: service.depositCents > 0 ? "pending_deposit" : "confirmed",
    priceCents: service.priceCents,
    depositCents: service.depositCents,
    depositPaid: false,
    createdAt: new Date().toISOString(),
    notes: data.notes,
  };
  state.bookings.push(booking);
  save(state);
  return booking;
}

export const api = {
  // ---- Página pública ----

  async getPublicBusiness(slug: string): Promise<PublicBusiness> {
    await latency();
    const state = load();
    const business = requireBusiness(state, slug);
    return {
      business,
      // Solo servicios visibles y que al menos un profesional realiza (si no, el cliente no tendría horarios).
      services: state.services.filter((s) => s.active && state.staff.some((st) => st.serviceIds.includes(s.id))),
      staff: state.staff.map(({ id, name, color, serviceIds }) => ({ id, name, color, serviceIds })),
    };
  },

  async getAvailability(slug: string, q: { serviceId: string; date: string; staffId?: string }): Promise<StaffSlots[]> {
    await latency();
    const state = load();
    const business = requireBusiness(state, slug);
    const offset = daysBetween(localDateOf(Date.now(), business.timeZone), q.date);
    if (offset < 0 || offset > business.maxAdvanceDays) return [];
    return availability(state, q);
  },

  async createBooking(slug: string, input: CreateBookingInput): Promise<Booking> {
    await latency();
    const state = load();
    requireBusiness(state, slug);
    return insertBooking(state, input, {});
  },

  // ---- Panel del negocio (en la API real: rutas autenticadas por rol) ----

  async getDashboard(): Promise<DemoState> {
    await latency();
    return load();
  },

  /** Reservas que tocan el rango de días locales [from, to], ambos inclusive. */
  async listBookings(from: string, to: string): Promise<Booking[]> {
    await latency();
    const state = load();
    const tz = state.business.timeZone;
    const start = zonedToUtc(from, 0, tz);
    const end = zonedToUtc(addDays(to, 1), 0, tz);
    return state.bookings
      .filter((b) => Date.parse(b.startsAt) < end && Date.parse(b.endsAt) > start)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  },

  async getPanelAvailability(q: {
    serviceId: string;
    date: string;
    staffId?: string;
    excludeBookingId?: string;
  }): Promise<StaffSlots[]> {
    await latency();
    return availability(load(), q, { ignoreNotice: true, excludeBookingId: q.excludeBookingId });
  },

  /** Cita registrada por el negocio (llamada, cliente sin cita): sin anticipación mínima. */
  async createPanelBooking(input: CreateBookingInput): Promise<Booking> {
    await latency();
    return insertBooking(load(), input, { ignoreNotice: true });
  },

  async rescheduleBooking(id: string, to: { staffId: string; startsAt: string }): Promise<Booking> {
    await latency();
    const state = load();
    const booking = state.bookings.find((b) => b.id === id);
    if (!booking) throw new NotFoundError("Reserva no encontrada");
    const service = state.services.find((s) => s.id === booking.serviceId)!;
    const staff = state.staff.find((s) => s.id === to.staffId);
    if (!staff?.serviceIds.includes(service.id))
      throw new NotFoundError("Profesional no disponible para este servicio");
    const start = Date.parse(to.startsAt);
    const date = localDateOf(start, state.business.timeZone);
    if (
      !slotsFor(state, staff, service, date, Date.now(), { ignoreNotice: true, excludeBookingId: id }).includes(start)
    ) {
      throw new ConflictError("Ese horario ya no está disponible.");
    }
    booking.staffId = staff.id;
    booking.startsAt = new Date(start).toISOString();
    booking.endsAt = new Date(start + service.durationMin * 60_000).toISOString();
    save(state);
    return booking;
  },

  async updateBooking(id: string, patch: { status?: BookingStatus; depositPaid?: boolean }): Promise<Booking> {
    await latency();
    const state = load();
    const booking = state.bookings.find((b) => b.id === id);
    if (!booking) throw new NotFoundError("Reserva no encontrada");
    if (patch.depositPaid !== undefined) {
      booking.depositPaid = patch.depositPaid;
      if (patch.depositPaid && booking.status === "pending_deposit") booking.status = "confirmed";
    }
    if (patch.status) booking.status = patch.status;
    save(state);
    return booking;
  },

  async getRebookSuggestions(windowDays = 7): Promise<RebookSuggestion[]> {
    await latency();
    const state = load();
    return rebookSuggestions(state.bookings, state.customers, state.services, {
      now: Date.now(),
      timeZone: state.business.timeZone,
      windowDays,
    });
  },

  async listCustomers(): Promise<CustomerSummary[]> {
    await latency();
    const state = load();
    const now = new Date().toISOString();
    return state.customers
      .map((c) => {
        const mine = state.bookings.filter((b) => b.customerId === c.id);
        const done = mine.filter((b) => b.status === "completed").sort((a, b) => b.startsAt.localeCompare(a.startsAt));
        const next = mine
          .filter((b) => (b.status === "confirmed" || b.status === "pending_deposit") && b.startsAt >= now)
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0];
        return {
          ...c,
          visits: done.length,
          noShows: mine.filter((b) => b.status === "no_show").length,
          cancellations: mine.filter((b) => b.status === "cancelled").length,
          lastVisit: done[0]?.startsAt,
          nextBooking: next?.startsAt,
          spentCents: done.reduce((s, b) => s + b.priceCents, 0),
        };
      })
      .sort((a, b) => (b.lastVisit ?? "").localeCompare(a.lastVisit ?? ""));
  },

  // ---- Configuración del negocio ----

  async updateBusiness(input: BusinessSettingsInput): Promise<Business> {
    await latency();
    const data = businessSettingsSchema.parse(input);
    const state = load();
    state.business = { ...state.business, ...data };
    save(state);
    return state.business;
  },

  async saveService(id: string | undefined, input: ServiceInput): Promise<Service> {
    await latency();
    const data = serviceInputSchema.parse(input);
    const state = load();
    let service = id ? state.services.find((s) => s.id === id) : undefined;
    if (id && !service) throw new NotFoundError("Servicio no encontrado");
    if (service) {
      // Las citas ya reservadas conservan su precio y duración (quedaron congelados al reservar).
      Object.assign(service, data, { rebookAfterDays: data.rebookAfterDays });
    } else {
      service = { id: `svc-${crypto.randomUUID()}`, ...data };
      state.services.push(service);
    }
    save(state);
    return service;
  },

  async saveStaff(id: string | undefined, input: StaffInput): Promise<StaffMember> {
    await latency();
    const data = staffInputSchema.parse(input);
    const state = load();
    let member = id ? state.staff.find((s) => s.id === id) : undefined;
    if (id && !member) throw new NotFoundError("Profesional no encontrado");
    if (member) Object.assign(member, data);
    else {
      member = { id: `stf-${crypto.randomUUID()}`, ...data };
      state.staff.push(member);
    }
    save(state);
    return member;
  },

  async addTimeOff(input: TimeOffInput): Promise<{ timeOff: TimeOff; conflicts: number }> {
    await latency();
    const data = timeOffInputSchema.parse(input);
    const state = load();
    const timeOff: TimeOff = { id: `off-${crypto.randomUUID()}`, ...data };
    state.timeOff.push(timeOff);
    save(state);
    // Citas activas que caen dentro del descanso: el negocio debe reprogramarlas.
    const conflicts = state.bookings.filter(
      (b) =>
        b.staffId === data.staffId &&
        (b.status === "confirmed" || b.status === "pending_deposit") &&
        Date.parse(b.startsAt) < Date.parse(data.endsAt) &&
        Date.parse(b.endsAt) > Date.parse(data.startsAt),
    ).length;
    return { timeOff, conflicts };
  },

  async deleteTimeOff(id: string): Promise<void> {
    await latency();
    const state = load();
    state.timeOff = state.timeOff.filter((t) => t.id !== id);
    save(state);
  },

  resetDemo() {
    localStorage.removeItem(STORAGE_KEY);
  },
};
