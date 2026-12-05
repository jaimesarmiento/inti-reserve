import { Link } from "@tanstack/react-router";
import { DEMO_ONLY } from "@/lib/mode";
import { CalendarCheck, LogIn, Play, Repeat, ShieldCheck, Store } from "lucide-react";
import { Logo } from "@/components/logo";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const features = [
  {
    icon: CalendarCheck,
    title: "Reservas sin chat",
    text: "Tus clientes eligen servicio, profesional y horario desde un enlace. Sin apps ni cuentas.",
  },
  {
    icon: ShieldCheck,
    title: "Cero cruces",
    text: "Dos personas nunca pueden quedarse con el mismo horario, aunque confirmen al mismo tiempo.",
  },
  {
    icon: Repeat,
    title: "Clientes que vuelven",
    text: "Te avisamos a quién le toca su próximo corte para invitarlo a reservar de nuevo.",
  },
];

export function HomePage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 py-8">
      <header className="flex items-center justify-between gap-3">
        <Logo />
        {!DEMO_ONLY && (
          <Link to="/entrar" search={{}} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <LogIn /> Entrar
          </Link>
        )}
      </header>

      <main className="flex flex-1 flex-col justify-center gap-10 py-12">
        <div className="space-y-4">
          <p className="text-sm font-medium text-brand-strong">Para barberías y salones de belleza en Perú</p>
          <h1 className="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
            Tu agenda llena y tus clientes de vuelta.
          </h1>
          <p className="max-w-xl text-lg text-muted">
            Inti Reserve ayuda a barberías y salones de belleza a recibir reservas en línea, reducir ausencias y
            recuperar a los clientes que ya deberían volver.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          {DEMO_ONLY ? (
            <>
              <Link to="/demo" className={buttonVariants({ variant: "brand", size: "lg" })}>
                <Play /> Ver el panel del negocio
              </Link>
              <Link
                to="/$slug"
                params={{ slug: "barberia-inti" }}
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                <Store /> Reservar como cliente
              </Link>
            </>
          ) : (
            <>
              <Link to="/registro" className={buttonVariants({ variant: "brand", size: "lg" })}>
                <Store /> Crear mi negocio
              </Link>
              <Link to="/demo" className={buttonVariants({ variant: "outline", size: "lg" })}>
                <Play /> Probar la demo
              </Link>
            </>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {features.map(({ icon: Icon, title, text }) => (
            <Card key={title} className="p-4">
              <Icon className="mb-3 size-5 text-brand-strong" />
              <h2 className="font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-muted">{text}</p>
            </Card>
          ))}
        </div>
      </main>

      <footer className="text-xs text-muted">
        La demo usa un negocio de ejemplo y guarda los cambios solo en tu navegador.
      </footer>
    </div>
  );
}
