import { useNow } from "@/lib/use-now";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { addDays, localDateOf, localTimeOf, parseLocalDate, weekdayOf, type Booking } from "@inti-reserve/shared";
import {
  CalendarDays,
  CalendarOff,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Columns3,
  List,
  Plus,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EVENT_STYLE, TimeGrid, visibleHours, type GridColumn } from "@/components/agenda/time-grid";
import { useLookups, usePanelActions, usePanelData } from "@/components/panel/panel-context";
import { PageHeader } from "@/components/panel/shell";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip, Segmented } from "@/components/ui/field";
import { api } from "@/lib/api";
import { cn, formatDateLong, formatTime } from "@/lib/utils";

export type AgendaView = "day" | "week" | "month" | "list";
export interface AgendaSearch {
  view?: AgendaView;
  date?: string;
  staff?: string;
}

const VIEWS: { value: AgendaView; label: string; icon: React.ReactNode }[] = [
  { value: "day", label: "Día", icon: <Columns3 /> },
  { value: "week", label: "Semana", icon: <CalendarRange /> },
  { value: "month", label: "Mes", icon: <CalendarDays /> },
  { value: "list", label: "Lista", icon: <List /> },
];

const LEGEND: Booking["status"][] = ["confirmed", "pending_deposit", "completed", "no_show"];

function useIsMobile() {
  const query = "(max-width: 767px)";
  const [mobile, setMobile] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const fn = () => setMobile(mq.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  return mobile;
}

const mondayOf = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));

function monthGrid(date: string): { start: string; end: string } {
  const { year, month } = parseLocalDate(date);
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  const start = mondayOf(first);
  return { start, end: addDays(start, 41) };
}

