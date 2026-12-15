import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatPEN, serviceInputSchema, type Service } from "@inti-reserve/shared";
import { Clock, Pencil, Plus, Repeat, Scissors, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useCanManage, usePanelData } from "@/components/panel/panel-context";
import { PageHeader, ReadOnlyNote } from "@/components/panel/shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Switch, centsToInput, parseSoles } from "@/components/ui/field";
import { api } from "@/lib/api";
import { announce } from "@/lib/announce";
import { cn } from "@/lib/utils";

type Editing = { service?: Service } | null;

export function ServicesPage() {
  const { data: state } = usePanelData();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Editing>(null);
  const canManage = useCanManage();

  const toggle = useMutation({
    mutationFn: (s: Service) => api.saveService(s.id, { ...s, active: !s.active }),
    onSuccess: (_, s) => {
      void qc.invalidateQueries();
      announce(
        s.active
          ? `${s.name} ya no se muestra en tu página de reservas.`
          : `${s.name} ahora se muestra en tu página de reservas.`,
      );
    },
  });

  if (!state) return null;
  const services = [...state.services].sort(
    (a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Servicios"
        subtitle="Lo que tus clientes pueden reservar: duración, precio, adelanto y cada cuánto les toca volver."
        actions={
          canManage && (
            <Button onClick={() => setEditing({})}>
              <Plus /> Nuevo servicio
            </Button>
          )
        }
      />

      {!canManage && <ReadOnlyNote />}

      {services.length === 0 && (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <Scissors className="size-8 text-muted" aria-hidden />
          <h2 className="text-lg font-semibold">Aún no tienes servicios</h2>
          <p className="max-w-md text-sm text-muted">
            Crea tu primer servicio (por ejemplo, «Corte clásico, 45 min, S/ 30»). Luego, en Equipo y horarios, indica
            quién lo realiza para que aparezca en tu página de reservas.
          </p>
          {canManage && (
            <Button onClick={() => setEditing({})}>
              <Plus /> Crear mi primer servicio
            </Button>
          )}
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {services.map((s) => {
          const team = state.staff.filter((st) => st.serviceIds.includes(s.id));
          return (
            <Card key={s.id} className={cn("flex flex-col gap-4 p-5", !s.active && "opacity-70")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold tracking-tight">{s.name}</h2>
                  {s.description && <p className="mt-0.5 line-clamp-2 text-sm text-muted">{s.description}</p>}
                </div>
                <p className="text-xl font-semibold whitespace-nowrap tabular-nums">{formatPEN(s.priceCents)}</p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge className="bg-soft text-fg">
                  <Clock className="size-3" /> {s.durationMin} min
                </Badge>
                {s.depositCents > 0 && (
                  <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300">
                    <Wallet className="size-3" /> Adelanto {formatPEN(s.depositCents)}
                  </Badge>
                )}
                {s.rebookAfterDays && (
                  <Badge className="bg-accent text-accent-fg">
                    <Repeat className="size-3" /> Vuelve cada {s.rebookAfterDays} días
                  </Badge>
                )}
              </div>

              <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4">
                <div className="flex items-center -space-x-2">
                  {team.length === 0 ? (
                    <span className="text-xs text-red-600 dark:text-red-400">Nadie lo realiza</span>
                  ) : (
                    team.map((st) => (
                      <Avatar key={st.id} name={st.name} color={st.color} size="sm" className="ring-2 ring-surface" />
                    ))
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-muted">{s.active ? "Visible" : "Oculto"}</span>
                  <Switch
                    checked={s.active}
                    label={
                      s.active
                        ? `Ocultar ${s.name} de la página de reservas`
                        : `Mostrar ${s.name} en la página de reservas`
                    }
                    disabled={toggle.isPending || !canManage}
                    onChange={() => toggle.mutate(s)}
                  />
                  {canManage && (
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Editar ${s.name}`}
                      onClick={() => setEditing({ service: s })}
                    >
                      <Pencil />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.service ? "Editar servicio" : "Nuevo servicio"}
        description="Los cambios no alteran las citas ya reservadas: conservan su precio y duración."
      >
        {editing && (
          <ServiceForm key={editing.service?.id ?? "new"} service={editing.service} onDone={() => setEditing(null)} />
        )}
      </Dialog>
    </div>
  );
}

function ServiceForm({ service, onDone }: { service?: Service; onDone: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(service?.name ?? "");
  const [description, setDescription] = useState(service?.description ?? "");
  const [duration, setDuration] = useState(String(service?.durationMin ?? 30));
  const [price, setPrice] = useState(service ? centsToInput(service.priceCents) : "");
  const [deposit, setDeposit] = useState(service?.depositCents ? centsToInput(service.depositCents) : "");
  const [rebook, setRebook] = useState(service?.rebookAfterDays ? String(service.rebookAfterDays) : "");
  const [active, setActive] = useState(service?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof api.saveService>[1]) => api.saveService(service?.id, input),
    onSuccess: (_, input) => {
      void qc.invalidateQueries();
      announce(service ? `Servicio ${input.name} guardado.` : `Servicio ${input.name} creado.`);
      onDone();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input = {
      name,
      description: description.trim() || undefined,
      durationMin: Number(duration),
      priceCents: parseSoles(price),
      depositCents: deposit.trim() ? parseSoles(deposit) : 0,
      rebookAfterDays: rebook.trim() ? Number(rebook) : undefined,
      active,
    };
    const parsed = serviceInputSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Nombre" required error={errors.name}>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej.: Corte clásico"
          data-autofocus
          aria-invalid={!!errors.name}
        />
      </Field>
      <Field label="Descripción" hint="Se muestra en la página de reservas." error={errors.description}>
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Ej.: Tijera o máquina, lavado incluido"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Duración (min)" required error={errors.durationMin}>
          <Input
            type="number"
            inputMode="numeric"
            min={5}
            step={5}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            aria-invalid={!!errors.durationMin}
          />
        </Field>
        <Field label="Precio (S/)" required error={errors.priceCents && "Ingresa un precio válido"}>
          <Input
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="30"
            aria-invalid={!!errors.priceCents}
          />
        </Field>
        <Field label="Adelanto (S/)" hint="0 = sin adelanto" error={errors.depositCents}>
          <Input
            inputMode="decimal"
            value={deposit}
            onChange={(e) => setDeposit(e.target.value)}
            placeholder="0"
            aria-invalid={!!errors.depositCents}
          />
        </Field>
      </div>
      <Field
        label="Vuelve cada (días)"
        hint="Para sugerir la próxima visita en «Por volver». Déjalo vacío si el servicio no se repite."
        error={errors.rebookAfterDays}
      >
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          value={rebook}
          onChange={(e) => setRebook(e.target.value)}
          placeholder="21"
        />
      </Field>
      <div className="flex items-center justify-between rounded-2xl bg-soft px-4 py-3">
        <div>
          <p className="text-sm font-medium">Visible en la página de reservas</p>
          <p className="text-xs text-muted">Si lo ocultas, solo podrás agendarlo desde el panel.</p>
        </div>
        <Switch checked={active} onChange={setActive} label="Visible en la página de reservas" />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? "Guardando…" : service ? "Guardar cambios" : "Crear servicio"}
        </Button>
      </div>
    </form>
  );
}
