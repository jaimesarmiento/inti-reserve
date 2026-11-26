import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { usePanelData } from "@/components/panel/panel-context";
import { PageHeader } from "@/components/panel/shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import { cn, formatDateLong, whatsappLink } from "@/lib/utils";

const plural = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

export function RebookPage() {
  const { data: state } = usePanelData();
  const { data = [], isLoading } = useQuery({ queryKey: ["rebook"], queryFn: () => api.getRebookSuggestions(7) });
  const tz = state?.business.timeZone ?? "America/Lima";
  const bookingUrl = state ? `${window.location.origin}/${state.business.slug}` : "";
  const overdue = data.filter((s) => s.daysUntilDue < 0).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Por volver"
        subtitle="Clientes a quienes ya les toca su próxima visita, según su último servicio. Solo quienes aceptaron recibir avisos y no tienen cita."
      />

      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Card tone="inverse" className="p-5">
          <p className="text-sm text-inverse-muted">Para invitar esta semana</p>
          <p className="mt-2 text-4xl font-semibold">{data.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-muted">Atrasados</p>
          <p className="mt-2 text-4xl font-semibold text-red-600 dark:text-red-400">{overdue}</p>
        </Card>
        <Card tone="accent" className="p-5">
          <p className="text-sm opacity-80">Ingreso potencial</p>
          <p className="mt-2 text-4xl font-semibold">
            S/ {(data.reduce((s, r) => s + r.service.priceCents, 0) / 100).toFixed(0)}
          </p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <p className="p-10 text-center text-muted">Calculando…</p>
        ) : data.length === 0 ? (
          <p className="p-10 text-center text-muted">Nadie pendiente esta semana.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.map((s) => {
              const first = s.customer.name.split(" ")[0];
              const text = `¡Hola ${first}! Ya van unas semanas desde tu último ${s.service.name.toLowerCase()} en ${state?.business.name}. ¿Te separamos un horario? Reserva aquí: ${bookingUrl}`;
              return (
                <li key={s.customer.id} className="flex items-center gap-3 p-4 sm:gap-4 sm:px-6">
                  <Avatar name={s.customer.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{s.customer.name}</p>
                    <p className="truncate text-sm text-muted">{s.service.name}</p>
                    <p className="truncate text-xs text-subtle">
                      Última visita: {formatDateLong(s.lastVisitDate, tz).toLowerCase()}
                    </p>
                  </div>
                  <Badge
                    dot
                    className={cn(
                      "hidden sm:inline-flex",
                      s.daysUntilDue < 0
                        ? "bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
                    )}
                  >
                    {s.daysUntilDue < 0
                      ? `Atrasado ${plural(-s.daysUntilDue)}`
                      : s.daysUntilDue === 0
                        ? "Le toca hoy"
                        : `En ${plural(s.daysUntilDue)}`}
                  </Badge>
                  <a
                    href={whatsappLink(s.customer.phone ?? "", text)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-medium text-[#06301a] hover:brightness-95"
                  >
                    <MessageCircle className="size-4" /> Invitar
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
