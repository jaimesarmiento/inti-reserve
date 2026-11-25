import { useNow } from "@/lib/use-now";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  STAFF_ROLES,
  addDays,
  localDateOf,
  localMinutesOf,
  parseHHMM,
  staffInputSchema,
  timeOffInputSchema,
  weeklyHoursSchema,
  zonedToUtc,
  type StaffMember,
  type StaffRole,
  type TimeOff,
  type WeeklyHours,
} from "@inti-reserve/shared";
import { CalendarOff, Check, Pencil, Plus, Trash2, UserPlus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useCanManage, usePanelData } from "@/components/panel/panel-context";
import { PageHeader, ReadOnlyNote } from "@/components/panel/shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { api } from "@/lib/api";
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

const ROLE_LABEL: Record<StaffRole, string> = { owner: "Dueño", admin: "Administrador", staff: "Profesional" };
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

export function EquipoPage() {
  const { data: state } = usePanelData();
  const [editing, setEditing] = useState<{ member?: StaffMember } | null>(null);
  const [offFor, setOffFor] = useState<StaffMember | null>(null);
  const canManage = useCanManage();

  if (!state) return null;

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

      {state.staff.map((member) => (
        <Card key={member.id} className="overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar name={member.name} color={member.color} size="lg" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-xl font-semibold tracking-tight">{member.name}</h2>
                  <Badge className="bg-soft text-muted">{ROLE_LABEL[member.role]}</Badge>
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
              <Button variant="outline" onClick={() => setEditing({ member })} className="self-start sm:self-auto">
                <Pencil /> Editar datos
              </Button>
            )}
          </div>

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
        </Card>
      ))}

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
      {/* fieldset disabled deshabilita (y anuncia) todos los controles si el rol no permite editar. */}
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
    onSuccess: () => void qc.invalidateQueries(),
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
  const [conflicts, setConflicts] = useState<number | null>(null);

  const mutation = useMutation({
    mutationFn: api.addTimeOff,
    onSuccess: (r) => {
      void qc.invalidateQueries();
      if (r.conflicts > 0) setConflicts(r.conflicts);
      else onDone();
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

  if (conflicts !== null) {
    return (
      <div className="space-y-4">
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
          Descanso guardado. Ojo: {member.name} tiene{" "}
          <strong>
            {conflicts} {conflicts === 1 ? "cita" : "citas"}
          </strong>{" "}
          en ese horario. Reprográmalas o cancélalas desde la Agenda.
        </p>
        <div className="flex justify-end">
          <Button onClick={onDone}>Entendido</Button>
        </div>
      </div>
    );
  }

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
    onSuccess: () => {
      void qc.invalidateQueries();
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
