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
  ANONYMOUS_CUSTOMER_NAME,
  createBookingSchema,
  depositDueAt,
  requiredDepositCents,
  daysBetween,
  localDateOf,
  rebookSuggestions,
  zonedToUtc,
  type Booking,
  type Customer,
  type Business,
  type CreateBookingInput,
  type RebookSuggestion,
  type Service,
  type StaffMember,
  type PendingInvitation,
  INVITATION_TTL_DAYS,
  type ManagedBooking,
  type UpdateBookingInput,
  type WalkInInput,
  walkInSchema,
} from "@inti-reserve/shared";
import { createDemoState, type DemoState } from "../mock-data";
import {
  ConflictError,
  NotFoundError,
  type CustomerSummary,
  type PanelStaff,
  type DataApi,
  type PanelState,
  type PublicBusiness,
  type StaffSlots,
} from "./types";

/**
 * Demo implementation: simulated data in localStorage, with the same
 * availability logic as the real API (@inti-reserve/shared). Shows the
 * product without an account or database (the /demo route).
 */

const STORAGE_KEY = "inti-reserve:demo:v7";
const latency = () => new Promise((r) => setTimeout(r, 120 + Math.random() * 180));

/**
 * The visitor's sample data. It is built around the day it was generated
 * ("a booking today at 10:00"), so on a later day it would show an empty
 * agenda and past bookings still pending: it is regenerated each local day.
 * A visitor's changes last for the day they make them.
 */
function load(): DemoState {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const saved = JSON.parse(raw) as DemoState;
      if (saved.seededOn === localDateOf(Date.now(), saved.business.timeZone)) {
        return expireUnpaidDeposits(saved);
      }
    } catch {
      /* corrupted data: regenerate it */
    }
  }
  const fresh = createDemoState();
  save(fresh);
  return fresh;
}

/** Same as the API: an unpaid deposit past its due time cancels the booking. */
function expireUnpaidDeposits(state: DemoState): DemoState {
  const now = Date.now();
  let changed = false;
  for (const b of state.bookings) {
    if (b.status === "pending_deposit" && !b.depositPaid && b.depositDueAt && Date.parse(b.depositDueAt) < now) {
      b.status = "cancelled";
      changed = true;
    }
  }
  if (changed) save(state);
  return state;
}

/** The demo has no server secret: its links just name the booking. */
export const demoCode = (bookingId: string) => `demo-${bookingId}`;

function managedBooking(state: DemoState, code: string): Booking {
  const booking = state.bookings.find((b) => demoCode(b.id) === code);
  if (!booking) throw new NotFoundError("Enlace no válido");
  return booking;
}

function managedView(state: DemoState, b: Booking): ManagedBooking {
  const { business } = state;
  return {
    status: b.status,
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    serviceName: state.services.find((s) => s.id === b.serviceId)?.name ?? "",
    staffName: state.staff.find((s) => s.id === b.staffId)?.name ?? "",
    priceCents: b.priceCents,
    depositCents: b.depositCents,
    depositPaid: b.depositPaid,
    depositDueAt: b.depositDueAt ?? null,
    canChange: (b.status === "confirmed" || b.status === "pending_deposit") && Date.parse(b.startsAt) > Date.now(),
    marketingConsent: state.customers.find((c) => c.id === b.customerId)?.marketingConsent ?? false,
    business: {
      name: business.name,
      slug: business.slug,
      address: business.address,
      phone: business.phone,
      yapeNumber: business.yapeNumber,
      timeZone: business.timeZone,
      maxAdvanceDays: business.maxAdvanceDays,
    },
  };
}

/** Keeps the date of the first consent; clears it when withdrawn (same as the API). */
function setConsent(customer: Customer, marketingConsent: boolean) {
  customer.marketingConsent = marketingConsent;
  customer.consentAt = marketingConsent ? (customer.consentAt ?? new Date().toISOString()) : undefined;
}

