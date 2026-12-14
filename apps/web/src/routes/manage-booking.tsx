import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import { formatPEN, localDateOf, type ManagedBooking } from "@inti-reserve/shared";
import { CalendarClock, CalendarX, Check, CircleAlert, Clock, MessageCircle } from "lucide-react";
import { useState } from "react";
import { SlotPicker, type PickableSlot } from "@/components/booking/slot-picker";
import { Logo } from "@/components/logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/field";
import { ApiError, api } from "@/lib/api";
import { isDemo } from "@/lib/mode";
import { cn, formatDateLong, formatTime, whatsappLink } from "@/lib/utils";

/**
 * /cita/<code>: the customer's own booking, from the link in their
 * confirmation or reminder. They can reschedule it (same service and staff
 * member) or cancel it, without an account.
 */
export function ManageBookingPage() {
  const { code } = useParams({ from: "/cita/$code" });
  const {
    data: booking,
    isPending,
    isError,
  } = useQuery({
    queryKey: ["managed-booking", code],
    queryFn: () => api.getManagedBooking(code),
    retry: false,
  });

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 pb-8">
      <main className="flex-1 pt-6">
        {isPending ? (
          <p className="py-20 text-center text-muted" role="status">
            Cargando tu cita…
          </p>
        ) : isError || !booking ? (
          <section className="py-16 text-center">
            <CircleAlert className="mx-auto size-10 text-muted" aria-hidden />
            <h1 className="mt-4 text-2xl font-semibold">Enlace no válido</h1>
            <p className="mt-2 text-muted">
              Revisa que hayas abierto el enlace completo que te enviamos, o escríbele al negocio.
            </p>
          </section>
        ) : (
          <ManagedView code={code} booking={booking} />
        )}
      </main>
      <footer className="pt-10 text-center text-xs text-subtle">
        Reservas con <Logo className="text-xs text-muted [&_svg]:size-3.5" />
      </footer>
    </div>
  );
}

const STATUS_TEXT: Record<ManagedBooking["status"], { title: string; tone: string }> = {
  confirmed: {
    title: "Tu cita está confirmada",
    tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
  },
  pending_deposit: {
    title: "Tu cita espera el adelanto",
    tone: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  },
  cancelled: { title: "Esta cita fue cancelada", tone: "bg-soft text-muted" },
  completed: { title: "Esta cita ya fue atendida", tone: "bg-soft text-muted" },
  no_show: { title: "Esta cita ya pasó", tone: "bg-soft text-muted" },
};

