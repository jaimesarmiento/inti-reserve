import {
  BLOCKING_STATUSES,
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

export class ConflictError extends Error {}
export class NotFoundError extends Error {}

const STORAGE_KEY = "inti-reserve:demo:v1";
const latency = () => new Promise((r) => setTimeout(r, 150 + Math.random() * 200));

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

function slotsFor(state: DemoState, staff: StaffMember, service: Service, date: string, now: number): number[] {
  const { business } = state;
  const busy = state.bookings
    .filter((b) => b.staffId === staff.id && BLOCKING_STATUSES.includes(b.status))
    .map((b) => ({ start: Date.parse(b.startsAt), end: Date.parse(b.endsAt) }));
  return computeSlots({
    date,
    timeZone: business.timeZone,
    durationMin: service.durationMin,
    stepMin: business.slotStepMin,
    weeklyHours: staff.weeklyHours,
    busy,
    now,
    minNoticeMin: business.minNoticeMin,
  });
}

export const api = {
  async getPublicBusiness(slug: string): Promise<PublicBusiness> {
    await latency();
    const state = load();
    const business = requireBusiness(state, slug);
    return {
      business,
      services: state.services.filter((s) => s.active),
      staff: state.staff.map(({ id, name, color, serviceIds }) => ({ id, name, color, serviceIds })),
    };
  },

  async getAvailability(slug: string, q: { serviceId: string; date: string; staffId?: string }): Promise<StaffSlots[]> {
    await latency();
    const state = load();
    const business = requireBusiness(state, slug);
    const now = Date.now();
    const offset = daysBetween(localDateOf(now, business.timeZone), q.date);
    if (offset < 0 || offset > business.maxAdvanceDays) return [];
    const service = state.services.find((s) => s.id === q.serviceId);
    if (!service) throw new NotFoundError("Servicio no encontrado");
    return state.staff
      .filter((st) => st.serviceIds.includes(service.id) && (!q.staffId || st.id === q.staffId))
      .map((st) => ({
        staffId: st.id,
        slots: slotsFor(state, st, service, q.date, now).map((ms) => new Date(ms).toISOString()),
      }));
  },

  async createBooking(slug: string, input: CreateBookingInput): Promise<Booking> {
    await latency();
    const data = createBookingSchema.parse(input);
    const state = load();
    const business = requireBusiness(state, slug);
    const service = state.services.find((s) => s.id === data.serviceId);
    const staff = state.staff.find((s) => s.id === data.staffId);
    if (!service || !staff?.serviceIds.includes(service.id)) throw new NotFoundError("Servicio no encontrado");

    // Equivalente simulado de la exclusion constraint de Postgres.
    const start = Date.parse(data.startsAt);
    const date = localDateOf(start, business.timeZone);
    if (!slotsFor(state, staff, service, date, Date.now()).includes(start)) {
      throw new ConflictError("Alguien acaba de reservar ese horario. Elige otro, por favor.");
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
  },

  // ---- Panel del negocio (en la API real: rutas autenticadas por rol) ----

  async getDashboard(): Promise<DemoState> {
    await latency();
    return load();
  },

  async listBookingsForDay(date: string): Promise<Booking[]> {
    await latency();
    const state = load();
    const tz = state.business.timeZone;
    const from = zonedToUtc(date, 0, tz);
    const to = zonedToUtc(addDays(date, 1), 0, tz);
    return state.bookings
      .filter((b) => Date.parse(b.startsAt) < to && Date.parse(b.endsAt) > from)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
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

  async listCustomers(): Promise<(Customer & { visits: number; noShows: number; lastVisit?: string })[]> {
    await latency();
    const state = load();
    return state.customers
      .map((c) => {
        const mine = state.bookings.filter((b) => b.customerId === c.id);
        const done = mine.filter((b) => b.status === "completed").sort((a, b) => b.startsAt.localeCompare(a.startsAt));
        return { ...c, visits: done.length, noShows: mine.filter((b) => b.status === "no_show").length, lastVisit: done[0]?.startsAt };
      })
      .sort((a, b) => (b.lastVisit ?? "").localeCompare(a.lastVisit ?? ""));
  },

  resetDemo() {
    localStorage.removeItem(STORAGE_KEY);
  },
};
