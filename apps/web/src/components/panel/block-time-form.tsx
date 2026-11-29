import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addDays, localDateOf, parseHHMM, timeOffInputSchema, zonedToUtc, type Booking } from "@inti-reserve/shared";
import { CalendarOff, Check, MessageCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Segmented, Select } from "@/components/ui/field";
import { ApiError, api } from "@/lib/api";
import { apologyMessage } from "@/lib/reminders";
import { useNow } from "@/lib/use-now";
import { formatDateLong, formatTime, whatsappLink } from "@/lib/utils";
import { useLookups, useMembership, usePanelData, useRole } from "./panel-context";

export interface BlockTimeIntent {
  staffId?: string;
  date?: string;
}

type Span = "rest_of_today" | "full_day" | "hours";

/**
 * Quick block for a last-minute emergency: the rest of today, a whole day or a
 * few hours. Those times stop being offered online; if bookings already fall
 * inside, it lists them with a WhatsApp message to each customer that links to
 * their page, where they pick another time themselves.
 */
export function BlockTimeForm({ intent, onClose }: { intent: BlockTimeIntent | null; onClose: () => void }) {
  return (
    <Dialog
      open={intent !== null}
      onClose={onClose}
      title="Bloquear horario"
      description="Para un imprevisto: ese tiempo deja de ofrecerse para reservas."
    >
      {intent && <BlockBody key={JSON.stringify(intent)} intent={intent} onDone={onClose} />}
    </Dialog>
  );
}

function BlockBody({ intent, onDone }: { intent: BlockTimeIntent; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: state } = usePanelData();
  const role = useRole();
  const membership = useMembership();
  const now = useNow();
  const tz = state?.business.timeZone ?? "America/Lima";
  const today = localDateOf(now, tz);

  // A staff member only blocks their own time.
  const team = (state?.staff ?? []).filter(
    (s) => s.active !== false && (role !== "staff" || s.id === membership?.staffId),
  );
  const [pickedStaffId, setStaffId] = useState(intent.staffId ?? "");
  const staffId = team.some((s) => s.id === pickedStaffId) ? pickedStaffId : (team[0]?.id ?? "");
  const [span, setSpan] = useState<Span>(intent.date && intent.date !== today ? "full_day" : "rest_of_today");
  const [date, setDate] = useState(intent.date ?? today);
  const [from, setFrom] = useState("15:00");
  const [to, setTo] = useState("17:00");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();

  const mutation = useMutation({
    mutationFn: api.addTimeOff,
    onSuccess: () => void qc.invalidateQueries(),
  });

  if (mutation.data) {
    return <AffectedBookings bookings={mutation.data.affected} onDone={onDone} />;
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const day = span === "rest_of_today" ? today : date;
    const startsAt =
      span === "rest_of_today"
        ? Math.floor(Date.now() / 60_000) * 60_000
        : zonedToUtc(day, span === "full_day" ? 0 : parseHHMM(from), tz);
    const endsAt = span === "hours" ? zonedToUtc(day, parseHHMM(to), tz) : zonedToUtc(addDays(day, 1), 0, tz);
    const parsed = timeOffInputSchema.safeParse({
      staffId,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      reason: reason.trim() || undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    setError(undefined);
    mutation.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {team.length > 1 ? (
        <Field label="Profesional" required>
          <Select value={staffId} onChange={(e) => setStaffId(e.target.value)} data-autofocus>
            {team.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <p className="text-sm">
          Bloquear el horario de <strong>{team[0]?.name}</strong>
        </p>
      )}

      <div>
        <p id="block-span-label" className="mb-2 text-sm font-medium">
          ¿Qué bloqueas?
        </p>
        <Segmented<Span>
          aria-labelledby="block-span-label"
          className="flex w-full [&>button]:flex-1 [&>button]:justify-center [&>button]:px-2 [&>button]:whitespace-nowrap"
          value={span}
          onChange={setSpan}
          options={[
            { value: "rest_of_today", label: "Resto de hoy" },
            { value: "full_day", label: "Todo el día" },
            { value: "hours", label: "Unas horas" },
          ]}
        />
      </div>

      {span === "rest_of_today" ? (
        <p className="rounded-xl bg-soft p-3 text-sm text-muted">
          Desde ahora ({formatTime(now, tz)}) hasta el final del día.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Fecha" required className={span === "full_day" ? "sm:col-span-3" : undefined}>
            <Input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
          </Field>
          {span === "hours" && (
            <>
              <Field label="Desde" required>
                <Input type="time" step={900} value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field label="Hasta" required>
                <Input type="time" step={900} value={to} onChange={(e) => setTo(e.target.value)} />
              </Field>
            </>
          )}
        </div>
      )}

      <Field label="Motivo" hint="Opcional. Solo lo ve tu equipo.">
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: Imprevisto familiar" />
      </Field>

      {(error || mutation.isError) && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error ?? (mutation.error instanceof ApiError ? mutation.error.message : "No se pudo bloquear.")}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!staffId || mutation.isPending}>
          <CalendarOff /> {mutation.isPending ? "Bloqueando…" : "Bloquear"}
        </Button>
      </div>
    </form>
  );
}

/**
 * After blocking: the bookings that fell inside, each with a ready WhatsApp
 * apology linking to the customer's page to choose another time.
 */
export function AffectedBookings({ bookings, onDone }: { bookings: Booking[]; onDone: () => void }) {
  const { data: state } = usePanelData();
  const lookups = useLookups(state);
  const tz = state?.business.timeZone ?? "America/Lima";

  if (bookings.length === 0) {
    return (
      <div className="space-y-4">
        <p role="status" className="flex items-center gap-2 text-sm">
          <Check className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden /> Listo: nadie tenía cita en ese
          horario.
        </p>
        <div className="flex justify-end">
          <Button onClick={onDone}>Entendido</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p
        role="status"
        className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200"
      >
        Bloqueado. {bookings.length === 1 ? "Esta cita quedó" : `Estas ${bookings.length} citas quedaron`} dentro del
        horario: avísales para que elijan otro.
      </p>
      <ul className="divide-y divide-line">
        {bookings.map((b) => {
          const customer = lookups.customers.get(b.customerId);
          const name = customer?.name ?? "Cliente";
          const date = localDateOf(Date.parse(b.startsAt), tz);
          return (
            <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <Avatar name={name} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{name}</p>
                <p className="truncate text-xs text-muted">
                  {formatDateLong(date, tz)} · {formatTime(b.startsAt, tz)} · {lookups.services.get(b.serviceId)?.name}
                </p>
              </div>
              {customer?.phone ? (
                <a
                  href={whatsappLink(
                    customer.phone,
                    apologyMessage({
                      customerName: name,
                      businessName: state?.business.name ?? "",
                      date,
                      startsAt: b.startsAt,
                      timeZone: tz,
                      manageUrl: b.manageCode && `${window.location.origin}/cita/${b.manageCode}`,
                    }),
                  )}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Avisar a ${name} por WhatsApp`}
                  className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#25D366] px-3 text-sm font-medium text-[#06301a] hover:brightness-95"
                >
                  <MessageCircle className="size-4" aria-hidden /> Avisar
                </a>
              ) : (
                <span className="text-xs text-muted">Sin celular</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted">
        Las citas siguen en la agenda hasta que el cliente elija otro horario o las canceles tú.
      </p>
      <div className="flex justify-end">
        <Button onClick={onDone}>Listo</Button>
      </div>
    </div>
  );
}
