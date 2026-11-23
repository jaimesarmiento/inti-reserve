import { cn } from "@/lib/utils";

export function Logo({ className, iconOnly }: { className?: string; iconOnly?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 32 32" className="size-6 shrink-0" aria-hidden>
        <circle cx="16" cy="16" r="7" fill="var(--brand)" />
        <path
          d="M16 2v4M16 26v4M2 16h4M26 16h4M6.1 6.1l2.8 2.8M23.1 23.1l2.8 2.8M6.1 25.9l2.8-2.8M23.1 8.9l2.8-2.8"
          stroke="var(--brand)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      {iconOnly ? <span className="sr-only">Inti Reserve</span> : <span>Inti Reserve</span>}
    </span>
  );
}
