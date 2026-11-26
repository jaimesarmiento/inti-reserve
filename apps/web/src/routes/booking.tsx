import { useNow } from "@/lib/use-now";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import {
  addDays,
  formatPEN,
  localDateOf,
  localMinutesOf,
  peruMobileSchema,
  type Booking,
  type Service,
} from "@inti-reserve/shared";
import { ArrowLeft, Check, Clock, MapPin, MessageCircle, User, Users } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConflictError, api, type PublicBusiness } from "@/lib/api";
import { cn, formatDateLong, formatDateShort, formatTime, initials, whatsappLink } from "@/lib/utils";

const ANY = "any";
type Step = "service" | "staff" | "time" | "details" | "done";

interface Selection {
  service?: Service;
  staffChoice?: string; // id or ANY
  date?: string;
  slot?: { staffId: string; startsAt: string };
}

export function BookingPage() {
  const { slug } = useParams({ from: "/$slug" });
  const { data, isLoading, error } = useQuery({
    queryKey: ["public", slug],
    queryFn: () => api.getPublicBusiness(slug),
  });

  if (isLoading)
    return (
      <Shell>
        <p className="py-20 text-center text-muted">Cargando…</p>
      </Shell>
    );
  if (error || !data) {
    return (
      <Shell>
        <p className="py-20 text-center text-muted">No encontramos este negocio.</p>
      </Shell>
    );
  }
  return <BookingFlow slug={slug} data={data} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 pb-8">
      {children}
      <footer className="mt-auto pt-10 text-center text-xs text-subtle">
        Reservas con <Logo className="text-xs text-muted [&_svg]:size-3.5" />
      </footer>
    </div>
  );
}

