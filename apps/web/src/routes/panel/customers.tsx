import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatPEN, localDateOf } from "@inti-reserve/shared";
import { MessageCircle, Search, ShieldCheck, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useCanManage, usePanelData } from "@/components/panel/panel-context";
import { PageHeader } from "@/components/panel/shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, StatCard } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Switch } from "@/components/ui/field";
import { ApiError, api, type CustomerSummary } from "@/lib/api";
import { formatDateLong, whatsappLink } from "@/lib/utils";
import { Repeat, UserPlus, Users, UserX } from "lucide-react";

type Filter = "all" | "regular" | "no_show" | "no_consent";

const prettyPhone = (p?: string) => (p ? p.replace(/^\+51(\d{3})(\d{3})(\d{3})$/, "+51 $1 $2 $3") : "Sin celular");

export function CustomersPage() {
  const { data: state } = usePanelData();
  const { data = [], isLoading } = useQuery({ queryKey: ["customers"], queryFn: api.listCustomers });
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [privacyFor, setPrivacyFor] = useState<CustomerSummary | null>(null);
  const [notice, setNotice] = useState<string>();
  const tz = state?.business.timeZone ?? "America/Lima";

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    return data.filter((c) => {
      if (needle && !c.name.toLowerCase().includes(needle) && !(digits && c.phone?.includes(digits))) return false;
      if (filter === "regular") return c.visits >= 2;
      if (filter === "no_show") return c.noShows > 0;
      if (filter === "no_consent") return !c.marketingConsent;
      return true;
    });
  }, [data, q, filter]);

  const lastVisit = (c: CustomerSummary) =>
    c.lastVisit ? formatDateLong(localDateOf(Date.parse(c.lastVisit), tz), tz).replace(/^\w+, /, "") : "—";

  return (
    <div className="space-y-6">
      <PageHeader title="Clientes" subtitle="Historial, ausencias y permisos de contacto de cada cliente." />
      <p role="status" className={notice ? "text-sm text-emerald-700 dark:text-emerald-300" : "sr-only"}>
        {notice}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard icon={<Users />} label="Clientes" value={data.length} />
        <StatCard
          icon={<Repeat />}
          label="Frecuentes"
          value={data.filter((c) => c.visits >= 2).length}
          hint="2 o más visitas"
        />
        <StatCard icon={<UserX />} label="Con ausencias" value={data.filter((c) => c.noShows > 0).length} />
        <StatCard
          tone="accent"
          icon={<UserPlus />}
          label="Aceptan avisos"
          value={`${data.length ? Math.round((data.filter((c) => c.marketingConsent).length / data.length) * 100) : 0}%`}
          hint="Pueden recibir invitaciones"
        />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:p-5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre o celular"
              className="pl-10"
            />
          </div>
          <div className="sm:w-56">
            <Select aria-label="Filtrar clientes" value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              <option value="all">Todos los clientes</option>
              <option value="regular">Frecuentes</option>
              <option value="no_show">Con ausencias</option>
              <option value="no_consent">Sin permiso de avisos</option>
            </Select>
          </div>
        </div>

        {isLoading ? (
          <p className="p-10 text-center text-muted">Cargando…</p>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-muted">Ningún cliente coincide con la búsqueda.</p>
        ) : (
          <>
            {/* Desktop: table */}
            <table className="hidden w-full text-sm md:table">
              <thead>
                <tr className="border-b border-dashed border-line text-left text-xs text-muted">
                  <th className="px-5 py-3 font-medium">Cliente</th>
                  <th className="px-3 py-3 font-medium">Visitas</th>
                  <th className="px-3 py-3 font-medium">Última visita</th>
                  <th className="px-3 py-3 font-medium">Gastado</th>
                  <th className="px-3 py-3 font-medium">Estado</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-soft/60">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={c.name} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{c.name}</p>
                          <p className="text-xs text-muted">{prettyPhone(c.phone)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 tabular-nums">{c.visits}</td>
                    <td className="px-3 py-3 text-muted">{lastVisit(c)}</td>
                    <td className="px-3 py-3 tabular-nums">{formatPEN(c.spentCents)}</td>
                    <td className="px-3 py-3">
                      <CustomerBadges c={c} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <PrivacyButton c={c} onClick={() => setPrivacyFor(c)} />
                        <WhatsAppButton c={c} business={state?.business.name ?? ""} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Mobile: cards */}
            <ul className="divide-y divide-line md:hidden">
              {rows.map((c) => (
                <li key={c.id} className="flex items-center gap-3 p-4">
                  <Avatar name={c.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.name}</p>
                    <p className="truncate text-xs text-muted">
                      {c.visits} {c.visits === 1 ? "visita" : "visitas"} · última {lastVisit(c)}
                    </p>
                    <div className="mt-1.5">
                      <CustomerBadges c={c} />
                    </div>
                  </div>
                  <PrivacyButton c={c} onClick={() => setPrivacyFor(c)} />
                  <WhatsAppButton c={c} business={state?.business.name ?? ""} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Dialog
        open={privacyFor !== null}
        onClose={() => setPrivacyFor(null)}
        title={`Privacidad de ${privacyFor?.name ?? ""}`}
        description="Sus permisos de contacto y sus datos personales (Ley 29733)."
      >
        {privacyFor && (
          <CustomerPrivacy
            key={privacyFor.id}
            customer={privacyFor}
            tz={tz}
            onErased={(name) => {
              setPrivacyFor(null);
              setNotice(`Se borraron los datos personales de ${name}.`);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function PrivacyButton({ c, onClick }: { c: CustomerSummary; onClick: () => void }) {
  // The anonymous walk-in customer has no personal data to manage.
  if (!c.phone) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Privacidad de ${c.name}`}
      title="Privacidad"
      className="inline-grid size-9 place-items-center rounded-full border border-line text-muted hover:bg-hover hover:text-fg"
    >
      <ShieldCheck className="size-4" />
    </button>
  );
}

/**
 * A customer's consent and their right to erasure. Anyone on the team can
 * record that they asked to stop receiving messages; only owner and admin can
 * erase their data.
 */
function CustomerPrivacy({
  customer,
  tz,
  onErased,
}: {
  customer: CustomerSummary;
  tz: string;
  onErased: (name: string) => void;
}) {
  const qc = useQueryClient();
  const canManage = useCanManage();
  const [consent, setConsent] = useState(customer.marketingConsent);
  const [consentAt, setConsentAt] = useState(customer.consentAt);
  const [confirming, setConfirming] = useState(false);

  const consentMutation = useMutation({
    mutationFn: (v: boolean) => api.setCustomerConsent(customer.id, v),
    onSuccess: (c) => {
      setConsent(c.marketingConsent);
      setConsentAt(c.consentAt);
      void qc.invalidateQueries();
    },
  });
  const erase = useMutation({
    mutationFn: () => api.eraseCustomer(customer.id),
    onSuccess: () => {
      void qc.invalidateQueries();
      onErased(customer.name);
    },
  });

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-line p-4">
        <div className="text-sm">
          <p className="font-medium">Recordatorios y avisos por WhatsApp</p>
          <p className="text-xs text-muted">
            {consent && consentAt
              ? `Aceptó el ${formatDateLong(localDateOf(Date.parse(consentAt), tz), tz).toLowerCase()}.`
              : consent
                ? "Aceptó recibirlos."
                : "No ha dado su permiso. Desactívalo si te pide no recibir más mensajes."}
          </p>
        </div>
        <Switch
          checked={consent}
          onChange={(v) => consentMutation.mutate(v)}
          disabled={consentMutation.isPending}
          label={`${customer.name} recibe recordatorios y avisos`}
        />
      </div>
      {consentMutation.isError && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          No se pudo guardar el permiso.
        </p>
      )}

      {canManage && (
        <div className="space-y-3 rounded-2xl border border-red-200 p-4 text-sm dark:border-red-400/30">
          <p className="font-medium">Borrar datos personales</p>
          <p className="text-muted">
            Si te lo pide, se borran su nombre y su celular. Sus visitas pasadas quedan como «Cliente de paso» para tus
            estadísticas. No se puede deshacer.
          </p>
          {erase.isError && (
            <p role="alert" className="text-red-600 dark:text-red-400">
              {erase.error instanceof ApiError ? erase.error.message : "No se pudieron borrar los datos."}
            </p>
          )}
          {confirming ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" onClick={() => erase.mutate()} disabled={erase.isPending}>
                {erase.isPending ? "Borrando…" : `Sí, borrar los datos de ${customer.name}`}
              </Button>
              <Button variant="outline" onClick={() => setConfirming(false)}>
                No, mantenerlos
              </Button>
            </div>
          ) : (
            <Button variant="danger-soft" onClick={() => setConfirming(true)}>
              <Trash2 /> Borrar datos
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function CustomerBadges({ c }: { c: CustomerSummary }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {c.nextBooking && (
        <Badge dot className="bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300">
          Cita próxima
        </Badge>
      )}
      {c.noShows > 0 && (
        <Badge dot className="bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300">
          {c.noShows} {c.noShows === 1 ? "ausencia" : "ausencias"}
        </Badge>
      )}
      {!c.marketingConsent && <Badge className="border border-line text-muted">Sin avisos</Badge>}
      {!c.nextBooking && c.noShows === 0 && c.marketingConsent && (
        <Badge dot className="bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300">
          Al día
        </Badge>
      )}
    </div>
  );
}

function WhatsAppButton({ c, business }: { c: CustomerSummary; business: string }) {
  if (!c.phone) return null;
  return (
    <a
      href={whatsappLink(c.phone, `Hola ${c.name.split(" ")[0]}, te escribimos de ${business}.`)}
      target="_blank"
      rel="noreferrer"
      aria-label={`Escribir a ${c.name} por WhatsApp`}
      className="inline-grid size-9 place-items-center rounded-full border border-line text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-400/10"
    >
      <MessageCircle className="size-4" />
    </a>
  );
}
