import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BLOCKING_STATUSES, localDateOf, peruMobileSchema, type Booking } from "@inti-reserve/shared";
import { UserCheck, Zap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { announce } from "@/lib/announce";
import { ApiError, api, type PanelStaff } from "@/lib/api";
import { useNow } from "@/lib/use-now";
import { cn, formatTime } from "@/lib/utils";
import { useLookups, useMembership, usePanelData, useRole } from "./panel-context";

/**
 * "Atender ahora": a customer who walks in without a booking. It starts now,
 * is recorded as attended and blocks that time in the agenda, so nobody books
 * it online. Name and phone are optional; with a phone (and consent) the
 * customer can be invited back later.
 */
export function WalkInForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Atender ahora"
      description="Para quien llega sin cita: empieza ahora y ese tiempo se bloquea en la agenda."
    >
      {open && <WalkInBody onDone={onClose} />}
    </Dialog>
  );
}

/** Why a staff member cannot take a walk-in right now, if they cannot. */
function busyReason(member: PanelStaff, bookings: Booking[], from: number, to: number, tz: string) {
  const clash = bookings
    .filter(
      (b) =>
        b.staffId === member.id &&
        BLOCKING_STATUSES.includes(b.status) &&
        Date.parse(b.startsAt) < to &&
        Date.parse(b.endsAt) > from,
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  if (!clash) return undefined;
  return Date.parse(clash.startsAt) <= from
    ? `Ocupado hasta las ${formatTime(clash.endsAt, tz)}`
    : `Tiene cita a las ${formatTime(clash.startsAt, tz)}`;
}

function WalkInBody({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const { data: state } = usePanelData();
  const lookups = useLookups(state);
  const role = useRole();
  const membership = useMembership();
  const now = useNow(30_000);
  const tz = state?.business.timeZone ?? "America/Lima";
  const today = localDateOf(now, tz);

  const services = state?.services.filter((s) => s.active) ?? [];
  // The data may arrive after the dialog opens: fall back to the first service (derived, not stored).
  const [pickedServiceId, setServiceId] = useState("");
  const serviceId = services.some((s) => s.id === pickedServiceId) ? pickedServiceId : (services[0]?.id ?? "");
  const [pickedStaffId, setStaffId] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);

  const { data: bookings = [], isPending: loadingAgenda } = useQuery({
    queryKey: ["bookings", today, today],
    queryFn: () => api.listBookings(today, today),
  });

  const service = lookups.services.get(serviceId);
  const until = now + (service?.durationMin ?? 0) * 60_000;
  const team = (state?.staff ?? []).filter(
    (s) =>
      s.active !== false &&
      s.serviceIds.includes(serviceId) &&
      // A staff member only records walk-ins in their own chair.
      (role !== "staff" || s.id === membership?.staffId),
  );
  const options = team.map((member) => ({ member, busy: busyReason(member, bookings, now, until, tz) }));
  // The chosen staff member if still free, otherwise the first free one (derived, not stored).
  const staffId =
    options.find((o) => o.member.id === pickedStaffId && !o.busy)?.member.id ??
    options.find((o) => !o.busy)?.member.id ??
    "";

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

  const mutation = useMutation({
    mutationFn: () =>
      api.createWalkIn({
        serviceId,
        staffId,
        name: name.trim() || undefined,
        phone: phone.trim() || undefined,
        marketingConsent: consent,
      }),
    onSuccess: () => {
      void qc.invalidateQueries();
      const who = lookups.staff.get(staffId)?.name;
      announce(`Atención registrada${who ? `: ${who} atiende ahora` : ""}.`);
      onDone();
    },
  });

  const phoneError = phone.trim() && !parsedPhone.success ? "Celular inválido (9 dígitos, empieza con 9)" : undefined;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (loadingAgenda || !staffId || phoneError) return;
    mutation.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field label="Servicio" required>
        <Select value={serviceId} onChange={(e) => setServiceId(e.target.value)} data-autofocus>
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.durationMin} min
            </option>
          ))}
        </Select>
      </Field>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">¿Quién atiende?</legend>
        {loadingAgenda ? (
          <p role="status" className="rounded-xl bg-soft p-3 text-sm text-muted">
            Revisando quién está libre…
          </p>
        ) : options.length === 0 ? (
          <p className="rounded-xl bg-soft p-3 text-sm text-muted">Nadie del equipo realiza este servicio.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {options.map(({ member, busy }) => (
              <label
                key={member.id}
                className={cn(
                  "flex items-center gap-3 rounded-xl border border-line p-3 has-[:checked]:border-primary has-[:checked]:bg-soft",
                  busy ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                )}
              >
                <input
                  type="radio"
                  name="walk-in-staff"
                  value={member.id}
                  checked={staffId === member.id}
                  disabled={!!busy}
                  onChange={() => setStaffId(member.id)}
                  className="size-4 accent-[var(--primary)]"
                />
                <Avatar name={member.name} color={member.color} />
                <span className="min-w-0 text-sm">
                  <span className="block truncate font-medium">{member.name}</span>
                  <span className={cn("block text-xs", busy ? "text-muted" : "text-emerald-700 dark:text-emerald-300")}>
                    {busy ?? "Libre ahora"}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Celular" hint="Opcional. Para invitarlo a volver." error={phoneError}>
          <Input
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => onPhoneChange(e.target.value)}
            placeholder="987 654 321"
            aria-invalid={!!phoneError}
          />
        </Field>
        <Field label="Nombre" hint="Opcional.">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </Field>
      </div>

      {existing && (
        <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300">
          <UserCheck className="size-4" aria-hidden /> Cliente registrado: {existing.name}
        </p>
      )}

      {parsedPhone.success && (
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

      {mutation.isError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {mutation.error instanceof ApiError ? mutation.error.message : "No se pudo registrar la atención."}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={loadingAgenda || !staffId || mutation.isPending}>
          <Zap /> {mutation.isPending ? "Registrando…" : "Registrar y atender"}
        </Button>
      </div>
    </form>
  );
}
