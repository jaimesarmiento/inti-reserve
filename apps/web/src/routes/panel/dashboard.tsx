import { useNow } from "@/lib/use-now";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  BLOCKING_STATUSES,
  addDays,
  formatPEN,
  localDateOf,
  parseHHMM,
  weekdayOf,
  zonedToUtc,
  type Booking,
} from "@inti-reserve/shared";
import { ArrowUpRight, CalendarCheck, Check, ExternalLink, Plus, Repeat, UserX, Wallet, X, Zap } from "lucide-react";
import {
  useAccount,
  useLookups,
  usePanelActions,
  usePanelData,
  useUpdateBooking,
} from "@/components/panel/panel-context";
import { RemindersCard } from "@/components/panel/reminders-card";
import { PageHeader } from "@/components/panel/shell";
import { Avatar } from "@/components/ui/avatar";
import { StatusBadge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardHeader, StatCard } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { PanelState } from "@/lib/api";
import { cn, formatDateLong, formatTime } from "@/lib/utils";

const active = (b: Booking) => b.status !== "cancelled";

/** The team's working, booked and blocked minutes on a day. */
function occupancy(state: PanelState, bookings: Booking[], date: string) {
  const tz = state.business.timeZone;
  const dayStart = zonedToUtc(date, 0, tz);
  const clip = (s: number, e: number, r: { start: number; end: number }) =>
    Math.max(0, Math.min(e, r.end) - Math.max(s, r.start));
  let work = 0;
  let booked = 0;
  let blocked = 0;
  for (const staff of state.staff) {
    const ranges = (staff.weeklyHours[weekdayOf(date)] ?? []).map((r) => ({
      start: parseHHMM(r.start),
      end: parseHHMM(r.end),
    }));
    const toMin = (iso: string) => (Date.parse(iso) - dayStart) / 60_000;
    for (const r of ranges) {
      work += r.end - r.start;
      for (const t of state.timeOff.filter((t) => t.staffId === staff.id))
        blocked += clip(toMin(t.startsAt), toMin(t.endsAt), r);
      for (const b of bookings.filter((b) => b.staffId === staff.id && BLOCKING_STATUSES.includes(b.status)))
        booked += clip(toMin(b.startsAt), toMin(b.endsAt), r);
    }
  }
  const free = Math.max(0, work - booked - blocked);
  return { work, booked, blocked, free };
}

