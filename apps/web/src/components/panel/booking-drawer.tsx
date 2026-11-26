import { useNow } from "@/lib/use-now";
import { formatPEN, localDateOf, type Booking } from "@inti-reserve/shared";
import { CalendarClock, Check, MessageCircle, UserX, Wallet, X } from "lucide-react";
import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatDateLong, formatTime, whatsappLink } from "@/lib/utils";
import { useLookups, usePanelActions, usePanelData, useUpdateBooking } from "./panel-context";

/** Side panel with a booking's details and actions. */
export function BookingDrawer({
  booking,
  onChange,
  onClose,
}: {
  booking: Booking | null;
  /** Receives the updated booking after each action, so it never shows stale state. */
  onChange: (b: Booking) => void;
  onClose: () => void;
}) {
  const { data: state } = usePanelData();
  const lookups = useLookups(state);
  return (
    <Dialog open={!!booking} onClose={onClose} side="right" title="Detalle de la cita">
      {booking && state && (
        <DrawerBody
          booking={booking}
          tz={state.business.timeZone}
          businessName={state.business.name}
          onChange={onChange}
          onClose={onClose}
          lookups={lookups}
        />
      )}
    </Dialog>
  );
}

function DrawerBody({
  booking,
  tz,
  businessName,
  onChange,
  onClose,
  lookups,
}: {
  booking: Booking;
  tz: string;
  businessName: string;
  onChange: (b: Booking) => void;
  onClose: () => void;
  lookups: ReturnType<typeof useLookups>;
}) {
  const update = useUpdateBooking();
  const now = useNow();
  const { openReschedule } = usePanelActions();
  const customer = lookups.customers.get(booking.customerId);
  const service = lookups.services.get(booking.serviceId);
  const staff = lookups.staff.get(booking.staffId);

  // History from the customer summary (computed by the API over all their bookings).
  const visits = customer?.visits ?? 0;
  const noShows = customer?.noShows ?? 0;
  const open = booking.status === "confirmed" || booking.status === "pending_deposit";
  const started = Date.parse(booking.startsAt) <= now;
  const busy = update.isPending;
  const act = (patch: Parameters<typeof update.mutate>[0]) => update.mutate(patch, { onSuccess: onChange });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Avatar name={customer?.name ?? "?"} size="lg" />
        <div className="min-w-0">
          <p className="truncate text-lg font-semibold">{customer?.name}</p>
          <p className="text-sm text-muted">
            {customer?.phone?.replace(/^\+51(\d{3})(\d{3})(\d{3})$/, "+51 $1 $2 $3") ?? "Sin celular"}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <StatusBadge status={booking.status} />
            {booking.walkIn && <Badge className="border border-line text-muted">Llegó sin cita</Badge>}
          </div>
        </div>
      </div>

      <dl className="divide-y divide-line rounded-2xl border border-line text-sm">
        <Row label="Servicio" value={service?.name} />
        <Row
          label="Profesional"
          value={
            <span className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ backgroundColor: staff?.color }} /> {staff?.name}
            </span>
          }
        />
        <Row label="Fecha" value={formatDateLong(localDateOf(Date.parse(booking.startsAt), tz), tz)} />
        <Row label="Hora" value={`${formatTime(booking.startsAt, tz)} – ${formatTime(booking.endsAt, tz)}`} />
        <Row label="Precio" value={formatPEN(booking.priceCents)} />
        {booking.depositCents > 0 && (
          <Row
            label="Adelanto"
            value={
              <span
                className={
                  booking.depositPaid ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"
                }
              >
                {formatPEN(booking.depositCents)} · {booking.depositPaid ? "recibido" : "pendiente"}
                {booking.status === "pending_deposit" && booking.depositDueAt && (
                  <> · se libera a las {formatTime(booking.depositDueAt, tz)}</>
                )}
              </span>
            }
          />
        )}
      </dl>

      <div className="grid grid-cols-3 gap-2 text-center">
        <Mini label="Visitas" value={visits} />
        <Mini label="Ausencias" value={noShows} warn={noShows > 0} />
        <Mini label="Avisos" value={customer?.marketingConsent ? "Sí" : "No"} />
      </div>

      {open && (
        <div className="space-y-2">
          {booking.status === "pending_deposit" && (
            <Button
              variant="brand"
              className="w-full"
              disabled={busy}
              onClick={() => act({ id: booking.id, depositPaid: true })}
            >
              <Wallet /> Marcar adelanto recibido
            </Button>
          )}
          {started && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" disabled={busy} onClick={() => act({ id: booking.id, status: "completed" })}>
                <Check /> Atendida
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => act({ id: booking.id, status: "no_show" })}>
                <UserX /> No asistió
              </Button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={busy} onClick={() => openReschedule(booking)}>
              <CalendarClock /> Reprogramar
            </Button>
            <Button
              variant="danger-soft"
              disabled={busy}
              onClick={() => {
                act({ id: booking.id, status: "cancelled" });
                onClose();
              }}
            >
              <X /> Cancelar cita
            </Button>
          </div>
        </div>
      )}

      {customer?.phone && (
        <a
          href={whatsappLink(
            customer.phone,
            `Hola ${customer.name.split(" ")[0]}, te escribimos de ${businessName} por tu cita del ${formatDateLong(localDateOf(Date.parse(booking.startsAt), tz), tz).toLowerCase()} a las ${formatTime(booking.startsAt, tz)}.`,
          )}
          target="_blank"
          rel="noreferrer"
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] text-sm font-medium text-[#06301a] hover:brightness-95"
        >
          <MessageCircle className="size-4" /> Escribir por WhatsApp
        </a>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-3">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function Mini({ label, value, warn }: { label: string; value: ReactNode; warn?: boolean }) {
  return (
    <div className={warn ? "rounded-2xl bg-red-50 p-3 dark:bg-red-400/10" : "rounded-2xl bg-soft p-3"}>
      <p className={warn ? "text-lg font-semibold text-red-700 dark:text-red-300" : "text-lg font-semibold"}>{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}
