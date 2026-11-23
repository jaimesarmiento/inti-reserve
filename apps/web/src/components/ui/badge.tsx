import type { BookingStatus } from "@inti-reserve/shared";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Badge({ className, dot, children, ...props }: HTMLAttributes<HTMLSpanElement> & { dot?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
      {...props}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending_deposit: "Espera adelanto",
  confirmed: "Confirmada",
  cancelled: "Cancelada",
  completed: "Atendida",
  no_show: "No asistió",
};

export const STATUS_BADGE: Record<BookingStatus, string> = {
  pending_deposit: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  confirmed: "bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300",
  cancelled: "bg-soft text-muted",
  completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300",
  no_show: "bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300",
};

export function StatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  return (
    <Badge dot className={cn(STATUS_BADGE[status], className)}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}
