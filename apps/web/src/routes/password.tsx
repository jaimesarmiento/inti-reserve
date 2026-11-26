import { Link } from "@tanstack/react-router";
import { CircleAlert, KeyRound, MailCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { AuthLayout, FormError, PasswordInput } from "./auth";

/** Minutes a reset link stays valid (matches the API's RESET_PASSWORD_TTL_MINUTES). */
const RESET_LINK_MINUTES = 60;

/**
 * /recuperar: asks for the account's email and sends a reset link. The answer
 * is the same whether or not the account exists, so it reveals nothing.
 */
export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(undefined);
    const res = await authClient.requestPasswordReset({ email: email.trim() });
    setPending(false);
    if (res.error) return setError(authErrorMessage(res.error));
    setSentTo(email.trim());
  };

  if (sentTo) {
    return (
      <AuthLayout title="Revisa tu correo" subtitle="Te enviamos un enlace para crear una nueva contraseña.">
        <div className="space-y-4">
          <Card role="status" className="flex items-start gap-3 p-4 text-sm">
            <MailCheck className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <p>
              Si existe una cuenta con <strong className="break-all">{sentTo}</strong>, en unos minutos te llegará el
              enlace. Vence en {RESET_LINK_MINUTES} minutos. Si no lo ves, revisa la carpeta de spam.
            </p>
          </Card>
          <Button variant="outline" size="lg" className="w-full" onClick={() => setSentTo(undefined)}>
            Usar otro correo
          </Button>
          <Link to="/entrar" className={buttonVariants({ variant: "ghost", size: "lg", className: "w-full" })}>
            Volver a entrar
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Recupera tu acceso"
      subtitle="Escribe el correo de tu cuenta y te enviaremos un enlace para crear una nueva contraseña."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Correo">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
            data-autofocus
          />
        </Field>
        <FormError message={error} />
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? "Enviando…" : "Enviar enlace"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        ¿La recordaste?{" "}
        <Link to="/entrar" className="font-medium text-fg underline underline-offset-2">
          Entra
        </Link>
      </p>
    </AuthLayout>
  );
}

/** Reads the token from the link's fragment (#token=…). */
export function tokenFromHash(hash: string): string | undefined {
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return token || undefined;
}

/**
 * /nueva-clave#token=…: sets a new password with the emailed token. The token
 * is read once and removed from the address bar (and so from the history).
 */
export function ResetPasswordPage() {
  const [token] = useState(() => tokenFromHash(window.location.hash));
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [expired, setExpired] = useState(false);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, []);

  if (!token || expired) {
    return (
      <AuthLayout
        title={token ? "El enlace ya no sirve" : "Enlace no válido"}
        subtitle={
          token
            ? `Venció o ya se usó. Los enlaces duran ${RESET_LINK_MINUTES} minutos y sirven una sola vez.`
            : "Abre el enlace completo que te enviamos por correo, o pide uno nuevo."
        }
      >
        <div className="space-y-4">
          <Card className="flex items-start gap-3 p-4 text-sm">
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
            <p>Por seguridad, tu contraseña no cambió.</p>
          </Card>
          <Link to="/recuperar" className={buttonVariants({ size: "lg", className: "w-full" })}>
            Pedir un enlace nuevo
          </Link>
        </div>
      </AuthLayout>
    );
  }

  if (done) {
    return (
      <AuthLayout title="Contraseña actualizada" subtitle="Ya puedes entrar con tu nueva contraseña.">
        <div className="space-y-4">
          <Card role="status" className="flex items-start gap-3 p-4 text-sm">
            <KeyRound className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <p>Por seguridad, cerramos tu sesión en todos los dispositivos.</p>
          </Card>
          <Link to="/entrar" className={buttonVariants({ size: "lg", className: "w-full" })}>
            Entrar
          </Link>
        </div>
      </AuthLayout>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    setPending(true);
    setError(undefined);
    const res = await authClient.resetPassword({ newPassword: password, token });
    setPending(false);
    if (res.error?.code === "INVALID_TOKEN") return setExpired(true);
    if (res.error) return setError(authErrorMessage(res.error));
    setDone(true);
  };

  return (
    <AuthLayout title="Crea una nueva contraseña" subtitle="Elige una que no uses en otros sitios.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nueva contraseña" hint="Mínimo 8 caracteres.">
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <FormError message={error} />
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? "Guardando…" : "Guardar contraseña"}
        </Button>
      </form>
    </AuthLayout>
  );
}