function BookingFlow({ slug, data }: { slug: string; data: PublicBusiness }) {
  const { business, services, staff } = data;
  const [step, setStep] = useState<Step>("service");
  const [sel, setSel] = useState<Selection>({});
  const [booking, setBooking] = useState<Booking>();

  const staffForService = staff.filter((s) => sel.service && s.serviceIds.includes(sel.service.id));
  const staffName = (id: string) => staff.find((s) => s.id === id)?.name ?? "";

  const back: Partial<Record<Step, Step>> = {
    staff: "service",
    time: staffForService.length > 1 ? "staff" : "service",
    details: "time",
  };

  return (
    <Shell>
      <header className="sticky top-0 z-10 -mx-4 mb-4 flex items-center gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur">
        {back[step] ? (
          <Button variant="ghost" size="icon" aria-label="Volver" onClick={() => setStep(back[step]!)}>
            <ArrowLeft />
          </Button>
        ) : (
          <div className="grid size-9 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-fg">
            {initials(business.name)}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="truncate font-semibold">{business.name}</h1>
          {business.address && (
            <p className="flex items-center gap-1 truncate text-xs text-muted">
              <MapPin className="size-3" /> {business.address}
            </p>
          )}
        </div>
      </header>

      {step !== "done" && <Progress step={step} />}

      {step === "service" && (
        <section className="space-y-3">
          <StepTitle title="¿Qué servicio quieres?" />
          {services.map((service) => (
            <button
              key={service.id}
              className="w-full text-left"
              onClick={() => {
                const candidates = staff.filter((s) => s.serviceIds.includes(service.id));
                const only = candidates.length === 1 ? candidates[0]!.id : undefined;
                setSel({ service, staffChoice: only });
                setStep(only ? "time" : "staff");
              }}
            >
              <Card className="flex items-start justify-between gap-4 p-4 transition hover:border-primary">
                <div>
                  <p className="font-medium">{service.name}</p>
                  {service.description && <p className="mt-0.5 text-sm text-muted">{service.description}</p>}
                  <p className="mt-2 flex items-center gap-1 text-xs text-muted">
                    <Clock className="size-3.5" /> {service.durationMin} min
                    {depositLabel(business, service) && <> · {depositLabel(business, service)}</>}
                  </p>
                </div>
                <p className="font-semibold whitespace-nowrap">{formatPEN(service.priceCents)}</p>
              </Card>
            </button>
          ))}
        </section>
      )}

      {step === "staff" && (
        <section className="space-y-3">
          <StepTitle title="¿Con quién?" subtitle={sel.service?.name} />
          {[{ id: ANY, name: "Cualquier profesional", color: "#78716c" }, ...staffForService].map((s) => (
            <button
              key={s.id}
              className="w-full text-left"
              onClick={() => {
                setSel((p) => ({ ...p, staffChoice: s.id, slot: undefined }));
                setStep("time");
              }}
            >
              <Card className="flex items-center gap-3 p-4 transition hover:border-primary">
                <span
                  className="grid size-10 place-items-center rounded-full text-sm font-semibold text-white"
                  style={{ backgroundColor: s.color }}
                >
                  {s.id === ANY ? <Users className="size-5" /> : initials(s.name)}
                </span>
                <div>
                  <p className="font-medium">{s.name}</p>
                  {s.id === ANY && <p className="text-sm text-muted">Te mostramos todos los horarios libres</p>}
                </div>
              </Card>
            </button>
          ))}
        </section>
      )}

      {step === "time" && sel.service && (
        <TimeStep
          slug={slug}
          business={business}
          service={sel.service}
          staffChoice={sel.staffChoice ?? ANY}
          staffName={staffName}
          date={sel.date}
          onDate={(date) => setSel((p) => ({ ...p, date, slot: undefined }))}
          onPick={(slot) => {
            setSel((p) => ({ ...p, slot }));
            setStep("details");
          }}
        />
      )}

      {step === "details" && sel.service && sel.slot && (
        <DetailsStep
          slug={slug}
          business={business}
          service={sel.service}
          slot={sel.slot}
          staffName={staffName(sel.slot.staffId)}
          onConflict={() => {
            setSel((p) => ({ ...p, slot: undefined }));
            setStep("time");
          }}
          onDone={(b) => {
            setBooking(b);
            setStep("done");
          }}
        />
      )}

      {step === "done" && booking && sel.service && (
        <DoneStep business={business} service={sel.service} booking={booking} staffName={staffName(booking.staffId)} />
      )}
    </Shell>
  );
}

const STEPS: Step[] = ["service", "staff", "time", "details"];

function Progress({ step }: { step: Step }) {
  const idx = STEPS.indexOf(step);
  return (
    <div className="mb-5 flex gap-1.5" aria-hidden>
      {STEPS.map((s, i) => (
        <span key={s} className={cn("h-1 flex-1 rounded-full", i <= idx ? "bg-brand" : "bg-line")} />
      ))}
    </div>
  );
}

function StepTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-1">
      <h2 className="text-xl font-semibold">{title}</h2>
      {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
    </div>
  );
}

function TimeStep(props: {
  slug: string;
  business: PublicBusiness["business"];
  service: Service;
  staffChoice: string;
  staffName: (id: string) => string;
  date?: string;
  onDate: (date: string) => void;
  onPick: (slot: { staffId: string; startsAt: string }) => void;
}) {
  const { slug, business, service, staffChoice } = props;
  const tz = business.timeZone;
  const now = useNow();
  const today = localDateOf(now, tz);
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);
  const date = props.date ?? today;

  const { data, isFetching } = useQuery({
    queryKey: ["availability", slug, service.id, staffChoice, date],
    queryFn: () =>
      api.getAvailability(slug, {
        serviceId: service.id,
        date,
        staffId: staffChoice === ANY ? undefined : staffChoice,
      }),
  });

  // With "any staff member", each slot goes to the first free one.
  const slots = useMemo(() => {
    const byTime = new Map<string, string>();
    for (const s of data ?? []) for (const t of s.slots) if (!byTime.has(t)) byTime.set(t, s.staffId);
    return [...byTime].sort(([a], [b]) => a.localeCompare(b)).map(([startsAt, staffId]) => ({ startsAt, staffId }));
  }, [data]);

  const groups = [
    { label: "Mañana", items: slots.filter((s) => localMinutesOf(Date.parse(s.startsAt), tz) < 12 * 60) },
    {
      label: "Tarde",
      items: slots.filter((s) => {
        const m = localMinutesOf(Date.parse(s.startsAt), tz);
        return m >= 720 && m < 1080;
      }),
    },
    { label: "Noche", items: slots.filter((s) => localMinutesOf(Date.parse(s.startsAt), tz) >= 18 * 60) },
  ].filter((g) => g.items.length > 0);

  return (
    <section>
      <StepTitle
        title="Elige día y hora"
        subtitle={`${service.name} · ${staffChoice === ANY ? "Cualquier profesional" : props.staffName(staffChoice)}`}
      />
      <div className="-mx-4 mt-3 flex snap-x gap-2 overflow-x-auto px-4 pb-2">
        {days.map((d) => {
          const { weekday, day } = formatDateShort(d, tz);
          const active = d === date;
          return (
            <button
              key={d}
              onClick={() => props.onDate(d)}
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

      {isFetching && !data ? (
        <p className="py-10 text-center text-sm text-muted">Buscando horarios…</p>
      ) : groups.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted">
          No hay horarios libres este día. Prueba con otra fecha.
        </Card>
      ) : (
        <div className={cn("space-y-4 transition-opacity", isFetching && "opacity-60")}>
          {groups.map((g) => (
            <div key={g.label}>
              <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">{g.label}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {g.items.map((s) => (
                  <button
                    key={s.startsAt}
                    onClick={() => props.onPick(s)}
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
    </section>
  );
}

function Summary({
  business,
  service,
  startsAt,
  staffName,
}: {
  business: PublicBusiness["business"];
  service: Service;
  startsAt: string;
  staffName: string;
}) {
  const tz = business.timeZone;
  return (
    <Card className="divide-y divide-line text-sm">
      <Row label="Servicio" value={service.name} />
      <Row label="Profesional" value={staffName} />
      <Row label="Fecha" value={formatDateLong(localDateOf(Date.parse(startsAt), tz), tz)} />
      <Row label="Hora" value={`${formatTime(startsAt, tz)} (${service.durationMin} min)`} />
      <Row label="Precio" value={formatPEN(service.priceCents)} />
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-3">
      <span className="text-muted">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function DetailsStep(props: {
  slug: string;
  business: PublicBusiness["business"];
  service: Service;
  slot: { staffId: string; startsAt: string };
  staffName: string;
  onConflict: () => void;
  onDone: (b: Booking) => void;
}) {
  const { business, service, slot } = props;
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  // Unchecked by default: Peru's Law 29733 requires explicit consent, not a pre-checked box.
  const [consent, setConsent] = useState(false);
  const [phoneError, setPhoneError] = useState<string>();
  const [conflict, setConflict] = useState<string>();

  const mutation = useMutation({
    mutationFn: () =>
      api.createBooking(props.slug, {
        serviceId: service.id,
        staffId: slot.staffId,
        startsAt: slot.startsAt,
        customer: { name, phone, marketingConsent: consent },
      }),
    onSuccess: (b) => {
      void qc.invalidateQueries({ queryKey: ["availability", props.slug] });
      props.onDone(b);
    },
    onError: (err) => {
      if (err instanceof ConflictError) {
        void qc.invalidateQueries({ queryKey: ["availability", props.slug] });
        setConflict(err.message);
      }
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = peruMobileSchema.safeParse(phone);
    if (!parsed.success) return setPhoneError(parsed.error.issues[0]?.message);
    setPhoneError(undefined);
    mutation.mutate();
  };

  if (conflict) {
    return (
      <Card className="space-y-4 p-6 text-center">
        <p className="font-medium">{conflict}</p>
        <Button className="w-full" onClick={props.onConflict}>
          Ver otros horarios
        </Button>
      </Card>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <StepTitle title="Tus datos" subtitle="No necesitas crear una cuenta." />
      <Summary business={business} service={service} startsAt={slot.startsAt} staffName={props.staffName} />

      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Nombre</span>
        <input
          required
          minLength={2}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-12 w-full rounded-xl border border-line bg-surface px-4 outline-none focus:border-primary"
          placeholder="Tu nombre"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Celular (WhatsApp)</span>
        <div className="flex h-12 items-center rounded-xl border border-line bg-surface focus-within:border-primary">
          <span className="pl-4 text-muted">+51</span>
          <input
            required
            inputMode="tel"
            autoComplete="tel-national"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-full w-full rounded-xl bg-transparent px-2 outline-none"
            placeholder="987 654 321"
            aria-invalid={!!phoneError}
          />
        </div>
        {phoneError && <span className="mt-1 block text-sm text-red-600">{phoneError}</span>}
      </label>
      <label className="flex items-start gap-3 text-sm text-muted">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          className="mt-0.5 size-4 accent-[var(--primary)]"
        />
        <span>
          Acepto que {business.name} me envíe recordatorios y me avise cuando me toque volver. Puedo darme de baja
          cuando quiera.
        </span>
      </label>

      {depositLabel(business, service) && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
          {business.depositPolicy === "always"
            ? "Este servicio requiere"
            : "Si es tu primera visita, este servicio pide"}{" "}
          un adelanto de <strong>{formatPEN(service.depositCents)}</strong> por Yape para separar tu horario. Se
          descuenta del total y te indicaremos cómo pagarlo al confirmar.
        </p>
      )}

      {mutation.isError && !(mutation.error instanceof ConflictError) && (
        <p className="text-sm text-red-600">No pudimos registrar la reserva. Inténtalo otra vez.</p>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
        {mutation.isPending ? "Reservando…" : "Confirmar reserva"}
      </Button>
    </form>
  );
}

/** Short label for a service's deposit on the public page, or null if nobody pays one. */
function depositLabel(business: PublicBusiness["business"], service: Service): string | null {
  if (service.depositCents <= 0 || !business.yapeNumber || business.depositPolicy === "never") return null;
  const amount = `Adelanto ${formatPEN(service.depositCents)}`;
  return business.depositPolicy === "always" ? amount : `${amount} en tu primera visita`;
}

/** "6:30 p. m.", or "6:30 p. m. del jueves 27 de noviembre" when it is not today. */
function formatDue(iso: string, tz: string): string {
  const date = localDateOf(Date.parse(iso), tz);
  const time = formatTime(iso, tz);
  return date === localDateOf(Date.now(), tz)
    ? time
    : `${time} del ${formatDateLong(date, tz).toLowerCase().replace(",", "")}`;
}

function DoneStep({
  business,
  service,
  booking,
  staffName,
}: {
  business: PublicBusiness["business"];
  service: Service;
  booking: Booking;
  staffName: string;
}) {
  const needsDeposit = booking.status === "pending_deposit";
  const tz = business.timeZone;
  const message = `Hola, reservé ${service.name} el ${formatDateLong(localDateOf(Date.parse(booking.startsAt), tz), tz)} a las ${formatTime(booking.startsAt, tz)}.${needsDeposit ? " Te envío la captura del adelanto." : ""}`;

  return (
    <section className="space-y-5">
      <div className="pt-4 text-center">
        <div
          className={cn(
            "mx-auto mb-3 grid size-14 place-items-center rounded-full",
            needsDeposit ? "bg-amber-100" : "bg-emerald-100",
          )}
        >
          {needsDeposit ? <Clock className="size-7 text-amber-700" /> : <Check className="size-7 text-emerald-700" />}
        </div>
        <h2 className="text-2xl font-semibold">{needsDeposit ? "¡Casi listo!" : "¡Reserva confirmada!"}</h2>
        <p className="mt-1 text-muted">
          {needsDeposit ? "Tu horario queda separado mientras confirmamos el adelanto." : "Te esperamos."}
        </p>
      </div>

      <Summary business={business} service={service} startsAt={booking.startsAt} staffName={staffName} />

      {needsDeposit && business.yapeNumber && (
        <Card className="space-y-1 border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">
          <p className="font-semibold">Paga el adelanto de {formatPEN(booking.depositCents)}</p>
          <p>
            Yapea al <strong>{business.yapeNumber}</strong> a nombre de {business.name} y envía la captura por WhatsApp.
            El negocio confirmará tu cita cuando lo reciba.
          </p>
          {booking.depositDueAt && (
            <p>
              Envíalo antes de las <strong>{formatDue(booking.depositDueAt, tz)}</strong>; si no, el horario se libera
              para otra persona.
            </p>
          )}
        </Card>
      )}

      {business.phone && (
        <a
          href={whatsappLink(business.phone, message)}
          target="_blank"
          rel="noreferrer"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] font-medium text-[#06301a]"
        >
          <MessageCircle className="size-5" /> Escribir al negocio por WhatsApp
        </a>
      )}
      <p className="flex items-center justify-center gap-1 text-xs text-muted">
        <User className="size-3" /> Guarda este mensaje: para cambiar o cancelar, escríbele al negocio.
      </p>
    </section>
  );
}
