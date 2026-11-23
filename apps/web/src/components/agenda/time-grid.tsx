import {
  localDateOf,
  localMinutesOf,
  parseHHMM,
  weekdayOf,
  zonedToUtc,
  type Booking,
  type StaffMember,
  type TimeOff,
} from "@inti-reserve/shared";
import type { ReactNode } from "react";
import type { useLookups } from "@/components/panel/panel-context";
import { useNow } from "@/lib/use-now";
import { cn, formatTime } from "@/lib/utils";

export interface GridColumn {
  key: string;
  date: string;
  staff: StaffMember;
  header: ReactNode;
  isToday: boolean;
}

const PX_PER_MIN = 1.15;
const SNAP_MIN = 15;

export const EVENT_STYLE: Record<Booking["status"], string> = {
  confirmed: "bg-primary text-primary-fg border-transparent",
  pending_deposit:
    "border-dashed border-amber-400 bg-amber-50 text-amber-950 dark:bg-amber-400/15 dark:text-amber-100 dark:border-amber-400/70",
  completed:
    "border-emerald-200 bg-emerald-50 text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-200 dark:border-emerald-400/30",
  no_show: "border-red-200 bg-red-50 text-red-800 dark:bg-red-400/10 dark:text-red-200 dark:border-red-400/30",
  cancelled: "border-line bg-soft text-subtle",
};

/** Rango horario visible: del inicio más temprano al cierre más tardío de cualquier profesional. */
export function visibleHours(staff: StaffMember[]): { startMin: number; endMin: number } {
  let start = 24 * 60;
  let end = 0;
  for (const s of staff)
    for (const ranges of Object.values(s.weeklyHours))
      for (const r of ranges) {
        start = Math.min(start, parseHHMM(r.start));
        end = Math.max(end, parseHHMM(r.end));
      }
  if (start >= end) return { startMin: 9 * 60, endMin: 19 * 60 };
  return { startMin: Math.floor(start / 60) * 60, endMin: Math.ceil(end / 60) * 60 };
}

/** Asigna carriles a eventos superpuestos para mostrarlos lado a lado. */
function layoutLanes(items: Booking[]): Map<string, { lane: number; lanes: number }> {
  const sorted = [...items].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const result = new Map<string, { lane: number; lanes: number }>();
  let cluster: { b: Booking; lane: number }[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) result.set(c.b.id, { lane: c.lane, lanes });
    cluster = [];
  };
  for (const b of sorted) {
    const s = Date.parse(b.startsAt);
    if (cluster.length && s >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => Date.parse(c.b.endsAt) > s).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ b, lane });
    clusterEnd = Math.max(clusterEnd, Date.parse(b.endsAt));
  }
  flush();
  return result;
}

