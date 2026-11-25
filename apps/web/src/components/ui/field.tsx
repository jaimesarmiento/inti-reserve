import { ChevronDown } from "lucide-react";
import {
  cloneElement,
  isValidElement,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

const control =
  "h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-fg outline-none transition placeholder:text-subtle focus:border-primary focus:ring-3 focus:ring-ring/25 disabled:bg-soft disabled:text-muted aria-invalid:border-red-500";

export interface FieldAria {
  "aria-describedby"?: string;
  "aria-required"?: boolean;
}

/**
 * Etiqueta + control + ayuda/error. El nombre accesible del control es solo la
 * etiqueta; la ayuda y el error se enlazan con aria-describedby (así un lector
 * de pantalla dice «Contraseña, campo obligatorio… Mínimo 8 caracteres»).
 */
export function Field({
  label,
  required,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  /** Un control, o una función que recibe los atributos ARIA para controles compuestos (p. ej. prefijo + input). */
  children: ReactNode | ((aria: FieldAria) => ReactNode);
  className?: string;
}) {
  const descriptionId = useId();
  const description = error ?? hint;
  const aria: FieldAria = {
    "aria-describedby": description ? descriptionId : undefined,
    "aria-required": required || undefined,
  };
  const control =
    typeof children === "function"
      ? children(aria)
      : isValidElement<Record<string, unknown>>(children)
        ? cloneElement(children, aria as Record<string, unknown>)
        : children;
  return (
    <div className={cn("block", className)}>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">
          {label}
          {/* El asterisco es visual; la obligatoriedad se anuncia con aria-required. */}
          {required && (
            <span className="text-red-500" aria-hidden>
              {" "}
              *
            </span>
          )}
        </span>
        {control}
      </label>
      {description && (
        <span
          id={descriptionId}
          className={cn("mt-1 block text-xs", error ? "text-red-600 dark:text-red-400" : "text-muted")}
        >
          {description}
        </span>
      )}
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select className={cn(control, "appearance-none pr-9", className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
    </div>
  );
}

/** Control segmentado (Día / Semana / Mes…). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: ReactNode }[];
  className?: string;
}) {
  return (
    <div role="tablist" className={cn("inline-flex rounded-2xl border border-line bg-surface p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex h-9 items-center gap-2 rounded-xl px-3 text-sm font-medium transition [&_svg]:size-4",
            value === o.value ? "bg-primary text-primary-fg" : "text-muted hover:text-fg",
          )}
        >
          {o.icon}
          <span className={cn(o.icon && "sr-only sm:not-sr-only")}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Interruptor accesible (role="switch"). */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50",
        checked ? "bg-primary" : "bg-line",
      )}
    >
      <span
        className={cn(
          "inline-block size-5 rounded-full bg-surface shadow transition-transform",
          checked ? "translate-x-[1.375rem]" : "translate-x-0.5",
        )}
      />
    </button>
  );
}

/** Texto a céntimos: "30", "30.5" o "30,50" → 3050. Devuelve NaN si no es un monto. */
export function parseSoles(v: string): number {
  const n = Number(v.replace(",", ".").trim());
  return v.trim() === "" || !Number.isFinite(n) ? NaN : Math.round(n * 100);
}

export const centsToInput = (c: number) => (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));

/** Chip conmutable para filtros. */
export function Chip({
  active,
  color,
  children,
  onClick,
}: {
  active: boolean;
  color?: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition",
        active ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface text-muted hover:text-fg",
      )}
    >
      {color && <span className="size-2 rounded-full" style={{ backgroundColor: color }} />}
      {children}
    </button>
  );
}
