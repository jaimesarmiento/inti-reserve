import type { Interval, TimeRange, WeeklyHours } from "./types";
import { parseHHMM, weekdayOf, zonedToUtc } from "./time";

export interface SlotQuery {
  /** Business-local day, "YYYY-MM-DD". */
  date: string;
  timeZone: string;
  /** Service duration in minutes. */
  durationMin: number;
  /** How often (in minutes) a start time is offered. */
  stepMin: number;
  weeklyHours: WeeklyHours;
  /** Existing bookings and time off of the staff member (any day). */
  busy: Interval[];
  /** Current instant (epoch ms). */
  now: number;
  /** Minimum notice in minutes. */
  minNoticeMin: number;
}

/**
 * Computes the available start times for one staff member on one day.
 *
 * A slot is valid if [start, start + duration) fits entirely inside a working
 * range, does not overlap any busy interval and respects the minimum notice.
 * Returns sorted UTC epoch ms.
 *
 * It is a pure function used to display options. The database remains the
 * final authority: the exclusion constraint rejects overlaps even when two
 * customers confirm at the same time.
 */
export function computeSlots(q: SlotQuery): number[] {
  if (q.durationMin <= 0 || q.stepMin <= 0) return [];

  const ranges: TimeRange[] = q.weeklyHours[weekdayOf(q.date)] ?? [];
  const durationMs = q.durationMin * 60_000;
  const earliest = q.now + q.minNoticeMin * 60_000;
  const busy = [...q.busy].sort((a, b) => a.start - b.start);
  const slots = new Set<number>();

  for (const range of ranges) {
    const startMin = parseHHMM(range.start);
    const endMin = parseHHMM(range.end);
    for (let m = startMin; m + q.durationMin <= endMin; m += q.stepMin) {
      const start = zonedToUtc(q.date, m, q.timeZone);
      if (start < earliest) continue;
      if (overlapsAny({ start, end: start + durationMs }, busy)) continue;
      slots.add(start);
    }
  }

  return [...slots].sort((a, b) => a - b);
}

/** Half-open intervals [start, end): ending at 10:00 does not clash with starting at 10:00. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

function overlapsAny(slot: Interval, sortedBusy: Interval[]): boolean {
  for (const b of sortedBusy) {
    if (b.start >= slot.end) return false;
    if (overlaps(slot, b)) return true;
  }
  return false;
}
