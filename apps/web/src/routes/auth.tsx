import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { onboardingSchema, slugSchema, slugify } from "@inti-reserve/shared";
import { CalendarCheck, Check, Eye, EyeOff, Repeat, ShieldCheck, X } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ApiError, ConflictError, accountApi } from "@/lib/api";
import { authClient, authErrorMessage } from "@/lib/auth-client";
import { setDemo } from "@/lib/mode";

/** After sign-in, only return to internal routes (prevents open redirects to other sites). */
export function safeRedirect(target: unknown): string {
  return typeof target === "string" && target.startsWith("/") && !target.startsWith("//") ? target : "/panel";
}

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <Link to="/" className="self-start rounded-2xl border border-line bg-surface px-4 py-2.5">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </main>
      <aside className="m-4 hidden flex-col justify-between rounded-3xl bg-inverse p-10 text-inverse-fg lg:flex">
        <p className="max-w-md text-4xl leading-tight font-semibold tracking-tight">
          Tu agenda llena y tus clientes de vuelta.
        </p>
        <ul className="space-y-4 text-inverse-fg/90">
          {[
            { icon: CalendarCheck, text: "Tus clientes reservan desde un enlace, sin apps ni cuentas." },
            { icon: ShieldCheck, text: "Nunca dos citas en el mismo horario, aunque reserven a la vez." },
            { icon: Repeat, text: "Te avisamos a quién le toca volver para invitarlo por WhatsApp." },
          ].map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-brand dark:text-inverse-fg" aria-hidden />
              {text}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

export function PasswordInput({
  value,
  onChange,
  autoComplete,
  ...aria
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        {...aria}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required
        minLength={8}
        className="pr-11"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={visible}
        className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-hover hover:text-fg"
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-400/10 dark:text-red-300"
    >
      {message}
    </p>
  );
}

// ---------------------------------------------------------------------------

export function LoginPage() {
  const { redirect } = useSearch({ from: "/entrar" });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(undefined);
    const res = await authClient.signIn.email({ email, password });
    setPending(false);
    if (res.error) return setError(authErrorMessage(res.error));
    setDemo(false);
    qc.clear();
    await navigate({ href: safeRedirect(redirect) });
  };

  return (
    <AuthLayout title="Entrar" subtitle="Bienvenido de vuelta. Ingresa para ver tu agenda.">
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
        <Field label="Contraseña">
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
        </Field>
        <p className="-mt-1 text-right text-sm">
          <Link to="/recuperar" className="text-muted underline underline-offset-2 hover:text-fg">
            ¿Olvidaste tu contraseña?
          </Link>
        </p>
        <FormError message={error} />
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? "Entrando…" : "Entrar"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        ¿Aún no tienes cuenta?{" "}
        <Link to="/registro" className="font-medium text-fg underline underline-offset-2">
          Crea tu negocio gratis
        </Link>
      </p>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------------------

export function SignupPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
    setPending(true);
    setError(undefined);
    const res = await authClient.signUp.email({ name: name.trim(), email, password });
    setPending(false);
    if (res.error) return setError(authErrorMessage(res.error));
    setDemo(false);
    qc.clear();
    await navigate({ to: "/alta" });
  };

  return (
    <AuthLayout title="Crea tu cuenta" subtitle="En dos pasos tienes tu página de reservas lista para compartir.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Tu nombre">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required minLength={2} />
        </Field>
        <Field label="Correo">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Field>
        <Field label="Contraseña" hint="Mínimo 8 caracteres.">
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
        </Field>
        <FormError message={error} />
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? "Creando cuenta…" : "Continuar"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        ¿Ya tienes cuenta?{" "}
        <Link to="/entrar" search={{}} className="font-medium text-fg underline underline-offset-2">
          Entra aquí
        </Link>
      </p>
    </AuthLayout>
  );
}

// ---------------------------------------------------------------------------

/** Value updated `ms` after the last change (to avoid a request per keystroke). */
function useDebounced<T>(value: T, ms = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: accountApi.me });
  const [businessName, setBusinessName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [ownerName, setOwnerName] = useState<string>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const owner = ownerName ?? me?.user.name ?? "";
  const effectiveSlug = slugTouched ? slug : slugify(businessName);
  const slugFormat = slugSchema.safeParse(effectiveSlug);
  const debouncedSlug = useDebounced(effectiveSlug);
  const availability = useQuery({
    queryKey: ["slug-availability", debouncedSlug],
    queryFn: () => accountApi.isSlugAvailable(debouncedSlug),
    enabled: slugSchema.safeParse(debouncedSlug).success,
  });
  const slugStatus = !effectiveSlug
    ? undefined
    : !slugFormat.success
      ? { ok: false, text: slugFormat.error.issues[0]!.message }
      : debouncedSlug !== effectiveSlug || availability.isFetching
        ? undefined
        : availability.data === false
          ? { ok: false, text: "Esa dirección ya está en uso" }
          : availability.data
            ? { ok: true, text: "Disponible" }
            : undefined;

  const mutation = useMutation({
    mutationFn: accountApi.onboard,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["me"] });
      qc.removeQueries({ queryKey: ["dashboard"] });
      await navigate({ to: "/panel" });
    },
    onError: (err) => {
      if (err instanceof ConflictError) setErrors({ slug: err.fields.slug ?? err.message });
      else setErrors({ form: err instanceof ApiError ? err.message : "No pudimos crear el negocio." });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = onboardingSchema.safeParse({ businessName, slug: effectiveSlug, ownerName: owner });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data);
  };

  return (
    <AuthLayout title="Tu negocio" subtitle="Así te encontrarán tus clientes. Puedes cambiarlo luego en Ajustes.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nombre del negocio" required error={errors.businessName}>
          <Input
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Ej.: Barbería El Estilo"
            aria-invalid={!!errors.businessName}
            data-autofocus
          />
        </Field>
        <Field
          label="Dirección de tu página"
          required
          error={errors.slug}
          hint={
            slugStatus && (
              <span
                className={
                  slugStatus.ok
                    ? "flex items-center gap-1 text-emerald-700 dark:text-emerald-300"
                    : "flex items-center gap-1 text-red-600 dark:text-red-400"
                }
              >
                {slugStatus.ok ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
                {slugStatus.text}
              </span>
            )
          }
        >
          {(aria) => (
            <div className="flex items-center rounded-xl border border-line bg-surface focus-within:border-primary">
              <span className="truncate pl-3.5 text-sm text-muted" aria-hidden>
                {window.location.host}/
              </span>
              <input
                {...aria}
                value={effectiveSlug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
                aria-invalid={!!errors.slug || slugStatus?.ok === false}
                className="h-11 min-w-0 flex-1 bg-transparent pr-3.5 text-sm outline-none"
              />
            </div>
          )}
        </Field>
        <Field label="Tu nombre" required hint="Así aparecerás en la agenda." error={errors.ownerName}>
          <Input value={owner} onChange={(e) => setOwnerName(e.target.value)} aria-invalid={!!errors.ownerName} />
        </Field>
        <FormError message={errors.form} />
        <Button type="submit" size="lg" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? "Creando…" : "Crear mi negocio"}
        </Button>
      </form>
    </AuthLayout>
  );
}