function save(state: DemoState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function requireBusiness(state: DemoState, slug: string) {
  if (state.business.slug !== slug) throw new NotFoundError("Negocio no encontrado");
  return state.business;
}

interface SlotOptions {
  /** Ignore this booking when computing occupancy (to reschedule). */
  excludeBookingId?: string;
  /** No minimum notice from the panel (walk-ins, phone calls). */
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
    .filter((st) => st.active !== false && st.serviceIds.includes(service.id) && (!q.staffId || st.id === q.staffId))
    .map((st) => ({
      staffId: st.id,
      slots: slotsFor(state, st, service, q.date, now, opts)
        .filter((ms) => opts.ignoreNotice || ms >= now)
        .map((ms) => new Date(ms).toISOString()),
    }));
}

function insertBooking(state: DemoState, input: CreateBookingInput, opts: SlotOptions, fromPanel = false): Booking {
  const data = createBookingSchema.parse(input);
  const { business } = state;
  const service = state.services.find((s) => s.id === data.serviceId);
  const staff = state.staff.find((s) => s.id === data.staffId && s.active !== false);
  if (!service || !staff?.serviceIds.includes(service.id)) throw new NotFoundError("Servicio no encontrado");

  // Simulated equivalent of Postgres's exclusion constraint.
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

  const history = state.bookings.filter((b) => b.customerId === customer.id);
  const depositCents = requiredDepositCents({
    policy: business.depositPolicy,
    serviceDepositCents: service.depositCents,
    yapeNumber: business.yapeNumber,
    history: {
      completed: history.filter((b) => b.status === "completed").length,
      noShows: history.filter((b) => b.status === "no_show").length,
    },
    waived: fromPanel && data.waiveDeposit === true,
  });
  const now = Date.now();

  const bookingId = `bkg-${crypto.randomUUID()}`;
  const booking: Booking = {
    id: bookingId,
    businessId: business.id,
    staffId: staff.id,
    serviceId: service.id,
    customerId: customer.id,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + service.durationMin * 60_000).toISOString(),
    status: depositCents > 0 ? "pending_deposit" : "confirmed",
    priceCents: service.priceCents,
    depositCents,
    depositPaid: false,
    depositDueAt: depositCents > 0 ? new Date(depositDueAt(now, start, business.depositHoldMin)).toISOString() : null,
    createdAt: new Date(now).toISOString(),
    notes: data.notes,
    manageCode: demoCode(bookingId),
  };
  state.bookings.push(booking);
  save(state);
  return booking;
}

function summarize(state: DemoState): CustomerSummary[] {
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
}

/** Deletes the demo data; the next read regenerates it. */
export function resetDemoData() {
  localStorage.removeItem(STORAGE_KEY);
}

