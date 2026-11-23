import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const cardVariants = cva("rounded-3xl border", {
  variants: {
    tone: {
      default: "border-line bg-surface",
      accent: "border-accent-line bg-accent text-accent-fg",
      inverse: "border-transparent bg-inverse text-inverse-fg",
      soft: "border-transparent bg-soft",
    },
  },
  defaultVariants: { tone: "default" },
});

export interface CardProps extends HTMLAttributes<HTMLDivElement>, VariantProps<typeof cardVariants> {}

export function Card({ className, tone, ...props }: CardProps) {
  return <div className={cn(cardVariants({ tone }), className)} {...props} />;
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Tarjeta de KPI al estilo "número grande + ícono en círculo". */
export function StatCard({
  icon,
  label,
  value,
  hint,
  tone = "default",
  className,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "accent" | "inverse";
  className?: string;
}) {
  return (
    <Card tone={tone} className={cn("flex flex-col gap-3 p-5", className)}>
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-full border [&_svg]:size-4",
            tone === "default" && "border-line text-fg",
            tone === "accent" && "border-accent-fg/25",
            tone === "inverse" && "border-inverse-fg/25",
          )}
        >
          {icon}
        </span>
        <span className={cn("text-sm", tone === "default" ? "text-muted" : "opacity-80")}>{label}</span>
      </div>
      <p className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{value}</p>
      {hint && <p className={cn("text-xs", tone === "default" ? "text-muted" : "opacity-75")}>{hint}</p>}
    </Card>
  );
}
