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
 * Contrato de datos del frontend. Lo cumplen dos implementaciones:
 *  - `real.ts`: la API (Hono + Postgres), con sesión en cookie.
 *  - `demo.ts`: datos simulados en localStorage, para mostrar el producto sin cuenta.
 * Las pantallas no saben cuál están usando.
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

/** Datos de configuración que usan todas las pantallas del panel. */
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
  // Página pública
  getPublicBusiness(slug: string): Promise<PublicBusiness>;
  getAvailability(slug: string, q: { serviceId: string; date: string; staffId?: string }): Promise<StaffSlots[]>;
  createBooking(slug: string, input: CreateBookingInput): Promise<Booking>;

  // Panel: agenda
  getDashboard(): Promise<PanelState>;
  /** Reservas que tocan el rango de días locales [from, to], ambos inclusive. */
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

  // Panel: configuración
  updateBusiness(input: BusinessSettingsInput): Promise<Business>;
  saveService(id: string | undefined, input: ServiceInput): Promise<Service>;
  saveStaff(id: string | undefined, input: StaffInput): Promise<StaffMember>;
  addTimeOff(input: TimeOffInput): Promise<{ conflicts: number }>;
  deleteTimeOff(id: string): Promise<void>;
}

/** Error de la API con su estado HTTP y, si aplica, errores por campo. */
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
/** El horario ya no está libre, la dirección ya existe, etc. (409). */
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
/** No hay sesión (401): hay que iniciar sesión. */
export class UnauthorizedError extends ApiError {
  constructor(message = "Inicia sesión para continuar") {
    super(message, 401);
  }
}
