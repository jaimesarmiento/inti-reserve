import type {
  Booking,
  Business,
  OnboardingInput,
  RebookSuggestion,
  Service,
  StaffMember,
  TimeOff,
} from "@inti-reserve/shared";
import { http, qs } from "./http";
import type { Account, CustomerSummary, DataApi, PanelState, PublicBusiness, StaffSlots } from "./types";

/** Implementación real: la API de Hono (`apps/api`), con sesión en cookie. */
export const realApi: DataApi = {
  // ---- Página pública ----
  getPublicBusiness: (slug) => http<PublicBusiness>("GET", `/public/${encodeURIComponent(slug)}`),

  getAvailability: async (slug, q) =>
    (await http<{ staff: StaffSlots[] }>("GET", `/public/${encodeURIComponent(slug)}/availability${qs(q)}`)).staff,

  createBooking: async (slug, input) =>
    (await http<{ booking: Booking }>("POST", `/public/${encodeURIComponent(slug)}/bookings`, input)).booking,

  // ---- Panel: agenda ----
  getDashboard: async (): Promise<PanelState> => {
    const [business, services, staff, timeOff, customers] = await Promise.all([
      http<{ business: Business }>("GET", "/panel/business"),
      http<{ services: Service[] }>("GET", "/panel/services"),
      http<{ staff: StaffMember[] }>("GET", "/panel/staff"),
      http<{ timeOff: TimeOff[] }>("GET", "/panel/time-off"),
      http<{ customers: CustomerSummary[] }>("GET", "/panel/customers"),
    ]);
    return {
      business: business.business,
      services: services.services,
      staff: staff.staff,
      timeOff: timeOff.timeOff,
      customers: customers.customers,
    };
  },

  listBookings: async (from, to) =>
    (await http<{ bookings: Booking[] }>("GET", `/panel/bookings${qs({ from, to })}`)).bookings,

  getPanelAvailability: async (q) => (await http<{ staff: StaffSlots[] }>("GET", `/panel/availability${qs(q)}`)).staff,

  createPanelBooking: async (input) => (await http<{ booking: Booking }>("POST", "/panel/bookings", input)).booking,

  rescheduleBooking: async (id, to) =>
    (await http<{ booking: Booking }>("POST", `/panel/bookings/${id}/reschedule`, to)).booking,

  updateBooking: async (id, patch) =>
    (await http<{ booking: Booking }>("PATCH", `/panel/bookings/${id}`, patch)).booking,

  getRebookSuggestions: async (windowDays = 7) =>
    (await http<{ suggestions: RebookSuggestion[] }>("GET", `/panel/rebook${qs({ windowDays })}`)).suggestions,

  listCustomers: async () => (await http<{ customers: CustomerSummary[] }>("GET", "/panel/customers")).customers,

  // ---- Panel: configuración ----
  updateBusiness: async (input) => (await http<{ business: Business }>("PATCH", "/panel/business", input)).business,

  saveService: async (id, input) =>
    (await http<{ service: Service }>(id ? "PATCH" : "POST", id ? `/panel/services/${id}` : "/panel/services", input))
      .service,

  saveStaff: async (id, input) =>
    (await http<{ staff: StaffMember }>(id ? "PATCH" : "POST", id ? `/panel/staff/${id}` : "/panel/staff", input))
      .staff,

  addTimeOff: (input) => http<{ conflicts: number }>("POST", "/panel/time-off", input),

  deleteTimeOff: (id) => http<void>("DELETE", `/panel/time-off/${id}`),
};

/** Cuenta del usuario (solo existe con la API real). */
export const accountApi = {
  me: () => http<Account>("GET", "/account/me"),
  isSlugAvailable: async (slug: string) =>
    (await http<{ available: boolean }>("GET", `/account/slug-disponible${qs({ slug })}`)).available,
  onboard: (input: OnboardingInput) =>
    http<{ business: { id: string; name: string; slug: string } }>("POST", "/account/onboarding", input),
};
