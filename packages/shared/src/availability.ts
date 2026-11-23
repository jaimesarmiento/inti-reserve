import type { Interval, TimeRange, WeeklyHours } from "./types";
import { parseHHMM, weekdayOf, zonedToUtc } from "./time";

export interface SlotQuery {
  /** Día local del negocio, "YYYY-MM-DD". */
  date: string;
  timeZone: string;
  /** Duración del servicio en minutos. */
  durationMin: number;
  /** Cada cuántos minutos se ofrece un horario de inicio. */
  stepMin: number;
  weeklyHours: WeeklyHours;
  /** Citas existentes y bloqueos del profesional (de cualquier día). */
  busy: Interval[];
  /** Instante actual (epoch ms). */
  now: number;
  /** Anticipación mínima en minutos. */
  minNoticeMin: number;
}

/**
 * Calcula los horarios de inicio disponibles para un profesional en un día.
 *
 * Un horario es válido si [inicio, inicio + duración) cabe completo dentro de un
 * tramo laboral, no se superpone con ningún intervalo ocupado y respeta la
 * anticipación mínima. Devuelve epoch ms UTC ordenados.
 *
 * Es una función pura y sirve para mostrar opciones. La base de datos sigue
 * siendo la autoridad final: la exclusion constraint rechaza superposiciones
 * aunque dos clientes confirmen al mismo tiempo.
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

/** Intervalos semiabiertos [start, end): terminar a las 10:00 no choca con empezar a las 10:00. */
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
