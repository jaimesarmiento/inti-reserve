import type {
  Booking,
  BookingStatus,
  Business,
  BusinessSettingsInput,
  CreateBookingInput,
  Customer,
  RebookSuggestion,
  Service,
  ServiceInput,
  StaffInput,
  StaffMember,
  StaffRole,
  TimeOff,
  TimeOffInput,
} from "@inti-reserve/shared";

/**
 * Frontend data contract, fulfilled by two implementations:
 *  - `real.ts`: the API (Hono + Postgres), with a cookie session.
 *  - `demo.ts`: simulated data in localStorage, to show the product without an account.
 * Screens do not know which one they use.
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

/** Configuration data used by every panel screen. */
export interface PanelState {
  business: Business;
  services: Service[];
  staff: StaffMember[];
  customers: CustomerSummary[];
  timeOff: TimeOff[];
}

export interface Account {
  user: { id: string; name: string; email: string };
  businesses: { id: string; name: string; slug: string; role: StaffRole }[];
}

export interface DataApi {
  // Public page
  getPublicBusiness(slug: string): Promise<PublicBusiness>;
  getAvailability(slug: string, q: { serviceId: string; date: string; staffId?: string }): Promise<StaffSlots[]>;
  createBooking(slug: string, input: CreateBookingInput): Promise<Booking>;

  // Panel: agenda
  getDashboard(): Promise<PanelState>;
  /** Bookings touching the local day range [from, to], both inclusive. */
  listBookings(from: string, to: string): Promise<Booking[]>;
  getPanelAvailability(q: {
    serviceId: string;
    date: string;
    staffId?: string;
    excludeBookingId?: string;
  }): Promise<StaffSlots[]>;
  createPanelBooking(input: CreateBookingInput): Promise<Booking>;
  rescheduleBooking(id: string, to: { staffId: string; startsAt: string }): Promise<Booking>;
  updateBooking(id: string, patch: { status?: BookingStatus; depositPaid?: boolean }): Promise<Booking>;
  getRebookSuggestions(windowDays?: number): Promise<RebookSuggestion[]>;
  listCustomers(): Promise<CustomerSummary[]>;

  // Panel: configuration
  updateBusiness(input: BusinessSettingsInput): Promise<Business>;
  saveService(id: string | undefined, input: ServiceInput): Promise<Service>;
  saveStaff(id: string | undefined, input: StaffInput): Promise<StaffMember>;
  addTimeOff(input: TimeOffInput): Promise<{ conflicts: number }>;
  deleteTimeOff(id: string): Promise<void>;
}

/** API error with its HTTP status and, when present, per-field errors. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly fields: Record<string, string> = {},
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
/** The slot is no longer free, the slug already exists, etc. (409). */
export class ConflictError extends ApiError {
  constructor(message: string, fields: Record<string, string> = {}) {
    super(message, 409, fields);
  }
}
export class NotFoundError extends ApiError {
  constructor(message: string) {
    super(message, 404);
  }
}
/** No session (401): the user must sign in. */
export class UnauthorizedError extends ApiError {
  constructor(message = "Inicia sesión para continuar") {
    super(message, 401);
  }
}
