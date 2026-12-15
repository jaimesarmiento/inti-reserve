import { useNow } from "@/lib/use-now";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  INVITATION_TTL_DAYS,
  STAFF_ROLES,
  addDays,
  localDateOf,
  localMinutesOf,
  parseHHMM,
  staffInputSchema,
  timeOffInputSchema,
  weeklyHoursSchema,
  zonedToUtc,
  type PendingInvitation,
  type Booking,
  type StaffMember,
  type StaffRole,
  type TimeOff,
  type WeeklyHours,
} from "@inti-reserve/shared";
import {
  CalendarOff,
  Check,
  Copy,
  Link2,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { AffectedBookings } from "@/components/panel/block-time-form";
import { useCanManage, useMembership, usePanelData } from "@/components/panel/panel-context";
import { PageHeader, ROLE_LABEL, ReadOnlyNote } from "@/components/panel/shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { ApiError, api, type PanelStaff } from "@/lib/api";
import { announce } from "@/lib/announce";
import { isDemo } from "@/lib/mode";
import { cn, formatDateLong, formatTime } from "@/lib/utils";

const DAYS: { idx: keyof WeeklyHours; label: string }[] = [
  { idx: 1, label: "Lunes" },
  { idx: 2, label: "Martes" },
  { idx: 3, label: "Miércoles" },
  { idx: 4, label: "Jueves" },
  { idx: 5, label: "Viernes" },
  { idx: 6, label: "Sábado" },
  { idx: 0, label: "Domingo" },
];

const COLORS = ["#f59e0b", "#0ea5e9", "#10b981", "#8b5cf6", "#ef4444", "#ec4899", "#14b8a6", "#64748b"];

const DEFAULT_HOURS: WeeklyHours = {
  0: [],
  1: [{ start: "10:00", end: "19:00" }],
  2: [{ start: "10:00", end: "19:00" }],
  3: [{ start: "10:00", end: "19:00" }],
  4: [{ start: "10:00", end: "19:00" }],
  5: [{ start: "10:00", end: "19:00" }],
  6: [{ start: "10:00", end: "16:00" }],
};

export function TeamPage() {
  const { data: state } = usePanelData();
  const [editing, setEditing] = useState<{ member?: StaffMember } | null>(null);
  const [offFor, setOffFor] = useState<StaffMember | null>(null);
  const [inviteFor, setInviteFor] = useState<PanelStaff | null>(null);
  const [statusFor, setStatusFor] = useState<PanelStaff | null>(null);
  const canManage = useCanManage();
  const membership = useMembership();
  const qc = useQueryClient();
  const { data: invitations = [] } = useQuery({
    queryKey: ["invitations"],
    queryFn: api.listInvitations,
    enabled: canManage,
  });
  const revoke = useMutation({
    mutationFn: api.revokeInvitation,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["invitations"] });
      announce("Invitación cancelada: el enlace ya no funciona.");
    },
  });
  const reactivate = useMutation({
    mutationFn: (staffId: string) => api.setStaffActive(staffId, true),
    onSuccess: (_, staffId) => {
      void qc.invalidateQueries();
      const name = state?.staff.find((s) => s.id === staffId)?.name;
      announce(`${name ?? "Profesional"} reactivado: vuelve a recibir reservas.`);
    },
  });

  if (!state) return null;
  // Active members first; deactivated ones stay listed (their history is kept) but collapsed.
  const team = [...state.staff].sort((a, b) => Number(b.active !== false) - Number(a.active !== false));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Equipo y horarios"
        subtitle="Quién atiende, qué servicios hace, en qué horario y cuándo descansa."
        actions={
          canManage && (
            <Button onClick={() => setEditing({})}>
              <UserPlus /> Agregar profesional
            </Button>
          )
        }
      />

      {!canManage && <ReadOnlyNote />}

      {team.map((member) => {
        const active = member.active !== false;
        const invitation = invitations.find((i) => i.staffId === member.id);
        const isMe = !isDemo() && member.id === membership?.staffId;
        return (
          <Card
            key={member.id}
            role="region"
            aria-labelledby={`staff-${member.id}-name`}
            className={cn("overflow-hidden", !active && "opacity-80")}
          >
            <div className="flex flex-col gap-4 border-b border-line p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <Avatar name={member.name} color={member.color} size="lg" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id={`staff-${member.id}-name`} className="truncate text-xl font-semibold tracking-tight">
                      {member.name}
                      {isMe && <span className="font-normal text-muted"> (tú)</span>}
                    </h2>
                    <Badge className="bg-soft text-muted">{ROLE_LABEL[member.role]}</Badge>
                    <AccessBadge member={member} invitation={invitation} tz={state.business.timeZone} />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {member.serviceIds.length === 0
                      ? "Sin servicios asignados"
                      : state.services
                          .filter((s) => member.serviceIds.includes(s.id))
                          .map((s) => s.name)
                          .join(" · ")}
                  </p>
                </div>
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  {active && (
                    <Button variant="outline" onClick={() => setEditing({ member })}>
                      <Pencil /> Editar datos
                    </Button>
                  )}
                  {active && !member.hasAccount && (
                    <Button variant={invitation ? "outline" : "primary"} onClick={() => setInviteFor(member)}>
                      <Send /> {invitation ? "Nuevo enlace" : "Invitar al panel"}
                    </Button>
                  )}
                  {invitation && (
                    <Button variant="ghost" disabled={revoke.isPending} onClick={() => revoke.mutate(invitation.id)}>
                      <X /> Cancelar invitación
                    </Button>
                  )}
                  {active && !isMe && member.role !== "owner" && (
                    <Button variant="danger-soft" onClick={() => setStatusFor(member)}>
                      <UserX /> Desactivar
                    </Button>
                  )}
                  {!active && (
                    <Button
                      variant="outline"
                      disabled={reactivate.isPending}
                      onClick={() => reactivate.mutate(member.id)}
                    >
                      <UserCheck /> Reactivar
                    </Button>
                  )}
                </div>
              )}
            </div>

            {active ? (
              <div className="grid xl:grid-cols-[1.5fr_1fr] xl:divide-x xl:divide-line [&>*]:min-w-0">
                <HoursEditor key={member.id} member={member} readOnly={!canManage} />
                <TimeOffList
                  member={member}
                  timeOff={state.timeOff.filter((t) => t.staffId === member.id)}
                  tz={state.business.timeZone}
                  onAdd={() => setOffFor(member)}
                  readOnly={!canManage}
                />
              </div>
            ) : (
              <p className="px-5 py-4 text-sm text-muted sm:px-6">
                Desactivado: no recibe reservas ni tiene acceso al panel. Su historial de citas se conserva.
              </p>
            )}
          </Card>
        );
      })}

      <Dialog
        open={inviteFor !== null}
        onClose={() => setInviteFor(null)}
        title={`Invitar a ${inviteFor?.name ?? ""}`}
        description="Creará su propia cuenta y entrará al panel con su rol, sus servicios y su horario."
      >
        {inviteFor && (
          <InviteForm
            key={inviteFor.id}
            member={inviteFor}
            businessName={state.business.name}
            tz={state.business.timeZone}
            onDone={() => setInviteFor(null)}
          />
        )}
      </Dialog>

      <Dialog
        open={statusFor !== null}
        onClose={() => setStatusFor(null)}
        title={`¿Desactivar a ${statusFor?.name ?? ""}?`}
      >
        {statusFor && <DeactivateForm key={statusFor.id} member={statusFor} onDone={() => setStatusFor(null)} />}
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.member ? `Editar a ${editing.member.name}` : "Agregar profesional"}
        description={
          editing?.member ? undefined : "Empieza con un horario de lunes a sábado; puedes ajustarlo después."
        }
      >
        {editing && (
          <StaffForm key={editing.member?.id ?? "new"} member={editing.member} onDone={() => setEditing(null)} />
        )}
      </Dialog>

      <Dialog
        open={offFor !== null}
        onClose={() => setOffFor(null)}
        title={`Descanso de ${offFor?.name ?? ""}`}
        description="Vacaciones, trámites o cualquier bloqueo puntual. Ese tiempo deja de ofrecerse para reservas."
      >
        {offFor && (
          <TimeOffForm key={offFor.id} member={offFor} tz={state.business.timeZone} onDone={() => setOffFor(null)} />
        )}
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------

