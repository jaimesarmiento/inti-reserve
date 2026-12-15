import { useNow } from "@/lib/use-now";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatPEN, localDateOf, peruMobileSchema, type Booking } from "@inti-reserve/shared";
import { CalendarClock, UserCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { announce } from "@/lib/announce";
import { ConflictError, api } from "@/lib/api";
import { formatDateLong, formatTime } from "@/lib/utils";
import { useLookups, usePanelData } from "./panel-context";

export type BookingFormIntent =
  { kind: "new"; date?: string; staffId?: string; startsAt?: string } | { kind: "reschedule"; booking: Booking };

/** Dialog to record a booking from the panel or reschedule an existing one. */
export function BookingForm({ intent, onClose }: { intent: BookingFormIntent | null; onClose: () => void }) {
  const open = intent !== null;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={intent?.kind === "reschedule" ? "Reprogramar cita" : "Nueva cita"}
      description={
        intent?.kind === "reschedule"
          ? "Elige el nuevo horario. Solo se muestran horarios libres."
          : "Para reservas por teléfono o clientes que llegan sin cita."
      }
    >
      {intent && <FormBody key={JSON.stringify(intent)} intent={intent} onDone={onClose} />}
    </Dialog>
  );
}

function FormBody({ intent, onDone }: { intent: BookingFormIntent; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: state } = usePanelData();
  const lookups = useLookups(state);
  const tz = state?.business.timeZone ?? "America/Lima";
  const now = useNow();
  const today = localDateOf(now, tz);
  const editing = intent.kind === "reschedule" ? intent.booking : undefined;

  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [waiveDeposit, setWaiveDeposit] = useState(false);
  const [serviceId, setServiceId] = useState(editing?.serviceId ?? state?.services[0]?.id ?? "");
  const [pickedStaffId, setStaffId] = useState(
    editing?.staffId ?? (intent.kind === "new" ? intent.staffId : undefined) ?? "",
  );
  const [date, setDate] = useState(
    editing
      ? localDateOf(Date.parse(editing.startsAt), tz)
      : intent.kind === "new" && (intent.date ?? (intent.startsAt && localDateOf(Date.parse(intent.startsAt), tz)))
        ? (intent.date ?? localDateOf(Date.parse(intent.startsAt!), tz))
        : today,
  );
  const [startsAt, setStartsAt] = useState(intent.kind === "new" ? (intent.startsAt ?? "") : "");
  const [error, setError] = useState<string>();

  const service = lookups.services.get(serviceId);
  const staffOptions = state?.staff.filter((s) => s.serviceIds.includes(serviceId)) ?? [];

  // If the chosen staff member does not perform this service, use the first one who does.
  // Derived during render (not in an effect) to avoid an invalid intermediate render.
  const staffId = staffOptions.some((s) => s.id === pickedStaffId) ? pickedStaffId : (staffOptions[0]?.id ?? "");

  // Existing customer by phone: recognized while typing, in the event handler itself.
  const parsedPhone = peruMobileSchema.safeParse(phone);
  const findCustomer = (value: string) => {
    const p = peruMobileSchema.safeParse(value);
    return p.success ? state?.customers.find((c) => c.phone === p.data) : undefined;
  };
  const existing = findCustomer(phone);
  const onPhoneChange = (value: string) => {
    setPhone(value);
    const match = findCustomer(value);
    if (match) {
      setName(match.name);
      setConsent(match.marketingConsent);
    }
  };

  const { data: slotData, isFetching } = useQuery({
    queryKey: ["panel-availability", serviceId, staffId, date, editing?.id],
    queryFn: () => api.getPanelAvailability({ serviceId, staffId, date, excludeBookingId: editing?.id }),
    enabled: !!serviceId && !!staffId && !!date,
  });
  const slots = slotData?.[0]?.slots ?? [];
  const slotOk = slots.includes(startsAt);

  const mutation = useMutation({
    mutationFn: () =>
      editing
        ? api.rescheduleBooking(editing.id, { staffId, startsAt })
        : api.createPanelBooking({
            serviceId,
            staffId,
            startsAt,
            customer: { name, phone, marketingConsent: consent },
            waiveDeposit,
          }),
    onSuccess: (booking) => {
      void qc.invalidateQueries();
      const when = `${formatDateLong(localDateOf(Date.parse(booking.startsAt), tz), tz).toLowerCase()} a las ${formatTime(booking.startsAt, tz)}`;
      // No final period: the time already ends in one ("3:00 p. m.").
      announce(editing ? `Cita reprogramada para el ${when}` : `Cita creada para ${name.trim()}, el ${when}`);
      onDone();
    },
    onError: (err) => {
      setError(err instanceof ConflictError ? err.message : "No se pudo guardar. Revisa los datos.");
      void qc.invalidateQueries({ queryKey: ["panel-availability"] });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    if (!editing && !parsedPhone.success) return setError(parsedPhone.error.issues[0]?.message);
    if (!slotOk) return setError("Elige un horario disponible.");
    mutation.mutate();
  };

  if (!state) return null;
  const customer = editing ? lookups.customers.get(editing.customerId) : undefined;

  return (
    <form onSubmit={submit} className="space-y-5">
      {editing ? (
        <div className="rounded-2xl bg-soft p-4 text-sm">
          <p className="font-semibold">{customer?.name}</p>
          <p className="text-muted">
            {service?.name} · ahora: {formatDateLong(localDateOf(Date.parse(editing.startsAt), tz), tz)},{" "}
            {formatTime(editing.startsAt, tz)}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Celular"
            required
            hint={existing ? undefined : "Si ya es cliente, lo reconocemos."}
            error={phone.length >= 9 && !parsedPhone.success ? "Celular inválido" : undefined}
          >
            <Input
              inputMode="tel"
              value={phone}
              onChange={(e) => onPhoneChange(e.target.value)}
              placeholder="987 654 321"
              data-autofocus
            />
          </Field>
          <Field label="Nombre" required>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              placeholder="Nombre del cliente"
            />
          </Field>
          {existing && (
            <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-800 sm:col-span-2 dark:bg-emerald-400/10 dark:text-emerald-300">
              <UserCheck className="size-4" /> Cliente registrado: {existing.name}
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {!editing && (
          <Field label="Servicio" required className="sm:col-span-2">
            <Select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
              {state.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.durationMin} min · {formatPEN(s.priceCents)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Profesional" required>
          <Select value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            {staffOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Fecha" required>
          <Input type="date" value={date} min={editing ? undefined : today} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>

      <div>
        <p className="mb-2 flex items-center gap-2 text-sm font-medium">
          <CalendarClock className="size-4 text-muted" /> Horario
          {isFetching && <span className="text-xs font-normal text-muted">buscando…</span>}
        </p>
        {slots.length === 0 && !isFetching ? (
          <p className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted">
            Sin horarios libres para este día.
          </p>
        ) : (
          <div className="grid max-h-44 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
            {slots.map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setStartsAt(s)}
                className={
                  s === startsAt
                    ? "h-10 rounded-xl bg-primary text-sm font-medium text-primary-fg"
                    : "h-10 rounded-xl border border-line text-sm font-medium hover:border-primary"
                }
              >
                {formatTime(s, tz)}
              </button>
            ))}
          </div>
        )}
        {startsAt && !slotOk && !isFetching && slots.length > 0 && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
            El horario que tocaste ({formatTime(startsAt, tz)}) no está libre para este servicio. Elige otro.
          </p>
        )}
      </div>

      {!editing && (
        <label className="flex items-start gap-3 text-sm text-muted">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--primary)]"
          />
          El cliente aceptó recibir recordatorios y avisos de nueva visita por WhatsApp.
        </label>
      )}

      {service &&
        service.depositCents > 0 &&
        !editing &&
        state?.business.yapeNumber &&
        state.business.depositPolicy !== "never" && (
          <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
            <p>
              {state.business.depositPolicy === "always"
                ? `Requiere adelanto de ${formatPEN(service.depositCents)}.`
                : `Pide adelanto de ${formatPEN(service.depositCents)} si el cliente es nuevo o faltó antes.`}{" "}
              La cita quedará en «Espera adelanto» hasta que lo marques como recibido.
            </p>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={waiveDeposit}
                onChange={(e) => setWaiveDeposit(e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              Sin adelanto: es un cliente de confianza
            </label>
          </div>
        )}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : editing ? "Guardar nuevo horario" : "Crear cita"}
        </Button>
      </div>
    </form>
  );
}