export function AgendaPage() {
  const search = useSearch({ from: "/panel/agenda" });
  const navigate = useNavigate({ from: "/panel/agenda" });
  const { data: state } = usePanelData();
  const lookups = useLookups(state);
  const { openNewBooking, openDetails, openWalkIn, openBlockTime } = usePanelActions();
  const mobile = useIsMobile();
  const [showCancelled, setShowCancelled] = useState(false);

  const tz = state?.business.timeZone ?? "America/Lima";
  const now = useNow();
  const today = localDateOf(now, tz);
  const view: AgendaView = search.view ?? (mobile ? "day" : "day");
  const date = search.date ?? today;
  const staffList = state?.staff ?? [];
  const selectedStaff = search.staff ?? staffList[0]?.id;

  // Day view: desktop shows the whole team; mobile, one staff member at a time.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const dayStaff = mobile
    ? staffList.filter((s) => s.id === selectedStaff)
    : staffList.filter((s) => !hidden.has(s.id));

  const range = useMemo(() => {
    if (view === "day") return { from: date, to: date };
    if (view === "week") return { from: mondayOf(date), to: addDays(mondayOf(date), 6) };
    if (view === "month") {
      const g = monthGrid(date);
      return { from: g.start, to: g.end };
    }
    return { from: date, to: addDays(date, 13) };
  }, [view, date]);

  const { data: bookingsRaw = [], isFetching } = useQuery({
    queryKey: ["bookings", range.from, range.to],
    queryFn: () => api.listBookings(range.from, range.to),
    enabled: !!state,
  });
  const bookings = showCancelled ? bookingsRaw : bookingsRaw.filter((b) => b.status !== "cancelled");

  const set = (patch: AgendaSearch) => void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const step = (dir: 1 | -1) => {
    if (view === "day") set({ date: addDays(date, dir) });
    else if (view === "week") set({ date: addDays(date, 7 * dir) });
    else if (view === "list") set({ date: addDays(date, 14 * dir) });
    else {
      const { year, month } = parseLocalDate(date);
      const d = new Date(Date.UTC(year, month - 1 + dir, 1));
      set({ date: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01` });
    }
  };

  const title = useMemo(() => {
    const fmt = (opts: Intl.DateTimeFormatOptions, d: string) =>
      new Intl.DateTimeFormat("es-PE", { ...opts, timeZone: tz }).format(new Date(`${d}T12:00:00Z`));
    if (view === "day") return formatDateLong(date, tz);
    if (view === "month") {
      const s = fmt({ month: "long", year: "numeric" }, date);
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    return `${fmt({ day: "numeric", month: "short" }, range.from)} – ${fmt({ day: "numeric", month: "short", year: "numeric" }, range.to)}`;
  }, [view, date, range, tz]);

  if (!state) return null;
  const hours = visibleHours(staffList);

  const dayHeader = (d: string) => {
    const wd = new Intl.DateTimeFormat("es-PE", { weekday: "short", timeZone: tz })
      .format(new Date(`${d}T12:00:00Z`))
      .replace(".", "");
    const isToday = d === today;
    return (
      <div className="flex flex-col items-center gap-1">
        <span className="text-xs text-muted capitalize">{wd}</span>
        <span
          className={cn(
            "grid size-9 place-items-center rounded-full text-lg font-semibold",
            isToday && "bg-primary text-primary-fg",
          )}
        >
          {parseLocalDate(d).day}
        </span>
      </div>
    );
  };

  let columns: GridColumn[] = [];
  if (view === "day") {
    columns = dayStaff.map((s) => ({
      key: s.id,
      date,
      staff: s,
      isToday: date === today,
      header: (
        <div className="flex items-center justify-center gap-2">
          <Avatar name={s.name} color={s.color} size="sm" />
          <div className="text-left">
            <p className="text-sm font-semibold">{s.name}</p>
            <p className="text-xs text-muted">
              {((n) => `${n} ${n === 1 ? "cita" : "citas"}`)(
                bookings.filter((b) => b.staffId === s.id && b.status !== "cancelled").length,
              )}
            </p>
          </div>
        </div>
      ),
    }));
  } else if (view === "week") {
    const staff = lookups.staff.get(selectedStaff!)!;
    columns = Array.from({ length: 7 }, (_, i) => addDays(range.from, i)).map((d) => ({
      key: d,
      date: d,
      staff,
      isToday: d === today,
      header: dayHeader(d),
    }));
  }

  return (
    <div>
      <PageHeader
        title="Agenda"
        subtitle="Citas, descansos y horarios libres de tu equipo."
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => openBlockTime({ date, staffId: view === "week" || mobile ? selectedStaff : undefined })}
            >
              <CalendarOff /> Bloquear
            </Button>
            <Button variant="outline" onClick={openWalkIn}>
              <Zap /> Atender ahora
            </Button>
            <Button
              onClick={() => openNewBooking({ date, staffId: view === "week" || mobile ? selectedStaff : undefined })}
            >
              <Plus /> Nueva cita
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-col gap-4 border-b border-line p-4 sm:p-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Anterior" onClick={() => step(-1)}>
              <ChevronLeft />
            </Button>
            <Button variant="outline" className="rounded-full" onClick={() => set({ date: today })}>
              Hoy
            </Button>
            <Button variant="outline" size="icon" aria-label="Siguiente" onClick={() => step(1)}>
              <ChevronRight />
            </Button>
            <h2
              className={cn(
                "ml-2 truncate text-lg font-semibold tracking-tight sm:text-2xl",
                isFetching && "opacity-60",
              )}
            >
              {title}
            </h2>
          </div>
          <Segmented value={view} onChange={(v) => set({ view: v })} options={VIEWS} className="self-start" />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          {staffList.map((s) => {
            const single = view === "week" || (view === "day" && mobile);
            const active = single ? s.id === selectedStaff : view === "day" ? !hidden.has(s.id) : true;
            return (
              <Chip
                key={s.id}
                color={s.color}
                active={active}
                onClick={() => {
                  if (single || view !== "day") return set({ staff: s.id });
                  setHidden((prev) => {
                    const next = new Set(prev);
                    if (next.has(s.id)) next.delete(s.id);
                    else if (staffList.length - next.size > 1) next.add(s.id);
                    return next;
                  });
                }}
              >
                {s.name}
              </Chip>
            );
          })}
          <span className="mx-1 hidden h-6 w-px bg-line sm:block" />
          <Chip active={showCancelled} onClick={() => setShowCancelled((v) => !v)}>
            Canceladas
          </Chip>
          <div className="ml-auto hidden items-center gap-3 text-xs text-muted lg:flex">
            {LEGEND.map((s) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className={cn("size-3 rounded border", EVENT_STYLE[s])} />
                {
                  {
                    confirmed: "Confirmada",
                    pending_deposit: "Espera adelanto",
                    completed: "Atendida",
                    no_show: "No asistió",
                    cancelled: "",
                  }[s]
                }
              </span>
            ))}
          </div>
        </div>

        {(view === "day" || view === "week") && (
          <div className="max-h-[calc(100dvh-16rem)] overflow-y-auto">
            <TimeGrid
              columns={columns}
              bookings={bookings}
              timeOff={state.timeOff}
              tz={tz}
              hours={hours}
              lookups={lookups}
              minColWidth={view === "week" ? 120 : 0}
              onSlotClick={(staffId, startsAt) => openNewBooking({ staffId, startsAt })}
              onEventClick={openDetails}
            />
          </div>
        )}

        {view === "month" && (
          <MonthView
            date={date}
            today={today}
            tz={tz}
            bookings={bookings}
            lookups={lookups}
            onPickDay={(d) => set({ view: "day", date: d })}
          />
        )}

        {view === "list" && (
          <ListView
            from={range.from}
            to={range.to}
            tz={tz}
            today={today}
            bookings={bookings}
            lookups={lookups}
            onOpen={openDetails}
          />
        )}
      </Card>
    </div>
  );
}

function MonthView({
  date,
  today,
  tz,
  bookings,
  lookups,
  onPickDay,
}: {
  date: string;
  today: string;
  tz: string;
  bookings: Booking[];
  lookups: ReturnType<typeof useLookups>;
  onPickDay: (d: string) => void;
}) {
  const { start } = monthGrid(date);
  const month = parseLocalDate(date).month;
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const byDay = new Map<string, Booking[]>();
  for (const b of bookings) {
    const d = localDateOf(Date.parse(b.startsAt), tz);
    byDay.set(d, [...(byDay.get(d) ?? []), b]);
  }

  return (
    <div className="p-3 sm:p-5">
      <div className="mb-2 grid grid-cols-7 text-xs font-medium text-muted">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d, i) => (
          <span key={d} className={cn("px-2", i >= 5 && "text-brand-strong")}>
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {days.map((d) => {
          const items = byDay.get(d) ?? [];
          const inMonth = parseLocalDate(d).month === month;
          return (
            <button
              key={d}
              onClick={() => onPickDay(d)}
              className={cn(
                "@container flex min-h-16 min-w-0 flex-col gap-1 rounded-2xl border p-1.5 text-left transition hover:border-primary sm:min-h-28 sm:p-2.5",
                inMonth ? "border-line bg-surface" : "border-transparent bg-soft/60 text-subtle",
              )}
            >
              <span
                className={cn(
                  "grid size-7 place-items-center rounded-full text-sm font-medium",
                  d === today && "bg-primary text-primary-fg",
                )}
              >
                {parseLocalDate(d).day}
              </span>
              {/* Mobile: dots; desktop: first bookings */}
              <span className="flex flex-wrap gap-0.5 sm:hidden">
                {items.slice(0, 4).map((b) => (
                  <span
                    key={b.id}
                    className="size-1.5 rounded-full"
                    style={{ backgroundColor: lookups.staff.get(b.staffId)?.color }}
                  />
                ))}
              </span>
              <span className="hidden w-full min-w-0 space-y-1 sm:block">
                {items.slice(0, 3).map((b) => (
                  <span
                    key={b.id}
                    title={`${localTimeOf(Date.parse(b.startsAt), tz)} · ${lookups.customers.get(b.customerId)?.name}`}
                    className="flex min-w-0 items-center gap-1 rounded-full bg-soft px-1.5 py-0.5 text-[0.7rem] lg:gap-1.5 lg:px-2 lg:text-xs"
                  >
                    <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: lookups.staff.get(b.staffId)?.color }}
                    />
                    {/* 24 h: shorter and without a.m./p.m. ambiguity */}
                    <span className="hidden shrink-0 tabular-nums @[7.5rem]:inline">
                      {localTimeOf(Date.parse(b.startsAt), tz)}
                    </span>
                    <span className="min-w-0 truncate">{lookups.customers.get(b.customerId)?.name.split(" ")[0]}</span>
                  </span>
                ))}
                {items.length > 3 && <span className="block px-2 text-xs text-muted">+{items.length - 3} más</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ListView({
  from,
  to,
  tz,
  today,
  bookings,
  lookups,
  onOpen,
}: {
  from: string;
  to: string;
  tz: string;
  today: string;
  bookings: Booking[];
  lookups: ReturnType<typeof useLookups>;
  onOpen: (b: Booking) => void;
}) {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const groups = days
    .map((d) => ({ d, items: bookings.filter((b) => localDateOf(Date.parse(b.startsAt), tz) === d) }))
    .filter((g) => g.items.length > 0);

  if (groups.length === 0) return <p className="p-10 text-center text-muted">No hay citas en estas dos semanas.</p>;

  return (
    <div className="divide-y divide-line">
      {groups.map(({ d, items }) => (
        <section key={d} className="px-4 py-4 sm:px-5">
          <h3 className="mb-2 text-sm font-semibold">
            {d === today ? "Hoy · " : ""}
            {formatDateLong(d, tz)}
          </h3>
          <div className="space-y-1">
            {items.map((b) => {
              const staff = lookups.staff.get(b.staffId);
              return (
                <button
                  key={b.id}
                  onClick={() => onOpen(b)}
                  className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-hover"
                >
                  <span className="w-20 shrink-0 text-sm font-semibold tabular-nums">{formatTime(b.startsAt, tz)}</span>
                  <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: staff?.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {lookups.customers.get(b.customerId)?.name}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {lookups.services.get(b.serviceId)?.name} · {staff?.name}
                    </span>
                  </span>
                  <StatusBadge status={b.status} />
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