function HoursEditor({ member, readOnly }: { member: StaffMember; readOnly: boolean }) {
  const qc = useQueryClient();
  const [hours, setHours] = useState<WeeklyHours>(member.weeklyHours);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(hours) !== JSON.stringify(member.weeklyHours);
  const validation = weeklyHoursSchema.safeParse(hours);
  const dayError = (idx: keyof WeeklyHours) =>
    validation.success ? undefined : validation.error.issues.find((i) => String(i.path[0]) === String(idx))?.message;

  const mutation = useMutation({
    mutationFn: () => api.saveStaff(member.id, { ...member, weeklyHours: hours }),
    onSuccess: () => {
      setSaved(true);
      announce(`Horario de ${member.name} guardado.`);
      void qc.invalidateQueries();
    },
  });

  const update = (idx: keyof WeeklyHours, fn: (r: WeeklyHours[0]) => WeeklyHours[0]) => {
    setSaved(false);
    setHours((h) => ({ ...h, [idx]: fn(h[idx]) }));
  };

  return (
    <div className="p-5 sm:p-6">
      <CardHeader title="Horario semanal" subtitle="Las citas ya reservadas no se mueven si cambias el horario." />
      {/* fieldset disabled disables (and announces) every control when the role cannot edit. */}
      <fieldset disabled={readOnly} className="min-w-0">
        <legend className="sr-only">Horario semanal de {member.name}</legend>
        <ul className="mt-4 divide-y divide-line">
          {DAYS.map(({ idx, label }) => {
            const ranges = hours[idx];
            const open = ranges.length > 0;
            const err = dayError(idx);
            return (
              <li key={idx} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
                <div className="flex w-36 shrink-0 items-center gap-3 sm:pt-2">
                  <Switch
                    checked={open}
                    label={`${label}: ${open ? "cerrar" : "abrir"}`}
                    onChange={(v) => update(idx, () => (v ? [{ start: "10:00", end: "19:00" }] : []))}
                  />
                  <span className={cn("text-sm font-medium", !open && "text-subtle")}>{label}</span>
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  {!open && <p className="text-sm text-subtle sm:pt-2">No atiende</p>}
                  {ranges.map((r, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        type="time"
                        step={900}
                        value={r.start}
                        aria-label={`${label}, tramo ${i + 1}, desde`}
                        onChange={(e) =>
                          update(idx, (rs) => rs.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))
                        }
                        className="h-10 w-32"
                      />
                      <span className="text-muted">–</span>
                      <Input
                        type="time"
                        step={900}
                        value={r.end}
                        aria-label={`${label}, tramo ${i + 1}, hasta`}
                        onChange={(e) =>
                          update(idx, (rs) => rs.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))
                        }
                        className="h-10 w-32"
                      />
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Quitar tramo ${i + 1} del ${label.toLowerCase()}`}
                        onClick={() => update(idx, (rs) => rs.filter((_, j) => j !== i))}
                      >
                        <X />
                      </Button>
                    </div>
                  ))}
                  {open && !readOnly && (
                    <button
                      type="button"
                      className="text-sm font-medium text-muted underline-offset-2 hover:text-fg hover:underline"
                      onClick={() =>
                        update(idx, (rs) => {
                          const last = rs[rs.length - 1];
                          const start = last ? Math.min(parseHHMM(last.end) + 60, 22 * 60) : 15 * 60;
                          const fmt = (m: number) =>
                            `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
                          return [...rs, { start: fmt(start), end: fmt(Math.min(start + 120, 23 * 60 + 45)) }];
                        })
                      }
                    >
                      + Agregar tramo (p. ej. después del almuerzo)
                    </button>
                  )}
                  {err && <p className="text-xs text-red-600 dark:text-red-400">{err}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </fieldset>
      {!readOnly && (
        <div className="mt-4 flex items-center justify-end gap-3">
          {saved && !dirty && (
            <span className="flex items-center gap-1 text-sm text-emerald-700 dark:text-emerald-300">
              <Check className="size-4" /> Horario guardado
            </span>
          )}
          {dirty && (
            <Button variant="ghost" onClick={() => setHours(member.weeklyHours)}>
              Descartar
            </Button>
          )}
          <Button disabled={!dirty || !validation.success || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? "Guardando…" : "Guardar horario"}
          </Button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function TimeOffList({
  member,
  timeOff,
  tz,
  onAdd,
  readOnly,
}: {
  member: StaffMember;
  timeOff: TimeOff[];
  tz: string;
  onAdd: () => void;
  readOnly: boolean;
}) {
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteTimeOff(id),
    onSuccess: () => {
      void qc.invalidateQueries();
      announce("Descanso eliminado: ese tiempo vuelve a ofrecerse para reservas.");
    },
  });
  const now = useNow();
  const upcoming = timeOff
    .filter((t) => Date.parse(t.endsAt) > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  return (
    <div className="border-t border-line p-5 sm:p-6 xl:border-t-0">
      <CardHeader
        title="Descansos"
        subtitle="Próximos bloqueos de agenda"
        action={
          !readOnly && (
            <Button variant="outline" size="sm" onClick={onAdd}>
              <Plus /> Agregar
            </Button>
          )
        }
      />
      {upcoming.length === 0 ? (
        <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line p-6 text-center text-sm text-muted">
          <CalendarOff className="size-5" />
          {member.name} no tiene descansos programados.
        </div>
      ) : (
        <ul className="mt-4 space-y-2">
          {upcoming.map((t) => {
            const s = Date.parse(t.startsAt);
            const e = Date.parse(t.endsAt);
            const startDate = localDateOf(s, tz);
            const fullDay = localMinutesOf(s, tz) === 0 && e - s >= 86_400_000 - 60_000;
            return (
              <li
                key={t.id}
                className="bg-stripes flex items-center gap-3 rounded-2xl border border-line bg-soft/60 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{t.reason || "Bloqueado"}</p>
                  <p className="truncate text-xs text-muted">
                    {formatDateLong(startDate, tz)} ·{" "}
                    {fullDay ? "Todo el día" : `${formatTime(s, tz)} – ${formatTime(e, tz)}`}
                  </p>
                </div>
                {!readOnly && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Quitar descanso «${t.reason ?? "Bloqueado"}»`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(t.id)}
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function TimeOffForm({ member, tz, onDone }: { member: StaffMember; tz: string; onDone: () => void }) {
  const qc = useQueryClient();
  const now = useNow();
  const today = localDateOf(now, tz);
  const [date, setDate] = useState(addDays(today, 1));
  const [fullDay, setFullDay] = useState(true);
  const [from, setFrom] = useState("13:00");
  const [to, setTo] = useState("15:00");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [affected, setAffected] = useState<Booking[] | null>(null);

  const mutation = useMutation({
    mutationFn: api.addTimeOff,
    onSuccess: (r) => {
      void qc.invalidateQueries();
      if (r.affected.length > 0) setAffected(r.affected);
      else {
        announce(`Descanso de ${member.name} guardado.`);
        onDone();
      }
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const startMin = fullDay ? 0 : parseHHMM(from);
    const startsAt = new Date(zonedToUtc(date, startMin, tz)).toISOString();
    const endsAt = new Date(
      fullDay ? zonedToUtc(addDays(date, 1), 0, tz) : zonedToUtc(date, parseHHMM(to), tz),
    ).toISOString();
    const parsed = timeOffInputSchema.safeParse({
      staffId: member.id,
      startsAt,
      endsAt,
      reason: reason.trim() || undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    setError(undefined);
    mutation.mutate(parsed.data);
  };

  // Bookings that fell inside: notify each customer so they pick another time.
  if (affected !== null) return <AffectedBookings bookings={affected} onDone={onDone} />;

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fecha" required>
          <Input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} data-autofocus />
        </Field>
        <Field label="Motivo" hint="Solo lo ve tu equipo.">
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej.: Vacaciones, trámite"
            maxLength={80}
          />
        </Field>
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-soft px-4 py-3">
        <span className="text-sm font-medium">Todo el día</span>
        <Switch checked={fullDay} onChange={setFullDay} label="Todo el día" />
      </div>
      {!fullDay && (
        <div className="grid grid-cols-2 gap-4">
          <Field label="Desde" required>
            <Input type="time" step={900} value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Hasta" required>
            <Input type="time" step={900} value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : "Guardar descanso"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

function StaffForm({ member, onDone }: { member?: StaffMember; onDone: () => void }) {
  const qc = useQueryClient();
  const { data: state } = usePanelData();
  const [name, setName] = useState(member?.name ?? "");
  const [role, setRole] = useState<StaffRole>(member?.role ?? "staff");
  const [color, setColor] = useState(
    member?.color ?? COLORS.find((c) => !state?.staff.some((s) => s.color === c)) ?? COLORS[0]!,
  );
  const [serviceIds, setServiceIds] = useState<string[]>(member?.serviceIds ?? []);
  const [error, setError] = useState<string>();

  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof api.saveStaff>[1]) => api.saveStaff(member?.id, input),
    onSuccess: (_, input) => {
      void qc.invalidateQueries();
      announce(member ? `Datos de ${input.name} guardados.` : `${input.name} agregado al equipo.`);
      onDone();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = staffInputSchema.safeParse({
      name,
      role,
      color,
      serviceIds,
      weeklyHours: member?.weeklyHours ?? DEFAULT_HOURS,
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message);
    setError(undefined);
    mutation.mutate(parsed.data);
  };

  const isOnlyOwner = member?.role === "owner" && state?.staff.filter((s) => s.role === "owner").length === 1;

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" data-autofocus />
        </Field>
        <Field
          label="Rol"
          hint={isOnlyOwner ? "El negocio necesita al menos un dueño." : "Define qué podrá hacer al iniciar sesión."}
        >
          <Select value={role} onChange={(e) => setRole(e.target.value as StaffRole)} disabled={isOnlyOwner}>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Color en la agenda</legend>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn(
                "grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-surface transition",
                color === c && "ring-2 ring-fg",
              )}
              style={{ backgroundColor: c }}
            >
              {color === c && <Check className="size-4 text-white" />}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Servicios que realiza</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {state?.services.map((s) => {
            const checked = serviceIds.includes(s.id);
            return (
              <label
                key={s.id}
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition",
                  checked ? "border-primary bg-soft" : "border-line hover:bg-hover",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setServiceIds((ids) => (e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id)))
                  }
                  className="size-4 accent-[var(--primary)]"
                />
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                {!s.active && <span className="text-xs text-subtle">oculto</span>}
              </label>
            );
          })}
        </div>
      </fieldset>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : member ? "Guardar cambios" : "Agregar"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------

/** Panel access status: has an account, invitation pending, no access, or deactivated. */
function AccessBadge({ member, invitation, tz }: { member: PanelStaff; invitation?: PendingInvitation; tz: string }) {
  if (member.active === false) return <Badge className="border border-line text-muted">Inactivo</Badge>;
  if (member.hasAccount) {
    return (
      <Badge dot className="bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
        Con acceso al panel
      </Badge>
    );
  }
  if (invitation) {
    const expires = formatDateLong(localDateOf(Date.parse(invitation.expiresAt), tz), tz).toLowerCase();
    return (
      <Badge dot className="bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
        Invitación pendiente · vence el {expires}
      </Badge>
    );
  }
  return <Badge className="border border-line text-muted">Sin acceso al panel</Badge>;
}

function InviteForm({
  member,
  businessName,
  tz,
  onDone,
}: {
  member: PanelStaff;
  businessName: string;
  tz: string;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [copied, setCopied] = useState(false);
  const mutation = useMutation({
    mutationFn: () => api.createInvitation(member.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["invitations"] }),
  });

  if (!mutation.data) {
    return (
      <div className="space-y-4">
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
          <li>Genera un enlace y envíaselo por WhatsApp o como prefieras.</li>
          <li>
            Sirve una sola vez y vence en {INVITATION_TTL_DAYS} días. Si generas otro, el anterior deja de funcionar.
          </li>
          <li>Entrará como {ROLE_LABEL[member.role].toLowerCase()}; puedes cambiar su rol en «Editar datos».</li>
        </ul>
        {mutation.isError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {mutation.error instanceof ApiError ? mutation.error.message : "No se pudo crear el enlace."}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onDone}>
            Cancelar
          </Button>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending} data-autofocus>
            <Link2 /> {mutation.isPending ? "Creando…" : "Crear enlace"}
          </Button>
        </div>
      </div>
    );
  }

  const url = `${window.location.origin}/invitacion/${mutation.data.token}`;
  const expires = formatDateLong(localDateOf(Date.parse(mutation.data.invitation.expiresAt), tz), tz).toLowerCase();
  const message = `Hola ${member.name.split(" ")[0]}, te invito a unirte al equipo de ${businessName} en Inti Reserve: ${url}`;

  return (
    <div className="space-y-4">
      <Field label="Enlace de invitación" hint={`Vence el ${expires} y sirve una sola vez.`}>
        <Input readOnly value={url} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
      </Field>
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
        {isDemo()
          ? "En la demo este enlace es de ejemplo: no lleva a una invitación real."
          : "Por seguridad, este enlace se muestra solo ahora. Si lo pierdes, genera uno nuevo."}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          variant="outline"
          className="sm:flex-1"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copiado" : "Copiar enlace"}
        </Button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-medium text-[#06301a] hover:brightness-95 sm:flex-1"
        >
          <MessageCircle className="size-4" /> Enviar por WhatsApp
        </a>
      </div>
      {/* Announces the copy result to screen readers. */}
      <p role="status" className="sr-only">
        {copied ? "Enlace copiado al portapapeles" : ""}
      </p>
      <div className="flex justify-end">
        <Button onClick={onDone}>Listo</Button>
      </div>
    </div>
  );
}

function DeactivateForm({ member, onDone }: { member: PanelStaff; onDone: () => void }) {
  const qc = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => api.setStaffActive(member.id, false),
    onSuccess: () => void qc.invalidateQueries(),
  });

  if (mutation.data) {
    const n = mutation.data.upcomingBookings;
    return (
      <div className="space-y-4">
        <p role="status" className="text-sm">
          {member.name} quedó desactivado.
          {n > 0 &&
            ` Tiene ${n} ${n === 1 ? "cita próxima" : "citas próximas"}: reprográmalas o cancélalas desde la Agenda.`}
        </p>
        <div className="flex justify-end">
          <Button onClick={onDone} data-autofocus>
            Entendido
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Dejará de recibir reservas y perderá el acceso al panel. Su historial de citas se conserva y puedes reactivarlo
        cuando quieras.
      </p>
      {mutation.isError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {mutation.error instanceof ApiError ? mutation.error.message : "No se pudo desactivar."}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onDone} data-autofocus>
          Cancelar
        </Button>
        <Button variant="danger" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          <UserX /> {mutation.isPending ? "Desactivando…" : "Desactivar"}
        </Button>
      </div>
    </div>
  );
}
