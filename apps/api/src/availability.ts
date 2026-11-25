import { and, eq, gt, inArray, lt, ne } from "drizzle-orm";
import {
  BLOCKING_STATUSES,
  addDays,
  computeSlots,
  formatHHMM,
  weekdayOf,
  zonedToUtc,
  type Interval,
  type WeeklyHours,
} from "@inti-reserve/shared";
import type { Tx } from "./db/client";
import { bookings, timeOff, workingHours } from "./db/schema";

type BusinessRow = { timeZone: string; slotStepMin: number; minNoticeMin: number };

export interface SlotOptions {
  /** Desde el panel no se exige anticipación mínima y se puede registrar lo ya ocurrido hoy. */
  ignoreNotice?: boolean;
  /** Ignora esta reserva al calcular la ocupación (para reprogramarla). */
  excludeBookingId?: string;
}

/** Horarios disponibles de cada profesional para un servicio y un día. Debe correr dentro de withTenant. */
export async function staffSlotsForDay(
  tx: Tx,
  business: BusinessRow,
  durationMin: number,
  staffIds: string[],
  date: string,
  now: number,
  opts: SlotOptions = {},
): Promise<Map<string, number[]>> {
  const result = new Map<string, number[]>();
  if (staffIds.length === 0) return result;

  const dayStart = new Date(zonedToUtc(date, 0, business.timeZone));
  const dayEnd = new Date(zonedToUtc(addDays(date, 1), 0, business.timeZone));
  const weekday = weekdayOf(date);

  const [hours, booked, off] = await Promise.all([
    tx
      .select()
      .from(workingHours)
      .where(and(inArray(workingHours.staffId, staffIds), eq(workingHours.weekday, weekday))),
    tx
      .select({ staffId: bookings.staffId, startsAt: bookings.startsAt, endsAt: bookings.endsAt })
      .from(bookings)
      .where(
        and(
          inArray(bookings.staffId, staffIds),
          inArray(bookings.status, [...BLOCKING_STATUSES]),
          lt(bookings.startsAt, dayEnd),
          gt(bookings.endsAt, dayStart),
          opts.excludeBookingId ? ne(bookings.id, opts.excludeBookingId) : undefined,
        ),
      ),
    tx
      .select({ staffId: timeOff.staffId, startsAt: timeOff.startsAt, endsAt: timeOff.endsAt })
      .from(timeOff)
      .where(and(inArray(timeOff.staffId, staffIds), lt(timeOff.startsAt, dayEnd), gt(timeOff.endsAt, dayStart))),
  ]);

  for (const staffId of staffIds) {
    const weeklyHours: WeeklyHours = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    weeklyHours[weekday] = hours
      .filter((h) => h.staffId === staffId)
      .sort((a, b) => a.startMin - b.startMin)
      .map((h) => ({ start: formatHHMM(h.startMin), end: formatHHMM(h.endMin) }));

    const busy: Interval[] = [...booked, ...off]
      .filter((b) => b.staffId === staffId)
      .map((b) => ({ start: b.startsAt.getTime(), end: b.endsAt.getTime() }));

    result.set(
      staffId,
      computeSlots({
        date,
        timeZone: business.timeZone,
        durationMin,
        stepMin: business.slotStepMin,
        weeklyHours,
        busy,
        // Desde el panel se puede agendar cualquier hueco del día, incluso uno ya pasado.
        now: opts.ignoreNotice ? dayStart.getTime() : now,
        minNoticeMin: opts.ignoreNotice ? 0 : business.minNoticeMin,
      }),
    );
  }
  return result;
}
