import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { CircleAlert, LogIn, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ROLE_LABEL } from "@/components/panel/shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { ApiError, accountApi } from "@/lib/api";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { selectBusiness } from "@/lib/business";
import { formatDateLong } from "@/lib/utils";
import { localDateOf } from "@inti-reserve/shared";
import { AuthLayout, FormError, PasswordInput } from "./auth";

const TZ = "America/Lima";

/**
 * Landing page of an invitation link. Shows who invited whom, then lets the
 * invitee accept with their current session, or create an account and accept
 * in one step. Invalid, used, expired or revoked links explain what happened.
 */
export function InvitationPage() {
  const { token } = useParams({ from: "/invitacion/$token" });
  const preview = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => accountApi.previewInvitation(token),
    retry: false,
  });
  // A 401 here just means "not signed in yet".
  const me = useQuery({ queryKey: ["me"], queryFn: accountApi.me, retry: false });

  if (preview.isPending) {
    return (
      <AuthLayout title="Invitación" subtitle="Cargando la invitación…">
        <p className="sr-only" role="status">
          Cargando
        </p>
      </AuthLayout>
    );
  }

  if (preview.isError) {
    const err = preview.error;
    const gone = err instanceof ApiError && err.status === 410;
    return (
      <AuthLayout
        title={gone ? "Invitación no disponible" : "Enlace no válido"}
        subtitle={
          gone ? err.message : "Revisa que hayas copiado el enlace completo, o pide al negocio que te envíe uno nuevo."
        }
      >
        <Card className="flex items-start gap-3 p-4 text-sm">
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden />
          <p>Las invitaciones sirven una sola vez y vencen a los pocos días, por seguridad.</p>
        </Card>
      </AuthLayout>
    );
  }

  const inv = preview.data;
  const expires = formatDateLong(localDateOf(Date.parse(inv.expiresAt), TZ), TZ).toLowerCase();

  return (
    <AuthLayout
      title={`Únete a ${inv.businessName}`}
      subtitle={`${inv.staffName}, te invitaron a su equipo como ${ROLE_LABEL[inv.role].toLowerCase()}. La invitación vence el ${expires}.`}
    >
      {me.data ? (
        <AcceptAsCurrentUser token={token} name={me.data.user.name} email={me.data.user.email} />
      ) : (
        <SignUpAndAccept token={token} suggestedName={inv.staffName} />
      )}
    </AuthLayout>
  );
}

function useAccept(token: string) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => accountApi.acceptInvitation(token),
    onSuccess: async (business) => {
      // Open the panel on the business that just invited them.
      selectBusiness(business.id);
      qc.clear();
      await navigate({ to: "/panel" });
    },
  });
}

function AcceptAsCurrentUser({ token, name, email }: { token: string; name: string; email: string }) {
  const accept = useAccept(token);
  const qc = useQueryClient();

  return (
    <div className="space-y-4">
      <Card className="p-4 text-sm">
        Entraste como <strong>{name}</strong> ({email}).
      </Card>
      <FormError
        message={
          accept.error instanceof ApiError ? accept.error.message : accept.error ? "No se pudo aceptar." : undefined
        }
      />
      <Button size="lg" className="w-full" onClick={() => accept.mutate()} disabled={accept.isPending} data-autofocus>
        {accept.isPending ? "Uniéndote…" : "Aceptar invitación"}
      </Button>
      <button
        type="button"
        className="w-full text-center text-sm text-muted underline underline-offset-2 hover:text-fg"
        onClick={async () => {
          await authClient.signOut();
          qc.removeQueries({ queryKey: ["me"] });
        }}
      >
        ¿No eres tú? Cierra sesión
      </button>
    </div>
  );
}

function SignUpAndAccept({ token, suggestedName }: { token: string; suggestedName: string }) {
  const accept = useAccept(token);
  const [name, setName] = useState(suggestedName);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  // If the account was created but accepting failed, a retry only accepts.
  const [signedUp, setSignedUp] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (signedUp) return accept.mutate();
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    setPending(true);
    setError(undefined);
    const res = await authClient.signUp.email({ name: name.trim(), email, password });
    setPending(false);
    if (res.error) return setError(authErrorMessage(res.error));
    setSignedUp(true);
    accept.mutate();
  };

  const acceptError =
    accept.error instanceof ApiError ? accept.error.message : accept.error ? "No se pudo aceptar." : undefined;

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <UserPlus className="size-5 text-muted" aria-hidden /> Crea tu cuenta
        </h2>
        <Field label="Tu nombre">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} />
        </Field>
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
        <Field label="Contraseña" hint="Mínimo 8 caracteres.">
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <FormError message={error ?? acceptError} />
        <Button type="submit" size="lg" className="w-full" disabled={pending || accept.isPending}>
          {pending || accept.isPending ? "Creando tu cuenta…" : signedUp ? "Reintentar" : "Crear cuenta y unirme"}
        </Button>
      </form>
      <p className="text-center text-sm text-muted">
        ¿Ya tienes cuenta?{" "}
        <Link
          to="/entrar"
          search={{ redirect: `/invitacion/${token}` }}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <LogIn /> Entra para aceptar
        </Link>
      </p>
    </div>
  );
}