function ManagedView({ code, booking }: { code: string; booking: ManagedBooking }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"view" | "reschedule">("view");
  // Start on the booking's own day: moving it a little is the most common change.
  const [date, setDate] = useState(() => localDateOf(Date.parse(booking.startsAt), booking.business.timeZone));
  const [picked, setPicked] = useState<PickableSlot>();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [notice, setNotice] = useState<string>();
  const { business } = booking;
  const tz = business.timeZone;
  const when = (iso: string) =>
    `${formatDateLong(localDateOf(Date.parse(iso), tz), tz).toLowerCase()} a las ${formatTime(iso, tz)}`;

  const onSaved = (next: ManagedBooking) => qc.setQueryData(["managed-booking", code], next);

  const slots = useQuery({
    queryKey: ["managed-availability", code, date],
    queryFn: () => api.getManagedAvailability(code, date),
    enabled: mode === "reschedule",
    select: (list): PickableSlot[] => list.map((startsAt) => ({ startsAt, staffId: "" })),
  });

  const reschedule = useMutation({
    mutationFn: (startsAt: string) => api.rescheduleManagedBooking(code, startsAt),
    onSuccess: (next) => {
      onSaved(next);
      setMode("view");
      setPicked(undefined);
      setNotice(`Listo: tu cita ahora es el ${when(next.startsAt)}.`);
      void qc.invalidateQueries({ queryKey: ["managed-availability", code] });
    },
  });

  const cancel = useMutation({
    mutationFn: () => api.cancelManagedBooking(code),
    onSuccess: (next) => {
      onSaved(next);
      setConfirmCancel(false);
      setNotice("Tu cita fue cancelada. Gracias por avisar: el horario queda libre para otra persona.");
    },
  });

  const status = STATUS_TEXT[booking.status];
  const errorOf = (err: unknown) =>
    err instanceof ApiError ? err.message : "No se pudo completar. Inténtalo otra vez.";

  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm text-muted">{business.name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Tu cita</h1>
        <span className={cn("mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-medium", status.tone)}>
          {status.title}
        </span>
      </header>

      {/* Always mounted so the result is announced; visually hidden while empty. */}
      <p role="status" className={notice ? "text-sm font-medium text-emerald-700 dark:text-emerald-300" : "sr-only"}>
        {notice}
      </p>

      <Card className="divide-y divide-line text-sm">
        <Row label="Servicio" value={booking.serviceName} />
        <Row label="Profesional" value={booking.staffName} />
        <Row label="Fecha" value={formatDateLong(localDateOf(Date.parse(booking.startsAt), tz), tz)} />
        <Row label="Hora" value={formatTime(booking.startsAt, tz)} />
        <Row label="Precio" value={formatPEN(booking.priceCents)} />
        {business.address && <Row label="Dirección" value={business.address} />}
      </Card>

      {booking.status === "pending_deposit" && business.yapeNumber && (
        <Card className="space-y-1 border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100">
          {isDemo() && <p className="font-semibold">Esto es una demostración: no hagas ningún pago.</p>}
          <p className="font-semibold">Falta tu adelanto de {formatPEN(booking.depositCents)}</p>
          <p>
            Yapea al <strong>{business.yapeNumber}</strong> y envía la captura por WhatsApp
            {booking.depositDueAt && <> antes de las {formatTime(booking.depositDueAt, tz)}</>}.
          </p>
        </Card>
      )}

      {booking.canChange && mode === "view" && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="outline" size="lg" onClick={() => setMode("reschedule")}>
            <CalendarClock /> Cambiar fecha u hora
          </Button>
          <Button variant="danger-soft" size="lg" onClick={() => setConfirmCancel(true)}>
            <CalendarX /> Cancelar cita
          </Button>
        </div>
      )}

      {booking.canChange && mode === "reschedule" && (
        <section aria-labelledby="reschedule-title" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 id="reschedule-title" className="text-lg font-semibold">
              Elige el nuevo horario
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setMode("view")}>
              Volver
            </Button>
          </div>
          <p className="text-sm text-muted">
            Con {booking.staffName}, el mismo servicio. Tu horario actual también aparece libre.
          </p>
          {picked ? (
            <Card className="space-y-3 p-4">
              <p className="flex items-center gap-2 text-sm">
                <Clock className="size-4 text-muted" aria-hidden /> Mover al {when(picked.startsAt)}
              </p>
              {reschedule.isError && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  {errorOf(reschedule.error)}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={() => reschedule.mutate(picked.startsAt)}
                  disabled={reschedule.isPending}
                >
                  <Check /> {reschedule.isPending ? "Cambiando…" : "Confirmar cambio"}
                </Button>
                <Button variant="outline" onClick={() => setPicked(undefined)}>
                  Elegir otro
                </Button>
              </div>
            </Card>
          ) : (
            <SlotPicker
              timeZone={tz}
              date={date}
              onDate={setDate}
              slots={slots.data}
              loading={slots.isFetching}
              onPick={(s) => {
                reschedule.reset();
                setPicked(s);
              }}
              days={Math.min(business.maxAdvanceDays + 1, 30)}
            />
          )}
        </section>
      )}

      {!booking.canChange && (
        <Link
          to="/$slug"
          params={{ slug: business.slug }}
          className={buttonVariants({ size: "lg", className: "w-full" })}
        >
          Reservar otra cita
        </Link>
      )}

      <ConsentCard code={code} booking={booking} onSaved={onSaved} />

      {business.phone && (
        <a
          href={whatsappLink(
            business.phone,
            `Hola, te escribo por mi cita de ${booking.serviceName} del ${when(booking.startsAt)}.`,
          )}
          target="_blank"
          rel="noreferrer"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] font-medium text-[#06301a]"
        >
          <MessageCircle className="size-5" aria-hidden /> Escribir al negocio por WhatsApp
        </a>
      )}

      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="¿Cancelar tu cita?"
        description={`${booking.serviceName} con ${booking.staffName}, el ${when(booking.startsAt)}.`}
      >
        <div className="space-y-4">
          {booking.depositPaid && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
              Ya pagaste el adelanto: escríbele al negocio para coordinar la devolución o usarlo en otra cita.
            </p>
          )}
          {cancel.isError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {errorOf(cancel.error)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmCancel(false)} data-autofocus>
              No, mantenerla
            </Button>
            <Button variant="danger" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
              {cancel.isPending ? "Cancelando…" : "Sí, cancelar"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

/**
 * The customer decides about reminders and visit invitations (Law 29733): they
 * can opt out here at any time, or back in.
 */
function ConsentCard({
  code,
  booking,
  onSaved,
}: {
  code: string;
  booking: ManagedBooking;
  onSaved: (next: ManagedBooking) => void;
}) {
  const [message, setMessage] = useState<string>();
  const mutation = useMutation({
    mutationFn: (consent: boolean) => api.setManagedConsent(code, consent),
    onSuccess: (next) => {
      onSaved(next);
      setMessage(
        next.marketingConsent
          ? "Listo: te enviaremos recordatorios y avisos."
          : "Listo: ya no recibirás recordatorios ni avisos de este negocio.",
      );
    },
  });

  return (
    <Card className="space-y-2 p-4 text-sm">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-medium">Recordatorios y avisos por WhatsApp</p>
          <p className="text-xs text-muted">Antes de tu cita y cuando te toque volver.</p>
        </div>
        <Switch
          checked={booking.marketingConsent}
          onChange={(v) => mutation.mutate(v)}
          disabled={mutation.isPending}
          label={`Recibir recordatorios y avisos de ${booking.business.name}`}
        />
      </div>
      <p role="status" className={message ? "text-xs text-emerald-700 dark:text-emerald-300" : "sr-only"}>
        {message}
      </p>
      {mutation.isError && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          No se pudo guardar tu preferencia. Inténtalo otra vez.
        </p>
      )}
      <p className="text-xs text-muted">
        Más detalles en la{" "}
        <a href="/privacidad" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-fg">
          política de privacidad
        </a>
        .
      </p>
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
