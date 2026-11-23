import type { BookingStatus } from "@inti-reserve/shared";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", className)}
      {...props}
    />
  );
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending_deposit: "Espera adelanto",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
  completed: "Atendida",
  no_show: "No asistió",
};

const STATUS_CLASS: Record<BookingStatus, string> = {
  pending_deposit: "bg-amber-100 text-amber-800",
  confirmed: "bg-sky-100 text-sky-800",
  cancelled: "bg-stone-200 text-stone-600",
  completed: "bg-emerald-100 text-emerald-800",
  no_show: "bg-red-100 text-red-700",
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return <Badge className={STATUS_CLASS[status]}>{STATUS_LABEL[status]}</Badge>;
}
