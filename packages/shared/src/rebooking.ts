import type { Booking, Customer, Service } from "./types";
import { addDays, daysBetween, localDateOf } from "./time";

export interface RebookSuggestion {
  customer: Customer;
  service: Service;
  lastVisitDate: string;
  /** Suggested date for the next visit, "YYYY-MM-DD". */
  dueDate: string;
  /** Days until the suggested date (negative = overdue). */
  daysUntilDue: number;
}

export interface RebookOptions {
  /** Current instant (epoch ms). */
  now: number;
  timeZone: string;
  /** Include customers whose suggested date falls within the next N days. */
  windowDays: number;
}

/**
 * Finds customers who should book again, based on their last completed
 * service and that service's recommended interval. No AI: simple, explainable
 * rules. Excludes customers without consent or with an upcoming booking.
 */
export function rebookSuggestions(
  bookings: Booking[],
  customers: Customer[],
  services: Service[],
  opts: RebookOptions,
): RebookSuggestion[] {
  const serviceById = new Map(services.map((s) => [s.id, s]));
  const today = localDateOf(opts.now, opts.timeZone);

  const hasUpcoming = new Set(
    bookings
      .filter((b) => (b.status === "confirmed" || b.status === "pending_deposit") && Date.parse(b.startsAt) >= opts.now)
      .map((b) => b.customerId),
  );

  const lastCompleted = new Map<string, Booking>();
  for (const b of bookings) {
    if (b.status !== "completed") continue;
    const prev = lastCompleted.get(b.customerId);
    if (!prev || Date.parse(prev.startsAt) < Date.parse(b.startsAt)) lastCompleted.set(b.customerId, b);
  }

  const result: RebookSuggestion[] = [];
  for (const customer of customers) {
    // Without consent or a phone (anonymous walk-ins) there is nobody to invite.
    if (!customer.marketingConsent || !customer.phone || hasUpcoming.has(customer.id)) continue;
    const last = lastCompleted.get(customer.id);
    if (!last) continue;
    const service = serviceById.get(last.serviceId);
    if (!service?.rebookAfterDays) continue;

    const lastVisitDate = localDateOf(Date.parse(last.startsAt), opts.timeZone);
    const dueDate = addDays(lastVisitDate, service.rebookAfterDays);
    const daysUntilDue = daysBetween(today, dueDate);
    if (daysUntilDue <= opts.windowDays) {
      result.push({ customer, service, lastVisitDate, dueDate, daysUntilDue });
    }
  }

  return result.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}
