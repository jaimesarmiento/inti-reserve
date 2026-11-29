import type {
  Booking,
  Business,
  Customer,
  InvitationPreview,
  ManagedBooking,
  PendingInvitation,
  OnboardingInput,
  RebookSuggestion,
  Service,
  StaffMember,
  TimeOff,
} from "@inti-reserve/shared";
import { http, qs } from "./http";
import type { Account, CustomerSummary, DataApi, PanelState, PublicBusiness, StaffSlots } from "./types";

/** Real implementation: the Hono API (`apps/api`), with a cookie session. */
export const realApi: DataApi = {
  // ---- Public page ----
  getPublicBusiness: (slug) => http<PublicBusiness>("GET", `/public/${encodeURIComponent(slug)}`),

  getAvailability: async (slug, q) =>
    (await http<{ staff: StaffSlots[] }>("GET", `/public/${encodeURIComponent(slug)}/availability${qs(q)}`)).staff,

  createBooking: async (slug, input) =>
    (await http<{ booking: Booking }>("POST", `/public/${encodeURIComponent(slug)}/bookings`, input)).booking,

  // ---- A customer's own booking (signed link) ----
  getManagedBooking: async (code) =>
    (await http<{ booking: ManagedBooking }>("GET", `/bookings/${encodeURIComponent(code)}`)).booking,

  getManagedAvailability: async (code, date) =>
    (await http<{ slots: string[] }>("GET", `/bookings/${encodeURIComponent(code)}/availability${qs({ date })}`)).slots,

  cancelManagedBooking: async (code) =>
    (await http<{ booking: ManagedBooking }>("POST", `/bookings/${encodeURIComponent(code)}/cancel`)).booking,

  rescheduleManagedBooking: async (code, startsAt) =>
    (await http<{ booking: ManagedBooking }>("POST", `/bookings/${encodeURIComponent(code)}/reschedule`, { startsAt }))
      .booking,

  setManagedConsent: async (code, marketingConsent) =>
    (
      await http<{ booking: ManagedBooking }>("POST", `/bookings/${encodeURIComponent(code)}/consent`, {
        marketingConsent,
      })
    ).booking,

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

  createWalkIn: async (input) => (await http<{ booking: Booking }>("POST", "/panel/walk-ins", input)).booking,

  rescheduleBooking: async (id, to) =>
    (await http<{ booking: Booking }>("POST", `/panel/bookings/${id}/reschedule`, to)).booking,

  updateBooking: async (id, patch) =>
    (await http<{ booking: Booking }>("PATCH", `/panel/bookings/${id}`, patch)).booking,

  getRebookSuggestions: async (windowDays = 7) =>
    (await http<{ suggestions: RebookSuggestion[] }>("GET", `/panel/rebook${qs({ windowDays })}`)).suggestions,

  listCustomers: async () => (await http<{ customers: CustomerSummary[] }>("GET", "/panel/customers")).customers,

  setCustomerConsent: async (id, marketingConsent) =>
    (await http<{ customer: Customer }>("PATCH", `/panel/customers/${id}/consent`, { marketingConsent })).customer,

  eraseCustomer: (id) => http<void>("DELETE", `/panel/customers/${id}`),

  // ---- Panel: configuration ----
  updateBusiness: async (input) => (await http<{ business: Business }>("PATCH", "/panel/business", input)).business,

  saveService: async (id, input) =>
    (await http<{ service: Service }>(id ? "PATCH" : "POST", id ? `/panel/services/${id}` : "/panel/services", input))
      .service,

  saveStaff: async (id, input) =>
    (await http<{ staff: StaffMember }>(id ? "PATCH" : "POST", id ? `/panel/staff/${id}` : "/panel/staff", input))
      .staff,

  addTimeOff: (input) => http<{ conflicts: number; affected: Booking[] }>("POST", "/panel/time-off", input),

  deleteTimeOff: (id) => http<void>("DELETE", `/panel/time-off/${id}`),

  // ---- Panel: team access ----
  listInvitations: async () =>
    (await http<{ invitations: PendingInvitation[] }>("GET", "/panel/invitations")).invitations,

  createInvitation: (staffId) =>
    http<{ invitation: PendingInvitation; token: string }>("POST", `/panel/staff/${staffId}/invitations`),

  revokeInvitation: (id) => http<void>("DELETE", `/panel/invitations/${id}`),

  setStaffActive: (staffId, active) =>
    http<{ active: boolean; upcomingBookings: number }>("PATCH", `/panel/staff/${staffId}/status`, { active }),
};

/** The user's account (only exists with the real API). */
export const accountApi = {
  me: () => http<Account>("GET", "/account/me"),
  isSlugAvailable: async (slug: string) =>
    (await http<{ available: boolean }>("GET", `/account/slug-availability${qs({ slug })}`)).available,
  previewInvitation: async (token: string) =>
    (await http<{ invitation: InvitationPreview }>("GET", `/invitations/${encodeURIComponent(token)}`)).invitation,
  acceptInvitation: async (token: string) =>
    (
      await http<{ business: { id: string; name: string; slug: string } }>(
        "POST",
        `/invitations/${encodeURIComponent(token)}/accept`,
      )
    ).business,
  onboard: (input: OnboardingInput) =>
    http<{ business: { id: string; name: string; slug: string } }>("POST", "/account/onboarding", input),
};
