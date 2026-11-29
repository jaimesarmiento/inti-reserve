import type {
  Booking,
  Business,
  BusinessSettingsInput,
  CreateBookingInput,
  Customer,
  PendingInvitation,
  RebookSuggestion,
  Service,
  ServiceInput,
  StaffInput,
  StaffMember,
  StaffRole,
  TimeOff,
  TimeOffInput,
  ManagedBooking,
  UpdateBookingInput,
  WalkInInput,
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
  staff: PanelStaff[];
  customers: CustomerSummary[];
  timeOff: TimeOff[];
}

/** Staff member as the panel sees it. The real API adds account and status flags. */
export interface PanelStaff extends StaffMember {
  /** false = deactivated (no access, no bookings). Missing means active. */
  active?: boolean;
  /** Whether a user account is linked to this staff record. */
  hasAccount?: boolean;
}

export interface Account {
  user: { id: string; name: string; email: string };
  businesses: { id: string; name: string; slug: string; role: StaffRole; staffId: string }[];
}

export interface DataApi {
  // Public page
  getPublicBusiness(slug: string): Promise<PublicBusiness>;
  getAvailability(slug: string, q: { serviceId: string; date: string; staffId?: string }): Promise<StaffSlots[]>;
  createBooking(slug: string, input: CreateBookingInput): Promise<Booking>;

  // A customer's own booking, through their link (/cita/<code>)
  getManagedBooking(code: string): Promise<ManagedBooking>;
  /** Free start times for the same service and staff member, its own time included. */
  getManagedAvailability(code: string, date: string): Promise<string[]>;
  cancelManagedBooking(code: string): Promise<ManagedBooking>;
  rescheduleManagedBooking(code: string, startsAt: string): Promise<ManagedBooking>;
  setManagedConsent(code: string, marketingConsent: boolean): Promise<ManagedBooking>;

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
  /** "Atender ahora": a customer without a booking, served right away. */
  createWalkIn(input: WalkInInput): Promise<Booking>;
  rescheduleBooking(id: string, to: { staffId: string; startsAt: string }): Promise<Booking>;
  updateBooking(id: string, patch: UpdateBookingInput): Promise<Booking>;
  getRebookSuggestions(windowDays?: number): Promise<RebookSuggestion[]>;
  listCustomers(): Promise<CustomerSummary[]>;
  /** Records a customer's choice about reminders and visit invitations. */
  setCustomerConsent(id: string, marketingConsent: boolean): Promise<Customer>;
  /** Erases a customer's personal data; their past visits stay as anonymous. */
  eraseCustomer(id: string): Promise<void>;

  // Panel: configuration
  updateBusiness(input: BusinessSettingsInput): Promise<Business>;
  saveService(id: string | undefined, input: ServiceInput): Promise<Service>;
  saveStaff(id: string | undefined, input: StaffInput): Promise<StaffMember>;
  /** Blocks time; returns the active bookings that fell inside (to notify their customers). */
  addTimeOff(input: TimeOffInput): Promise<{ conflicts: number; affected: Booking[] }>;
  deleteTimeOff(id: string): Promise<void>;

  // Panel: team access
  listInvitations(): Promise<PendingInvitation[]>;
  /** Returns the raw token exactly once; it cannot be retrieved later. */
  createInvitation(staffId: string): Promise<{ invitation: PendingInvitation; token: string }>;
  revokeInvitation(id: string): Promise<void>;
  setStaffActive(staffId: string, active: boolean): Promise<{ active: boolean; upcomingBookings: number }>;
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
  constructor(message: string, fields: Record<string, string> = {}, code?: string) {
    super(message, 409, fields, code);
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
