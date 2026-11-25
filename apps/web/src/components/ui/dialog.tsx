import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";

/**
 * Dialog built on the native <dialog>: focus trap, Esc to close and a backdrop
 * with no dependencies. `side="right"` turns it into a side panel (a bottom
 * sheet on mobile).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  side = "center",
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: "center" | "right";
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      // showModal focuses the first control (the close button); prefer the marked field.
      el.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);

  // Backdrop click to close: a mouse-only shortcut. With the keyboard, close with
  // Esc (native to <dialog>) or the "Cerrar" button. `closedby="any"` does the
  // same natively in browsers that already support it.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onBackdrop = (e: MouseEvent) => {
      if (e.target === el) el.close();
    };
    el.addEventListener("click", onBackdrop);
    return () => el.removeEventListener("click", onBackdrop);
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      closedby="any"
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        "m-0 max-h-none max-w-none overflow-hidden bg-transparent p-0 text-fg backdrop:bg-transparent",
        side === "center" && "fixed inset-0 m-auto h-fit w-[min(40rem,calc(100vw-1.5rem))]",
        side === "right" &&
          "fixed inset-x-0 top-auto bottom-0 h-[min(88dvh,48rem)] w-full sm:inset-y-0 sm:right-0 sm:left-auto sm:h-dvh sm:w-[28rem]",
      )}
    >
      {open && (
        <div
          className={cn(
            "flex h-full max-h-[calc(100dvh-1.5rem)] flex-col border border-line bg-surface shadow-2xl",
            side === "center" ? "rounded-3xl" : "max-h-none rounded-t-3xl sm:rounded-none sm:rounded-l-3xl",
            className,
          )}
        >
          <header className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-xl font-semibold tracking-tight">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="mt-1 text-sm text-muted">
                  {description}
                </p>
              )}
            </div>
            <Button variant="ghost" size="icon-sm" aria-label="Cerrar" onClick={onClose}>
              <X />
            </Button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
          {footer && (
            <footer className="flex justify-end gap-2 border-t border-line bg-soft/60 px-6 py-4">{footer}</footer>
          )}
        </div>
      )}
    </dialog>
  );
}
