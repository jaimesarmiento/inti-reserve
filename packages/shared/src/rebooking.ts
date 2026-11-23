import type { Booking, Customer, Service } from "./types";
import { addDays, daysBetween, localDateOf } from "./time";

export interface RebookSuggestion {
  customer: Customer;
  service: Service;
  lastVisitDate: string;
  /** Fecha sugerida para la próxima visita, "YYYY-MM-DD". */
  dueDate: string;
  /** Días hasta la fecha sugerida (negativo = atrasado). */
  daysUntilDue: number;
}

export interface RebookOptions {
  /** Instante actual (epoch ms). */
  now: number;
  timeZone: string;
  /** Incluir clientes cuya fecha sugerida cae dentro de los próximos N días. */
  windowDays: number;
}

/**
 * Detecta clientes que deberían volver a reservar, según su último servicio
 * atendido y el intervalo recomendado de ese servicio. Sin IA: reglas simples
 * y explicables. Excluye clientes sin consentimiento o con una cita futura.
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
      .filter(
        (b) => (b.status === "confirmed" || b.status === "pending_deposit") && Date.parse(b.startsAt) >= opts.now,
      )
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
    if (!customer.marketingConsent || hasUpcoming.has(customer.id)) continue;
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
