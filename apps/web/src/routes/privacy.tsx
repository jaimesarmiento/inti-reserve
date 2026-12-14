import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { DEMO_ONLY } from "@/lib/mode";

/** Date of the current version of the policy (shown to readers). */
const UPDATED = "29 de noviembre de 2026";

/**
 * /privacidad: how customers' data is handled, as required by Peru's Personal
 * Data Protection Law (Ley 29733) when collecting it. Each business is the
 * controller of its customers' data; Inti Reserve processes it on its behalf.
 * The copy is user-facing (Spanish) and should be reviewed by a lawyer before
 * the public launch.
 */
export function PrivacyPage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5 py-8 sm:px-8">
      <Link to="/" className="self-start rounded-2xl border border-line bg-surface px-4 py-2.5">
        <Logo />
      </Link>

      <main className="mt-10 flex-1">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Política de privacidad</h1>
        <p className="mt-2 text-sm text-muted">Última actualización: {UPDATED}</p>
        {DEMO_ONLY && (
          <p role="note" className="mt-6 rounded-2xl border border-line bg-soft px-4 py-3 text-sm">
            <strong>Este es un texto de ejemplo.</strong> Estás en una demostración con un negocio ficticio: lo que
            escribas se guarda solo en tu navegador y no se envía a ningún servidor.
          </p>
        )}
        <p className="mt-6 leading-relaxed">
          Cuando reservas en un negocio que usa Inti Reserve, compartes algunos datos para que puedan atenderte. Aquí te
          contamos cuáles son, para qué se usan y cómo puedes decidir sobre ellos, según la Ley N.° 29733 de Protección
          de Datos Personales del Perú y su reglamento.
        </p>

        <div className="mt-8 space-y-8">
          <Section title="Quién es responsable de tus datos">
            <p>
              El <strong>negocio donde reservas</strong> (su nombre aparece en su página de reservas) es el titular de
              los datos de sus clientes y decide cómo usarlos dentro de lo que explica esta política.
            </p>
            <p>
              <strong>Inti Reserve</strong> es la plataforma que el negocio usa para su agenda: trata tus datos por
              encargo del negocio y solo para prestarle ese servicio.
            </p>
          </Section>

          <Section title="Qué datos usamos">
            <ul className="list-disc space-y-1 pl-5">
              <li>Tu nombre y tu número de celular.</li>
              <li>Tus citas: servicio, fecha, profesional, estado y si asististe.</li>
              <li>Si aceptaste recibir recordatorios y avisos, y desde cuándo.</li>
            </ul>
            <p>
              No pedimos tu documento de identidad ni datos de tarjetas. Si un servicio pide adelanto, lo pagas por Yape
              directamente al negocio.
            </p>
          </Section>

          <Section title="Para qué los usamos">
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Gestionar tu cita</strong>: registrarla, confirmarla y avisarte si hay un cambio. Sin esto no se
                puede reservar.
              </li>
              <li>
                <strong>Solo si lo aceptas</strong>: enviarte recordatorios antes de tu cita y avisarte cuando te toque
                volver. Es opcional y puedes dejar de recibirlos cuando quieras.
              </li>
            </ul>
            <p>No vendemos tus datos ni los usamos para publicidad de terceros.</p>
          </Section>

          <Section title="Con quién se comparten">
            <ul className="list-disc space-y-1 pl-5">
              <li>Con el negocio y su equipo, que los necesitan para atenderte.</li>
              <li>
                Con los proveedores de servidores donde funciona Inti Reserve, que pueden estar fuera del Perú. Solo los
                guardan por encargo y con medidas de seguridad.
              </li>
              <li>Con WhatsApp, cuando el negocio te escribe por ese medio.</li>
            </ul>
          </Section>

          <Section title="Cuánto tiempo los guardamos">
            <p>
              Mientras el negocio use Inti Reserve o hasta que pidas que se borren. Al borrarlos, tu nombre y tu celular
              se eliminan; tus visitas pasadas quedan sin ningún dato que te identifique.
            </p>
          </Section>

          <Section title="Tus derechos">
            <p>
              Puedes pedir <strong>acceder</strong> a tus datos, <strong>corregirlos</strong>,{" "}
              <strong>borrarlos</strong> u <strong>oponerte</strong> a que se usen para avisos (derechos ARCO).
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Para dejar de recibir recordatorios y avisos, usa el enlace de tu cita o respóndele al negocio por
                WhatsApp.
              </li>
              <li>
                Para lo demás, escríbele al negocio por el WhatsApp que aparece en su página de reservas: debe
                responderte en los plazos de la ley.
              </li>
            </ul>
            <p>
              Si no te atienden, puedes presentar un reclamo ante la Autoridad Nacional de Protección de Datos
              Personales del Ministerio de Justicia y Derechos Humanos.
            </p>
          </Section>

          <Section title="Cómo los protegemos">
            <p>
              Usamos conexiones cifradas, cada negocio solo ve a sus propios clientes y los enlaces de las citas están
              firmados para que nadie más pueda modificarlas.
            </p>
          </Section>

          <Section title="Cambios a esta política">
            <p>Si la cambiamos, publicaremos aquí la nueva versión con su fecha.</p>
          </Section>
        </div>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 leading-relaxed">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}
