import { useMutation, useQueryClient } from "@tanstack/react-query";
import { SLOT_STEPS, businessSettingsSchema, type Business } from "@inti-reserve/shared";
import { Check, Copy, ExternalLink, Link2, Store, Timer } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useCanManage, usePanelData } from "@/components/panel/panel-context";
import { PageHeader, ReadOnlyNote } from "@/components/panel/shell";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { ApiError, ConflictError, api } from "@/lib/api";

const NOTICE_OPTIONS = [
  { value: 0, label: "Sin anticipación" },
  { value: 30, label: "30 minutos" },
  { value: 60, label: "1 hora" },
  { value: 120, label: "2 horas" },
  { value: 240, label: "4 horas" },
  { value: 1440, label: "1 día" },
];

export function AjustesPage() {
  const { data: state } = usePanelData();
  if (!state) return null;
  return <SettingsForm key={state.business.id} business={state.business} />;
}

function SettingsForm({ business }: { business: Business }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    name: business.name,
    slug: business.slug,
    description: business.description ?? "",
    address: business.address ?? "",
    phone: business.phone?.replace(/^\+51/, "") ?? "",
    yapeNumber: business.yapeNumber?.replace(/\s/g, "") ?? "",
    minNoticeMin: business.minNoticeMin,
    maxAdvanceDays: String(business.maxAdvanceDays),
    slotStepMin: business.slotStepMin,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const canManage = useCanManage();
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => {
    setSaved(false);
    setForm((f) => ({ ...f, [k]: v }));
  };

  const mutation = useMutation({
    mutationFn: api.updateBusiness,
    onSuccess: () => {
      setSaved(true);
      void qc.invalidateQueries();
    },
    onError: (err) => {
      // Con la API real, la dirección puede estar tomada por otro negocio (409).
      if (err instanceof ConflictError) setErrors({ slug: err.fields.slug ?? err.message, ...err.fields });
      else setErrors({ form: err instanceof ApiError ? err.message : "No se pudieron guardar los cambios." });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const opt = (v: string) => (v.trim() ? v.trim() : undefined);
    const parsed = businessSettingsSchema.safeParse({
      name: form.name,
      slug: form.slug.trim().toLowerCase(),
      description: opt(form.description),
      address: opt(form.address),
      phone: opt(form.phone),
      yapeNumber: opt(form.yapeNumber),
      minNoticeMin: form.minNoticeMin,
      maxAdvanceDays: Number(form.maxAdvanceDays),
      slotStepMin: form.slotStepMin,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data);
  };

  const publicUrl = `${window.location.origin}/${business.slug}`;
  const slugChanged = form.slug.trim().toLowerCase() !== business.slug;

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <PageHeader
        title="Ajustes"
        subtitle="Datos del negocio, enlace de reservas y reglas para agendar."
        actions={
          <>
            {Object.keys(errors).length > 0 && (
              <span className="self-center text-sm text-red-600 dark:text-red-400">
                Revisa los campos marcados en rojo.
              </span>
            )}
            {saved && (
              <span className="flex items-center gap-1 self-center text-sm text-emerald-700 dark:text-emerald-300">
                <Check className="size-4" /> Cambios guardados
              </span>
            )}
            {canManage && (
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? "Guardando…" : "Guardar cambios"}
              </Button>
            )}
          </>
        }
      />

      <Card tone="inverse" className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm text-inverse-muted">
            <Link2 className="size-4" /> Tu enlace de reservas
          </p>
          <p className="mt-1 truncate text-lg font-semibold">{publicUrl.replace(/^https?:\/\//, "")}</p>
          <p className="mt-1 text-sm text-inverse-muted">
            Ponlo en tu bio de Instagram, en WhatsApp Business o en un QR del local.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="brand"
            onClick={async () => {
              await navigator.clipboard.writeText(publicUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? <Check /> : <Copy />} {copied ? "Copiado" : "Copiar"}
          </Button>
          <a
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-inverse-fg/25 px-4 text-sm font-medium hover:bg-inverse-fg/10"
          >
            <ExternalLink className="size-4" /> Abrir
          </a>
        </div>
      </Card>

      {!canManage && <ReadOnlyNote />}
      {errors.form && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-400/10 dark:text-red-300"
        >
          {errors.form}
        </p>
      )}

      {/* fieldset disabled: un profesional ve los ajustes pero no puede cambiarlos. */}
      <fieldset disabled={!canManage} className="grid min-w-0 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <legend className="sr-only">Ajustes del negocio</legend>
        <Section icon={<Store />} title="Datos del negocio" subtitle="Se muestran en tu página de reservas.">
          <Field label="Nombre" required error={errors.name}>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} aria-invalid={!!errors.name} />
          </Field>
          <Field label="Descripción" error={errors.description}>
            <Input
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Ej.: Cortes clásicos y modernos en Miraflores"
            />
          </Field>
          <Field label="Dirección" error={errors.address}>
            <Input
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
              placeholder="Av. Larco 123, Miraflores"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="WhatsApp del negocio" hint="Para que te escriban tras reservar." error={errors.phone}>
              <Input
                inputMode="tel"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="987 000 111"
                aria-invalid={!!errors.phone}
              />
            </Field>
            <Field label="Número de Yape" hint="Para adelantos. Verificas el pago tú mismo." error={errors.yapeNumber}>
              <Input
                inputMode="tel"
                value={form.yapeNumber}
                onChange={(e) => set("yapeNumber", e.target.value)}
                placeholder="987 000 111"
                aria-invalid={!!errors.yapeNumber}
              />
            </Field>
          </div>
        </Section>

        <div className="space-y-4">
          <Section
            icon={<Timer />}
            title="Reglas de reserva"
            subtitle="Cómo y cuándo pueden reservar tus clientes en línea."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Anticipación mínima" hint="Evita reservas de último minuto." error={errors.minNoticeMin}>
                <Select value={form.minNoticeMin} onChange={(e) => set("minNoticeMin", Number(e.target.value))}>
                  {NOTICE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Reservar hasta (días)" hint="Qué tan lejos pueden agendar." error={errors.maxAdvanceDays}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={180}
                  value={form.maxAdvanceDays}
                  onChange={(e) => set("maxAdvanceDays", e.target.value)}
                  aria-invalid={!!errors.maxAdvanceDays}
                />
              </Field>
            </div>
            <Field
              label="Mostrar horarios cada"
              hint="Más corto = más opciones, pero también más huecos sueltos."
              error={errors.slotStepMin}
            >
              <Select value={form.slotStepMin} onChange={(e) => set("slotStepMin", Number(e.target.value))}>
                {SLOT_STEPS.map((s) => (
                  <option key={s} value={s}>
                    {s} minutos
                  </option>
                ))}
              </Select>
            </Field>
            <p className="rounded-xl bg-soft px-3 py-2 text-xs text-muted">
              Desde el panel puedes agendar sin estas restricciones (llamadas y clientes sin cita).
            </p>
          </Section>

          <Section icon={<Link2 />} title="Dirección del enlace" subtitle="La parte final de tu enlace de reservas.">
            <Field label="Identificador" required error={errors.slug} hint="Solo minúsculas, números y guiones.">
              {(aria) => (
                <div className="flex items-center rounded-xl border border-line bg-surface focus-within:border-primary">
                  <span className="truncate pl-3.5 text-sm text-muted" aria-hidden>
                    {window.location.host}/
                  </span>
                  <input
                    {...aria}
                    value={form.slug}
                    onChange={(e) => set("slug", e.target.value)}
                    className="h-11 min-w-0 flex-1 bg-transparent pr-3.5 text-sm outline-none"
                    aria-invalid={!!errors.slug}
                  />
                </div>
              )}
            </Field>
            {slugChanged && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-400/10 dark:text-amber-200">
                Al guardar, el enlace anterior dejará de funcionar. Actualízalo en Instagram, WhatsApp y tus QR.
              </p>
            )}
          </Section>
        </div>
      </fieldset>
    </form>
  );
}

function Section({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-5 sm:p-6">
      <CardHeader
        title={
          <span className="flex items-center gap-2 [&_svg]:size-4 [&_svg]:text-muted">
            {icon} {title}
          </span>
        }
        subtitle={subtitle}
      />
      <div className="mt-5 space-y-4">{children}</div>
    </Card>
  );
}