export function TimeGrid({
  columns,
  bookings,
  timeOff,
  tz,
  hours,
  lookups,
  minColWidth = 0,
  onSlotClick,
  onEventClick,
}: {
  columns: GridColumn[];
  bookings: Booking[];
  timeOff: TimeOff[];
  tz: string;
  hours: { startMin: number; endMin: number };
  lookups: ReturnType<typeof useLookups>;
  minColWidth?: number;
  onSlotClick: (staffId: string, startsAt: string) => void;
  onEventClick: (b: Booking) => void;
}) {
  const now = useNow();
  const height = (hours.endMin - hours.startMin) * PX_PER_MIN;
  const hourMarks: number[] = [];
  for (let m = hours.startMin; m <= hours.endMin; m += 60) hourMarks.push(m);
  const top = (min: number) => (min - hours.startMin) * PX_PER_MIN;

  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: minColWidth ? columns.length * minColWidth + 56 : undefined }}>
        {/* Encabezados */}
        <div
          className="sticky top-0 z-10 grid border-b border-line bg-surface"
          style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(0, 1fr))` }}
        >
          <div />
          {columns.map((c) => (
            <div key={c.key} className="border-l border-line px-2 py-3 text-center first:border-l-0">
              {c.header}
            </div>
          ))}
        </div>

        {/* Cuerpo */}
        <div className="grid" style={{ gridTemplateColumns: `3.5rem repeat(${columns.length}, minmax(0, 1fr))` }}>
          <div className="relative" style={{ height }}>
            {hourMarks.slice(0, -1).map((m) => (
              <span
                key={m}
                className="absolute right-2 -translate-y-1/2 text-xs text-subtle tabular-nums first:translate-y-0"
                style={{ top: top(m) }}
              >
                {String(m / 60).padStart(2, "0")}:00
              </span>
            ))}
          </div>

          {columns.map((col) => {
            const ranges = (col.staff.weeklyHours[weekdayOf(col.date)] ?? []).map((r) => ({
              start: parseHHMM(r.start),
              end: parseHHMM(r.end),
            }));
            const dayStart = zonedToUtc(col.date, 0, tz);
            const toMin = (iso: string) => Math.round((Date.parse(iso) - dayStart) / 60_000);
            const events = bookings.filter(
              (b) => b.staffId === col.staff.id && localDateOf(Date.parse(b.startsAt), tz) === col.date,
            );
            const lanes = layoutLanes(events);
            const offs = timeOff.filter(
              (t) =>
                t.staffId === col.staff.id &&
                Date.parse(t.startsAt) < dayStart + 86_400_000 &&
                Date.parse(t.endsAt) > dayStart,
            );
            const nowMin = col.isToday ? localMinutesOf(now, tz) : -1;

            return (
              <div key={col.key} className="bg-stripes relative border-l border-line" style={{ height }}>
                {/*
                 * Horario laboral (lo demás queda a rayas). Cada tramo es un botón:
                 * con el mouse se agenda en la hora donde se hace clic; con teclado
                 * (detail === 0) se propone el inicio del tramo y el formulario
                 * muestra los horarios libres.
                 */}
                {ranges.map((r) => {
                  const from = Math.max(r.start, hours.startMin);
                  const to = Math.min(r.end, hours.endMin);
                  return (
                    <button
                      key={r.start}
                      type="button"
                      aria-label={`Nueva cita con ${col.staff.name}, ${formatTime(zonedToUtc(col.date, r.start, tz), tz)} a ${formatTime(zonedToUtc(col.date, r.end, tz), tz)}`}
                      className="absolute inset-x-0 cursor-pointer bg-surface transition-colors hover:bg-soft/60 focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      style={{ top: top(from), height: (to - from) * PX_PER_MIN }}
                      onClick={(e) => {
                        let min = r.start;
                        if (e.detail > 0) {
                          const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                          min = Math.floor((from + y / PX_PER_MIN) / SNAP_MIN) * SNAP_MIN;
                        }
                        onSlotClick(col.staff.id, new Date(zonedToUtc(col.date, min, tz)).toISOString());
                      }}
                    />
                  );
                })}
                {/* Líneas de hora */}
                {hourMarks.slice(1, -1).map((m) => (
                  <div
                    key={m}
                    className="pointer-events-none absolute inset-x-0 border-t border-line/70"
                    style={{ top: top(m) }}
                  />
                ))}
                {/* Descansos */}
                {offs.map((t) => {
                  const s = Math.max(toMin(t.startsAt), hours.startMin);
                  const e = Math.min(toMin(t.endsAt), hours.endMin);
                  if (e <= s) return null;
                  return (
                    <div
                      key={t.id}
                      className="bg-stripes absolute inset-x-1 flex items-start justify-center rounded-xl border border-dashed border-line bg-soft/80 p-2 text-xs font-medium text-muted"
                      style={{ top: top(s) + 1, height: (e - s) * PX_PER_MIN - 2 }}
                    >
                      <span className="rounded-full bg-surface px-2 py-0.5">{t.reason ?? "Bloqueado"}</span>
                    </div>
                  );
                })}
                {/* Citas */}
                {events.map((b) => {
                  const s = toMin(b.startsAt);
                  const e = toMin(b.endsAt);
                  const h = (e - s) * PX_PER_MIN - 3;
                  const { lane, lanes: n } = lanes.get(b.id)!;
                  const customer = lookups.customers.get(b.customerId);
                  const service = lookups.services.get(b.serviceId);
                  const strike = b.status === "cancelled" || b.status === "no_show";
                  return (
                    <button
                      key={b.id}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        onEventClick(b);
                      }}
                      className={cn(
                        "absolute flex flex-col justify-start overflow-hidden rounded-xl border px-2.5 py-1.5 text-left shadow-sm transition hover:z-10 hover:shadow-md focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring",
                        EVENT_STYLE[b.status],
                      )}
                      style={{
                        top: top(s) + 1.5,
                        height: Math.max(h, 22),
                        left: `calc(${(lane / n) * 100}% + 4px)`,
                        width: `calc(${100 / n}% - 8px)`,
                      }}
                    >
                      <p className={cn("truncate text-[0.8rem] leading-tight font-semibold", strike && "line-through")}>
                        {customer?.name}
                      </p>
                      {h >= 38 && (
                        <p className="truncate text-[0.72rem] leading-tight opacity-80">
                          {formatTime(b.startsAt, tz)} · {service?.name}
                        </p>
                      )}
                    </button>
                  );
                })}
                {/* Ahora */}
                {nowMin >= hours.startMin && nowMin <= hours.endMin && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    style={{ top: top(nowMin) }}
                  >
                    <span className="-ml-1 size-2 rounded-full bg-red-500" />
                    <span className="h-px flex-1 bg-red-500" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
