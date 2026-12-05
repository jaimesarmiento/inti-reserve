import { Link } from "@tanstack/react-router";
import { Play, Store } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { AuthLayout } from "./auth";

/**
 * Shown in the demo-only build on screens that need a real account (sign-in,
 * sign-up, password recovery, invitations): there is no backend behind it.
 */
export function DemoOnlyPage() {
  return (
    <AuthLayout
      title="Disponible en la versión completa"
      subtitle="Esta es una demostración de Inti Reserve con un negocio de ejemplo: aquí no se crean cuentas."
    >
      <div className="space-y-3">
        <Link to="/panel" className={buttonVariants({ size: "lg", className: "w-full" })}>
          <Play /> Ver el panel de ejemplo
        </Link>
        <Link
          to="/$slug"
          params={{ slug: "barberia-inti" }}
          className={buttonVariants({ variant: "outline", size: "lg", className: "w-full" })}
        >
          <Store /> Reservar como cliente
        </Link>
      </div>
    </AuthLayout>
  );
}