export function DashboardPage() {
  const { data: state } = usePanelData();
  const lookups = useLookups(state);
  const { openNewBooking, openDetails, openWalkIn } = usePanelActions();
  const update = useUpdateBooking();
  const { data: account } = useAccount();
  const tz = state?.business.timeZone ?? "America/Lima";
  const now = useNow();
  const today = localDateOf(now, tz);

  const { data: bookings = [] } = useQuery({
    queryKey: ["bookings", addDays(today, -30), addDays(today, 7)],
    queryFn: () => api.listBookings(addDays(today, -30), addDays(today, 7)),
  });
  const { data: rebook = [] } = useQuery({ queryKey: ["rebook"], queryFn: () => api.getRebookSuggestions(7) });

  if (!state) return null;

  const dayOf = (b: Booking) => localDateOf(Date.parse(b.startsAt), tz);
  const todays = bookings.filter((b) => dayOf(b) === today && active(b));
  const upcoming = todays.filter(
    (b) => (b.status === "confirmed" || b.status === "pending_deposit") && Date.parse(b.endsAt) > now,
  );
  const done = todays.filter((b) => b.status === "completed");
  const expected = todays.filter((b) => b.status !== "no_show").reduce((s, b) => s + b.priceCents, 0);

  const past30 = bookings.filter((b) => dayOf(b) >= addDays(today, -30) && dayOf(b) < today);
  const attended = past30.filter((b) => b.status === "completed").length;
  const missed = past30.filter((b) => b.status === "no_show").length;
  const noShowRate = attended + missed ? Math.round((missed / (attended + missed)) * 100) : 0;

  const pendingDeposits = bookings.filter((b) => b.status === "pending_deposit" && Date.parse(b.endsAt) > now);
  const weekEnd = addDays(today, 6);
  const week = bookings.filter((b) => dayOf(b) >= today && dayOf(b) <= weekEnd && BLOCKING_STATUSES.includes(b.status));

  const occ = occupancy(
    state,
    bookings.filter((b) => dayOf(b) === today),
    today,
  );
  const pct = (n: number) => (occ.work ? Math.round((n / occ.work) * 100) : 0);
  const greetingName = (account?.user.name ?? state.staff.find((s) => s.role === "owner")?.name ?? "").split(" ")[0];
  const hasServices = state.services.some((s) => s.active);
  const hasBookableStaff = state.staff.some((st) => st.serviceIds.length > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hola, ${greetingName}`}
        subtitle={`Así va ${state.business.name} hoy, ${formatDateLong(today, tz).toLowerCase()}.`}
        actions={
          <>
            <Link
              to="/$slug"
              params={{ slug: state.business.slug }}
              target="_blank"
              className={buttonVariants({ variant: "outline" })}
            >
              <ExternalLink /> Página de reservas
            </Link>
            <Button variant="outline" onClick={openWalkIn}>
              <Zap /> Atender ahora
            </Button>
            <Button onClick={() => openNewBooking({ date: today })}>
              <Plus /> Nueva cita
            </Button>
          </>
        }
      />

      {(!hasServices || !hasBookableStaff) && (
        <GettingStarted hasServices={hasServices} hasBookableStaff={hasBookableStaff} slug={state.business.slug} />
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          icon={<CalendarCheck />}
          label="Citas hoy"
          value={todays.length}
          hint={`${done.length} ${done.length === 1 ? "atendida" : "atendidas"} · ${upcoming.length} por venir`}
        />
        <StatCard
          icon={<Wallet />}
          label="Ingreso estimado"
          value={formatPEN(expected)}
          hint="Citas de hoy, sin ausencias"
        />
        <StatCard
          icon={<UserX />}
          label="Ausencias (30 días)"
          value={`${noShowRate}%`}
          hint={`${missed} de ${attended + missed} citas`}
        />
        <Link to="/panel/por-volver" className="group">
          <StatCard
            tone="accent"
            icon={<Repeat />}
            label="Por volver"
            value={rebook.length}
            hint={
              <span className="inline-flex items-center gap-1 underline-offset-2 group-hover:underline">
                Clientes a quienes ya les toca <ArrowUpRight className="size-3" />
              </span>
            }
            className="h-full transition group-hover:brightness-[0.98]"
          />
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <Card className="p-5 sm:p-6">
          <CardHeader
            title="Ocupación de hoy"
            subtitle="Tiempo del equipo reservado, libre y bloqueado"
            action={
              <Link to="/panel/agenda" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Ver agenda
              </Link>
            }
          />
          {occ.work === 0 ? (
            <p className="mt-6 rounded-2xl bg-soft p-6 text-center text-sm text-muted">Hoy el local no atiende.</p>
          ) : (
            <>
              <div className="mt-6 flex h-11 gap-1 overflow-hidden rounded-xl text-xs font-semibold">
                <Seg pct={pct(occ.booked)} className="bg-primary text-primary-fg" />
                <Seg pct={pct(occ.free)} className="bg-accent text-accent-fg" />
                <Seg pct={pct(occ.blocked)} className="bg-stripes border border-dashed border-line text-muted" />
              </div>
              <div className="mt-2 flex gap-1 overflow-hidden text-xs text-muted">
                <span style={{ width: `${pct(occ.booked)}%` }} className="min-w-fit">
                  Reservado
                </span>
                <span style={{ width: `${pct(occ.free)}%` }} className="min-w-fit">
                  Libre
                </span>
                {occ.blocked > 0 && <span className="min-w-fit">Bloqueado</span>}
              </div>
              <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
                <Metric label="Horas libres" value={`${Math.floor(occ.free / 60)}h ${occ.free % 60}m`} />
                <Metric label="Próxima cita" value={upcoming[0] ? formatTime(upcoming[0].startsAt, tz) : "—"} />
                <Metric
                  label="Adelantos pendientes"
                  value={formatPEN(pendingDeposits.reduce((s, b) => s + b.depositCents, 0))}
                />
              </div>
            </>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                Adelantos por confirmar
                {pendingDeposits.length > 0 && (
                  <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-fg">
                    {pendingDeposits.length}
                  </span>
                )}
              </span>
            }
            subtitle="Revisa tu Yape y confirma"
          />
          {pendingDeposits.length === 0 ? (
            <p className="mt-6 rounded-2xl bg-soft p-6 text-center text-sm text-muted">No hay adelantos pendientes.</p>
          ) : (
            <ul className="mt-4 divide-y divide-line">
              {pendingDeposits.map((b) => {
                const c = lookups.customers.get(b.customerId);
                return (
                  <li key={b.id} className="flex items-center gap-3 py-3">
                    <Avatar name={c?.name ?? "?"} />
                    <button className="min-w-0 flex-1 text-left" onClick={() => openDetails(b)}>
                      <p className="truncate font-medium">{c?.name}</p>
                      <p className="truncate text-xs text-muted">
                        {formatPEN(b.depositCents)} · {lookups.services.get(b.serviceId)?.name} ·{" "}
                        {formatDateLong(dayOf(b), tz).split(",")[0]} {formatTime(b.startsAt, tz)}
                      </p>
                    </button>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label="Adelanto recibido"
                      title="Adelanto recibido"
                      onClick={() => update.mutate({ id: b.id, depositPaid: true })}
                    >
                      <Check />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Cancelar cita"
                      title="Cancelar cita"
                      onClick={() => update.mutate({ id: b.id, status: "cancelled" })}
                    >
                      <X />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      <RemindersCard state={state} bookings={bookings} today={today} />

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr] [&>*]:min-w-0">
        <Card className="p-5 sm:p-6">
          <CardHeader title="Citas de hoy" subtitle={`${todays.length} en total`} />
          {todays.length === 0 ? (
            <p className="mt-6 rounded-2xl bg-soft p-6 text-center text-sm text-muted">Sin citas para hoy.</p>
          ) : (
            <ol className="mt-4 space-y-1">
              {todays.map((b) => {
                const staff = lookups.staff.get(b.staffId);
                return (
                  <li key={b.id}>
                    <button
                      onClick={() => openDetails(b)}
                      className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-hover"
                    >
                      <span className="w-20 shrink-0 text-sm font-semibold tabular-nums">
                        {formatTime(b.startsAt, tz)}
                      </span>
                      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: staff?.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {lookups.customers.get(b.customerId)?.name}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {lookups.services.get(b.serviceId)?.name} · {staff?.name}
                        </span>
                      </span>
                      <StatusBadge status={b.status} className="hidden sm:inline-flex" />
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        <Card tone="inverse" className="flex flex-col justify-between gap-6 p-6">
          <div>
            <p className="text-sm text-inverse-muted">Próximos 7 días</p>
            <p className="mt-2 text-4xl font-semibold tracking-tight tabular-nums">
              {formatPEN(week.reduce((s, b) => s + b.priceCents, 0))}
            </p>
            <p className="mt-1 text-sm text-inverse-muted">en {week.length} citas reservadas</p>
          </div>
          <div className="grid grid-cols-7 items-end gap-1.5">
            {Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d, i, all) => {
              const n = week.filter((b) => dayOf(b) === d).length;
              const max = Math.max(1, ...all.map((x) => week.filter((b) => dayOf(b) === x).length));
              const wd = new Intl.DateTimeFormat("es-PE", { weekday: "narrow", timeZone: tz }).format(
                new Date(`${d}T12:00:00Z`),
              );
              return (
                <div key={d} className="flex flex-col items-center gap-1.5">
                  <span className="text-xs tabular-nums">{n || ""}</span>
                  <span
                    className={cn("w-full rounded-lg", i === 0 ? "bg-brand" : "bg-inverse-fg/20")}
                    style={{ height: `${Math.max(6, (n / max) * 72)}px` }}
                  />
                  <span className="text-xs text-inverse-muted uppercase">{wd}</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** Guide for a brand-new business: without services, or nobody performing them, the page gets no bookings. */
function GettingStarted({
  hasServices,
  hasBookableStaff,
  slug,
}: {
  hasServices: boolean;
  hasBookableStaff: boolean;
  slug: string;
}) {
  const steps = [
    {
      done: hasServices,
      title: "Crea tus servicios",
      text: "Nombre, duración y precio.",
      to: "/panel/servicios" as const,
    },
    {
      done: hasBookableStaff,
      title: "Indica quién los realiza y en qué horario",
      text: "Sin esto, tu página no muestra horarios.",
      to: "/panel/equipo" as const,
    },
  ];
  return (
    <Card tone="accent" className="p-5 sm:p-6">
      <h2 className="text-lg font-semibold">Primeros pasos</h2>
      <p className="mt-0.5 text-sm opacity-80">Dos pasos y tu página de reservas queda lista para compartir.</p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        {steps.map((st, i) => (
          <li key={st.title}>
            <Link
              to={st.to}
              className="flex h-full gap-3 rounded-2xl bg-surface p-4 text-fg transition hover:shadow-md"
            >
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold",
                  st.done ? "bg-emerald-600 text-white" : "bg-primary text-primary-fg",
                )}
                aria-hidden
              >
                {st.done ? <Check className="size-4" /> : i + 1}
              </span>
              <span>
                <span className="block font-medium">
                  {st.title}
                  {st.done && <span className="sr-only"> (hecho)</span>}
                </span>
                <span className="block text-sm text-muted">{st.text}</span>
              </span>
            </Link>
          </li>
        ))}
        <li className="flex gap-3 rounded-2xl bg-surface p-4">
          <span
            className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-fg"
            aria-hidden
          >
            3
          </span>
          <span>
            <span className="block font-medium">Comparte tu enlace</span>
            <span className="block text-sm break-all text-muted">
              {window.location.host}/{slug}
            </span>
          </span>
        </li>
      </ol>
    </Card>
  );
}

function Seg({ pct, className }: { pct: number; className: string }) {
  if (pct <= 0) return null;
  return (
    <div className={cn("flex items-center px-3", className)} style={{ width: `${pct}%` }}>
      {pct >= 8 && `${pct}%`}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-soft p-3 sm:p-4">
      <p className="truncate text-xs text-muted">{label}</p>
      <p className="mt-1 truncate text-base font-semibold tabular-nums sm:text-xl">{value}</p>
    </div>
  );
}
