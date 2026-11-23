import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { addDays, formatPEN, localDateOf, type Booking, type BookingStatus } from "@inti-reserve/shared";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MessageCircle,
  RotateCcw,
  Repeat,
  UserX,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useState } from "react";
import { Logo } from "@/components/logo";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { DemoState } from "@/lib/mock-data";
import { cn, formatDateLong, formatTime, initials, whatsappLink } from "@/lib/utils";

type Tab = "agenda" | "rebook" | "customers";

const TABS: { id: Tab; label: string; icon: typeof CalendarDays }[] = [
  { id: "agenda", label: "Agenda", icon: CalendarDays },
  { id: "rebook", label: "Por volver", icon: Repeat },
  { id: "customers", label: "Clientes", icon: Users },
];

export function PanelPage() {
  const [tab, setTab] = useState<Tab>("agenda");
  const qc = useQueryClient();
  const { data: state } = useQuery({ queryKey: ["dashboard"], queryFn: api.getDashboard });

  if (!state) return <p className="py-20 text-center text-stone-500">Cargando…</p>;

  return (
    <div className="mx-auto min-h-dvh max-w-5xl pb-24 sm:pb-8">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/" aria-label="Inicio">
              <Logo className="[&>svg]:size-5 text-sm" />
            </Link>
            <span className="text-stone-300">/</span>
            <span className="truncate text-sm font-medium">{state.business.name}</span>
          </div>
          <div className="flex items-center gap-1">
            <Link
              to="/$slug"
              params={{ slug: state.business.slug }}
              className="hidden items-center gap-1 rounded-lg px-2 py-1 text-sm text-stone-600 hover:bg-stone-100 sm:flex"
            >
              Página pública <ExternalLink className="size-3.5" />
            </Link>
            <Button
              variant="ghost"
              size="sm"
              title="Restaurar datos de demostración"
              onClick={() => {
                api.resetDemo();
                void qc.invalidateQueries();
              }}
            >
              <RotateCcw /> <span className="hidden sm:inline">Reiniciar demo</span>
            </Button>
          </div>
        </div>
        <nav className="hidden gap-1 px-4 sm:flex">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium",
                tab === t.id ? "border-brand-500 text-ink" : "border-transparent text-stone-500 hover:text-ink",
              )}
            >
              <t.icon className="size-4" /> {t.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="px-4 pt-4">
        {tab === "agenda" && <Agenda state={state} />}
        {tab === "rebook" && <Rebook state={state} />}
        {tab === "customers" && <Customers />}
      </main>

      {/* Navegación inferior en celular */}
      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn("flex flex-col items-center gap-0.5 py-2 text-xs", tab === t.id ? "text-ink" : "text-stone-400")}
          >
            <t.icon className={cn("size-5", tab === t.id && "text-brand-600")} />
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Agenda({ state }: { state: DemoState }) {
  const tz = state.business.timeZone;
  const today = localDateOf(Date.now(), tz);
  const [date, setDate] = useState(today);
  const qc = useQueryClient();

  const { data: bookings = [], isFetching } = useQuery({
    queryKey: ["bookings", date],
    queryFn: () => api.listBookingsForDay(date),
  });

  const update = useMutation({
    mutationFn: ({ id, ...patch }: { id: string; status?: BookingStatus; depositPaid?: boolean }) => api.updateBooking(id, patch),
    onSuccess: () => void qc.invalidateQueries(),
  });

  const active = bookings.filter((b) => b.status !== "cancelled");
  const expected = active.filter((b) => b.status !== "no_show").reduce((s, b) => s + b.priceCents, 0);
  const noShows = bookings.filter((b) => b.status === "no_show").length;
  const pendingDeposits = bookings.filter((b) => b.status === "pending_deposit").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{date === today ? "Hoy" : formatDateLong(date, tz)}</h1>
          {date === today && <p className="text-sm text-stone-500">{formatDateLong(date, tz)}</p>}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))}>
            <ChevronLeft />
          </Button>
          {date !== today && (
            <Button variant="outline" size="sm" className="h-9" onClick={() => setDate(today)}>
              Hoy
            </Button>
          )}
          <Button variant="outline" size="icon" aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))}>
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Citas" value={String(active.length)} />
        <Stat label="Ingreso estimado" value={formatPEN(expected)} />
        <Stat
          label={pendingDeposits ? "Adelantos pendientes" : "Ausencias"}
          value={String(pendingDeposits || noShows)}
          tone={pendingDeposits ? "amber" : noShows ? "red" : undefined}
        />
      </div>

      <div className={cn("grid gap-4 transition-opacity md:grid-cols-2", isFetching && "opacity-60")}>
        {state.staff.map((st) => {
          const mine = bookings.filter((b) => b.staffId === st.id);
          return (
            <section key={st.id}>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <span className="size-2.5 rounded-full" style={{ backgroundColor: st.color }} />
                {st.name}
                <span className="font-normal text-stone-400">· {mine.filter((b) => b.status !== "cancelled").length} citas</span>
              </h2>
              {mine.length === 0 ? (
                <Card className="p-4 text-sm text-stone-500">Sin citas este día.</Card>
              ) : (
                <div className="space-y-2">
                  {mine.map((b) => (
                    <BookingCard
                      key={b.id}
                      booking={b}
                      state={state}
                      color={st.color}
                      busy={update.isPending && update.variables?.id === b.id}
                      onUpdate={(patch) => update.mutate({ id: b.id, ...patch })}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "amber" | "red" }) {
  return (
    <Card className={cn("p-3", tone === "amber" && "border-amber-200 bg-amber-50", tone === "red" && "border-red-200 bg-red-50")}>
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold">{value}</p>
    </Card>
  );
}

function BookingCard({
  booking,
  state,
  color,
  busy,
  onUpdate,
}: {
  booking: Booking;
  state: DemoState;
  color: string;
  busy: boolean;
  onUpdate: (patch: { status?: BookingStatus; depositPaid?: boolean }) => void;
}) {
  const tz = state.business.timeZone;
  const customer = state.customers.find((c) => c.id === booking.customerId);
  const service = state.services.find((s) => s.id === booking.serviceId);
  const isOpen = booking.status === "confirmed" || booking.status === "pending_deposit";
  const isPast = Date.parse(booking.startsAt) <= Date.now();

  return (
    <Card className={cn("overflow-hidden", booking.status === "cancelled" && "opacity-60")}>
      <div className="flex gap-3 p-3" style={{ borderLeft: `4px solid ${color}` }}>
        <div className="w-[4.75rem] shrink-0 text-sm whitespace-nowrap">
          <p className="font-semibold">{formatTime(booking.startsAt, tz)}</p>
          <p className="text-xs text-stone-400">{formatTime(booking.endsAt, tz)}</p>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className={cn("truncate font-medium", booking.status === "cancelled" && "line-through")}>{customer?.name}</p>
            <StatusBadge status={booking.status} />
          </div>
          <p className="text-sm text-stone-500">
            {service?.name} · {formatPEN(booking.priceCents)}
          </p>
          {booking.depositCents > 0 && (
            <p className={cn("mt-1 text-xs", booking.depositPaid ? "text-emerald-700" : "text-amber-700")}>
              Adelanto {formatPEN(booking.depositCents)} · {booking.depositPaid ? "recibido" : "pendiente"}
            </p>
          )}
        </div>
      </div>

      {isOpen && (
        <div className="flex flex-wrap gap-1.5 border-t border-stone-100 bg-stone-50/60 px-3 py-2">
          {booking.status === "pending_deposit" && (
            <Button size="sm" variant="brand" disabled={busy} onClick={() => onUpdate({ depositPaid: true })}>
              <Wallet /> Adelanto recibido
            </Button>
          )}
          {isPast && (
            <>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onUpdate({ status: "completed" })}>
                <Check /> Atendida
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onUpdate({ status: "no_show" })}>
                <UserX /> No asistió
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onUpdate({ status: "cancelled" })}>
            <X /> Cancelar
          </Button>
          {customer && (
            <a
              href={whatsappLink(customer.phone, `Hola ${customer.name.split(" ")[0]}, te escribimos de ${state.business.name} por tu cita de las ${formatTime(booking.startsAt, tz)}.`)}
              target="_blank"
              rel="noreferrer"
              className="ml-auto inline-flex h-8 items-center gap-1 rounded-xl px-2 text-sm text-emerald-700 hover:bg-emerald-50"
            >
              <MessageCircle className="size-4" /> WhatsApp
            </a>
          )}
        </div>
      )}
    </Card>
  );
}

function Rebook({ state }: { state: DemoState }) {
  const tz = state.business.timeZone;
  const { data = [], isLoading } = useQuery({ queryKey: ["rebook"], queryFn: () => api.getRebookSuggestions(7) });
  const bookingUrl = `${window.location.origin}/${state.business.slug}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Clientes por volver</h1>
        <p className="text-sm text-stone-500">
          Según su última visita y cada cuánto se repite el servicio. Solo clientes que aceptaron recibir avisos y sin cita
          próxima.
        </p>
      </div>

      {isLoading ? (
        <p className="py-10 text-center text-sm text-stone-500">Calculando…</p>
      ) : data.length === 0 ? (
        <Card className="p-6 text-center text-sm text-stone-600">Nadie pendiente esta semana. 🎉</Card>
      ) : (
        <div className="space-y-2">
          {data.map((s) => {
            const first = s.customer.name.split(" ")[0];
            const text = `¡Hola ${first}! Ya van unas semanas desde tu último ${s.service.name.toLowerCase()} en ${state.business.name}. ¿Te separamos un horario? Reserva aquí: ${bookingUrl}`;
            return (
              <Card key={s.customer.id} className="flex items-center gap-3 p-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-stone-100 text-sm font-semibold text-stone-600">
                  {initials(s.customer.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{s.customer.name}</p>
                  <p className="truncate text-sm text-stone-500">{s.service.name}</p>
                  <p className="truncate text-xs text-stone-400">
                    Última visita: {formatDateLong(s.lastVisitDate, tz).toLowerCase()}
                  </p>
                  <Badge className={cn("mt-1", s.daysUntilDue < 0 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800")}>
                    {s.daysUntilDue < 0
                      ? `Atrasado ${-s.daysUntilDue} ${-s.daysUntilDue === 1 ? "día" : "días"}`
                      : s.daysUntilDue === 0
                        ? "Le toca hoy"
                        : `Le toca en ${s.daysUntilDue} ${s.daysUntilDue === 1 ? "día" : "días"}`}
                  </Badge>
                </div>
                <a
                  href={whatsappLink(s.customer.phone, text)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[#25D366] px-3 text-sm font-medium text-white"
                >
                  <MessageCircle className="size-4" /> Invitar
                </a>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Customers() {
  const { data = [], isLoading } = useQuery({ queryKey: ["customers"], queryFn: api.listCustomers });
  const tz = "America/Lima";

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Clientes</h1>
      {isLoading ? (
        <p className="py-10 text-center text-sm text-stone-500">Cargando…</p>
      ) : (
        <Card className="divide-y divide-stone-100">
          {data.map((c) => (
            <div key={c.id} className="flex items-center gap-3 p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-stone-100 text-xs font-semibold text-stone-600">
                {initials(c.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="truncate text-xs text-stone-500">
                  {c.phone.replace(/^\+51(\d{3})(\d{3})(\d{3})$/, "+51 $1 $2 $3")}
                  {c.lastVisit && <> · última visita {formatDateLong(localDateOf(Date.parse(c.lastVisit), tz), tz).toLowerCase()}</>}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1 text-xs">
                <span className="text-stone-600">
                  {c.visits} {c.visits === 1 ? "visita" : "visitas"}
                </span>
                {c.noShows > 0 && <Badge className="bg-red-100 text-red-700">{c.noShows} ausencia</Badge>}
                {!c.marketingConsent && <Badge className="bg-stone-100 text-stone-500">Sin avisos</Badge>}
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