export const demoApi: DataApi = {
  // ---- Public page ----

  async getPublicBusiness(slug: string): Promise<PublicBusiness> {
    await latency();
    const state = load();
    const business = requireBusiness(state, slug);
    return {
      business,
      // Only visible services that at least one staff member performs (otherwise there would be no slots).
      services: state.services.filter(
        (s) => s.active && state.staff.some((st) => st.active !== false && st.serviceIds.includes(s.id)),
      ),
      // Deactivated staff are not offered to customers.
      staff: state.staff
        .filter((st) => st.active !== false)
        .map(({ id, name, color, serviceIds }) => ({ id, name, color, serviceIds })),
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

  // ---- Business panel (in the real API: authenticated, role-based routes) ----

  async getDashboard(): Promise<PanelState> {
    await latency();
    const state = load();
    const { business, services, staff, timeOff } = state;
    return { business, services, staff, timeOff, customers: summarize(state) };
  },

  /** Bookings touching the local day range [from, to], both inclusive. */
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

  /** Booking recorded by the business (phone call, walk-in): no minimum notice. */
  async createPanelBooking(input: CreateBookingInput): Promise<Booking> {
    await latency();
    return insertBooking(load(), input, { ignoreNotice: true }, true);
  },

  async createWalkIn(input: WalkInInput): Promise<Booking> {
    await latency();
    const data = walkInSchema.parse(input);
    const state = load();
    const service = state.services.find((s) => s.id === data.serviceId);
    const staff = state.staff.find((s) => s.id === data.staffId && s.active !== false);
    if (!service || !staff?.serviceIds.includes(service.id)) throw new NotFoundError("Servicio no encontrado");

    const start = Math.floor(Date.now() / 60_000) * 60_000;
    const end = start + service.durationMin * 60_000;
    const busy = state.bookings.some(
      (b) =>
        b.staffId === staff.id &&
        BLOCKING_STATUSES.includes(b.status) &&
        Date.parse(b.startsAt) < end &&
        Date.parse(b.endsAt) > start,
    );
    if (busy) throw new ConflictError("Ese profesional tiene otra cita en ese horario.");

    let customer = data.phone
      ? state.customers.find((c) => c.phone === data.phone)
      : state.customers.find((c) => !c.phone);
    if (customer && data.phone) {
      // Same as the API: keep the known name unless a new one was typed, never revoke consent.
      customer.name = data.name || customer.name;
      customer.marketingConsent = customer.marketingConsent || data.marketingConsent;
    } else if (!customer) {
      customer = data.phone
        ? {
            id: `cus-${crypto.randomUUID()}`,
            name: data.name || "Cliente",
            phone: data.phone,
            marketingConsent: data.marketingConsent,
          }
        : { id: `cus-${crypto.randomUUID()}`, name: ANONYMOUS_CUSTOMER_NAME, marketingConsent: false };
      state.customers.push(customer);
    }

    const id = `bkg-${crypto.randomUUID()}`;
    const booking: Booking = {
      id,
      businessId: state.business.id,
      staffId: staff.id,
      serviceId: service.id,
      customerId: customer.id,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
      status: "completed",
      priceCents: service.priceCents,
      depositCents: 0,
      depositPaid: false,
      createdAt: new Date().toISOString(),
      notes: data.phone ? undefined : data.name || undefined,
      walkIn: true,
      manageCode: demoCode(id),
    };
    state.bookings.push(booking);
    save(state);
    return booking;
  },

  async getManagedBooking(code: string): Promise<ManagedBooking> {
    await latency();
    const state = load();
    return managedView(state, managedBooking(state, code));
  },

  async getManagedAvailability(code: string, date: string): Promise<string[]> {
    await latency();
    const state = load();
    const booking = managedBooking(state, code);
    const staff = state.staff.find((s) => s.id === booking.staffId)!;
    const service = state.services.find((s) => s.id === booking.serviceId)!;
    const offset = daysBetween(localDateOf(Date.now(), state.business.timeZone), date);
    if (offset < 0 || offset > state.business.maxAdvanceDays) return [];
    return slotsFor(state, staff, service, date, Date.now(), { excludeBookingId: booking.id }).map((ms) =>
      new Date(ms).toISOString(),
    );
  },

  async setManagedConsent(code: string, marketingConsent: boolean): Promise<ManagedBooking> {
    await latency();
    const state = load();
    const booking = managedBooking(state, code);
    const customer = state.customers.find((c) => c.id === booking.customerId);
    if (customer) setConsent(customer, marketingConsent);
    save(state);
    return managedView(state, booking);
  },

  async setCustomerConsent(id: string, marketingConsent: boolean): Promise<Customer> {
    await latency();
    const state = load();
    const customer = state.customers.find((c) => c.id === id && c.phone);
    if (!customer) throw new NotFoundError("Cliente no encontrado");
    setConsent(customer, marketingConsent);
    save(state);
    return customer;
  },

  async eraseCustomer(id: string): Promise<void> {
    await latency();
    const state = load();
    const customer = state.customers.find((c) => c.id === id && c.phone);
    if (!customer) throw new NotFoundError("Cliente no encontrado");
    const now = Date.now();
    const upcoming = state.bookings.some(
      (b) =>
        b.customerId === id &&
        (b.status === "confirmed" || b.status === "pending_deposit") &&
        Date.parse(b.endsAt) > now,
    );
    if (upcoming) {
      throw new ConflictError("Tiene una cita próxima: cancélala o espera a que pase antes de borrar sus datos.");
    }
    // Same as the API: visits move to the anonymous customer, the record goes away.
    let anonymous = state.customers.find((c) => !c.phone);
    if (!anonymous) {
      anonymous = { id: `cus-${crypto.randomUUID()}`, name: ANONYMOUS_CUSTOMER_NAME, marketingConsent: false };
      state.customers.push(anonymous);
    }
    for (const b of state.bookings) if (b.customerId === id) b.customerId = anonymous.id;
    state.customers = state.customers.filter((c) => c.id !== id);
    save(state);
  },

  async cancelManagedBooking(code: string): Promise<ManagedBooking> {
    await latency();
    const state = load();
    const booking = managedBooking(state, code);
    if (!managedView(state, booking).canChange) throw new ConflictError("Esta cita ya no se puede cambiar.");
    booking.status = "cancelled";
    save(state);
    return managedView(state, booking);
  },

  async rescheduleManagedBooking(code: string, startsAt: string): Promise<ManagedBooking> {
    await latency();
    const state = load();
    const booking = managedBooking(state, code);
    if (!managedView(state, booking).canChange) throw new ConflictError("Esta cita ya no se puede cambiar.");
    const staff = state.staff.find((s) => s.id === booking.staffId)!;
    const service = state.services.find((s) => s.id === booking.serviceId)!;
    const start = Date.parse(startsAt);
    const date = localDateOf(start, state.business.timeZone);
    // Like the API: a customer is subject to the minimum notice.
    if (!slotsFor(state, staff, service, date, Date.now(), { excludeBookingId: booking.id }).includes(start)) {
      throw new ConflictError("Ese horario ya no está disponible. Elige otro, por favor.");
    }
    booking.startsAt = new Date(start).toISOString();
    booking.endsAt = new Date(start + service.durationMin * 60_000).toISOString();
    booking.reminderSentAt = null;
    save(state);
    return managedView(state, booking);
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
    // A reminder with the old time no longer counts.
    booking.reminderSentAt = null;
    save(state);
    return booking;
  },

  async updateBooking(id: string, patch: UpdateBookingInput): Promise<Booking> {
    await latency();
    const state = load();
    const booking = state.bookings.find((b) => b.id === id);
    if (!booking) throw new NotFoundError("Reserva no encontrada");
    if (patch.depositPaid !== undefined) {
      booking.depositPaid = patch.depositPaid;
      if (patch.depositPaid && booking.status === "pending_deposit") booking.status = "confirmed";
    }
    if (patch.status) booking.status = patch.status;
    if (patch.reminded !== undefined) booking.reminderSentAt = patch.reminded ? new Date().toISOString() : null;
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
    return summarize(load());
  },

  // ---- Business configuration ----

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
      // Existing bookings keep their price and duration (frozen at booking time).
      Object.assign(service, data, { rebookAfterDays: data.rebookAfterDays });
    } else {
      service = { id: `svc-${crypto.randomUUID()}`, ...data };
      state.services.push(service);
    }
    save(state);
    return service;
  },

  async saveStaff(id: string | undefined, input: StaffInput): Promise<PanelStaff> {
    await latency();
    const data = staffInputSchema.parse(input);
    const state = load();
    let member = id ? state.staff.find((s) => s.id === id) : undefined;
    if (id && !member) throw new NotFoundError("Profesional no encontrado");
    if (member) Object.assign(member, data);
    else {
      member = { id: `stf-${crypto.randomUUID()}`, ...data, active: true, hasAccount: false };
      state.staff.push(member);
    }
    save(state);
    return member;
  },

  async addTimeOff(input: TimeOffInput): Promise<{ conflicts: number; affected: Booking[] }> {
    await latency();
    const data = timeOffInputSchema.parse(input);
    const state = load();
    const timeOff: TimeOff = { id: `off-${crypto.randomUUID()}`, ...data };
    state.timeOff.push(timeOff);
    save(state);
    // Active bookings inside the time off: the business must reschedule them.
    const affected = state.bookings
      .filter(
        (b) =>
          b.staffId === data.staffId &&
          (b.status === "confirmed" || b.status === "pending_deposit") &&
          Date.parse(b.startsAt) < Date.parse(data.endsAt) &&
          Date.parse(b.endsAt) > Date.parse(data.startsAt),
      )
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    return { conflicts: affected.length, affected };
  },

  async deleteTimeOff(id: string): Promise<void> {
    await latency();
    const state = load();
    state.timeOff = state.timeOff.filter((t) => t.id !== id);
    save(state);
  },

  // ---- Team access (simulated: no real accounts in the demo) ----

  async listInvitations() {
    await latency();
    const now = new Date().toISOString();
    return (load().invitations ?? []).filter((i) => i.expiresAt > now);
  },

  async createInvitation(staffId) {
    await latency();
    const state = load();
    const member = state.staff.find((s) => s.id === staffId);
    if (!member) throw new NotFoundError("Profesional no encontrado");
    if (member.hasAccount) throw new ConflictError("Este profesional ya tiene cuenta");
    // Same rule as the API: one live link per staff member.
    const invitations = (state.invitations ?? []).filter((i) => i.staffId !== staffId);
    const invitation: PendingInvitation = {
      id: `inv-${crypto.randomUUID()}`,
      staffId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000).toISOString(),
    };
    state.invitations = [...invitations, invitation];
    save(state);
    // A demo token: the link opens a page explaining that demo invitations are not real.
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    return { invitation, token };
  },

  async revokeInvitation(id) {
    await latency();
    const state = load();
    state.invitations = (state.invitations ?? []).filter((i) => i.id !== id);
    save(state);
  },

  async setStaffActive(staffId, active) {
    await latency();
    const state = load();
    const member = state.staff.find((s) => s.id === staffId);
    if (!member) throw new NotFoundError("Profesional no encontrado");
    if (!active && member.role === "owner") throw new ConflictError("El negocio necesita al menos un dueño activo");
    member.active = active;
    if (!active) state.invitations = (state.invitations ?? []).filter((i) => i.staffId !== staffId);
    save(state);
    const now = new Date().toISOString();
    const upcomingBookings = state.bookings.filter(
      (b) => b.staffId === staffId && (b.status === "confirmed" || b.status === "pending_deposit") && b.startsAt > now,
    ).length;
    return { active, upcomingBookings };
  },
};
