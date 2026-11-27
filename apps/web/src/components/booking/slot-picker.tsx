import { addDays, localDateOf, localMinutesOf } from "@inti-reserve/shared";
import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { useNow } from "@/lib/use-now";
import { cn, formatDateLong, formatDateShort, formatTime } from "@/lib/utils";

export interface PickableSlot {
  startsAt: string;
  staffId: string;
}

/**
 * Day strip + free times grouped by morning, afternoon and evening. Used by the
 * public booking page and by a customer rescheduling through their link. The
 * caller fetches the slots for the chosen date.
 */
export function SlotPicker({
  timeZone: tz,
  date: chosen,
  onDate,
  slots,
  loading,
  onPick,
  days: dayCount = 14,
}: {
  timeZone: string;
  date?: string;
  onDate: (date: string) => void;
  slots: PickableSlot[] | undefined;
  loading: boolean;
  onPick: (slot: PickableSlot) => void;
  days?: number;
}) {
  const now = useNow();
  const today = localDateOf(now, tz);
  const days = useMemo(() => Array.from({ length: dayCount }, (_, i) => addDays(today, i)), [today, dayCount]);
  const date = chosen ?? today;

  const groups = [
    { label: "Mañana", items: (slots ?? []).filter((s) => localMinutesOf(Date.parse(s.startsAt), tz) < 12 * 60) },
    {
      label: "Tarde",
      items: (slots ?? []).filter((s) => {
        const m = localMinutesOf(Date.parse(s.startsAt), tz);
        return m >= 720 && m < 1080;
      }),
    },
    { label: "Noche", items: (slots ?? []).filter((s) => localMinutesOf(Date.parse(s.startsAt), tz) >= 18 * 60) },
  ].filter((g) => g.items.length > 0);

  return (
    <>
      <div className="-mx-4 mt-3 flex snap-x gap-2 overflow-x-auto px-4 pb-2">
        {days.map((d) => {
          const { weekday, day } = formatDateShort(d, tz);
          const active = d === date;
          return (
            <button
              key={d}
              onClick={() => onDate(d)}
              className={cn(
                "flex w-14 shrink-0 snap-start flex-col items-center rounded-xl border py-2 transition",
                active ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface hover:border-muted",
              )}
            >
              <span className={cn("text-xs", active ? "text-primary-fg/70" : "text-muted")}>
                {d === today ? "Hoy" : weekday}
              </span>
              <span className="text-lg font-semibold">{day}</span>
            </button>
          );
        })}
      </div>

      <p className="mt-4 mb-3 text-sm font-medium text-muted">{formatDateLong(date, tz)}</p>

      {loading && !slots ? (
        <p className="py-10 text-center text-sm text-muted">Buscando horarios…</p>
      ) : groups.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">
          No hay horarios libres este día. Prueba con otra fecha.
        </Card>
      ) : (
        <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")}>
          {groups.map((g) => (
            <div key={g.label}>
              <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">{g.label}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {g.items.map((s) => (
                  <button
                    key={s.startsAt}
                    onClick={() => onPick(s)}
                    className="h-11 rounded-xl border border-line bg-surface text-sm font-medium transition hover:border-primary hover:bg-accent"
                  >
                    {formatTime(s.startsAt, tz)}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
