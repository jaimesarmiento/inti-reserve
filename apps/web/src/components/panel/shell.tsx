import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import type { StaffRole } from "@inti-reserve/shared";
import { useState } from "react";
import {
  CalendarDays,
  ChevronRight,
  Menu,
  ExternalLink,
  LayoutGrid,
  LogOut,
  Moon,
  Palette,
  Repeat,
  RotateCcw,
  Scissors,
  Settings,
  Sun,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/field";
import { api, resetDemoData } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { selectBusiness } from "@/lib/business";
import { DEMO_ONLY, isDemo, setDemo } from "@/lib/mode";
import { setPalette, setThemeMode, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { PanelProvider, useAccount, useMembership, usePanelData, useRole } from "./panel-context";

type NavTo =
  | "/panel"
  | "/panel/agenda"
  | "/panel/clientes"
  | "/panel/por-volver"
  | "/panel/servicios"
  | "/panel/equipo"
  | "/panel/ajustes";

interface NavItem {
  to: NavTo;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  badge?: "rebook";
}

const NAV: NavItem[] = [
  { to: "/panel", label: "Inicio", icon: LayoutGrid, exact: true },
  { to: "/panel/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/panel/clientes", label: "Clientes", icon: Users },
  { to: "/panel/por-volver", label: "Por volver", icon: Repeat, badge: "rebook" },
];

const CONFIG: NavItem[] = [
  { to: "/panel/servicios", label: "Servicios", icon: Scissors },
  { to: "/panel/equipo", label: "Equipo y horarios", icon: UsersRound },
  { to: "/panel/ajustes", label: "Ajustes", icon: Settings },
];

const navLinkClass =
  "flex h-11 items-center gap-3 rounded-xl px-3 text-[0.95rem] font-medium text-muted transition hover:bg-hover hover:text-fg data-[status=active]:bg-primary data-[status=active]:text-primary-fg";

export function PanelLayout() {
  return (
    <PanelProvider>
      <div className="page-glow min-h-dvh lg:flex">
        <Sidebar />
        <div className="min-w-0 flex-1">
          {isDemo() && <DemoBanner />}
          <TopBar />
          <main className="mx-auto w-full max-w-[90rem] px-4 pt-2 pb-28 sm:px-6 lg:px-10 lg:pb-12">
            <Outlet />
          </main>
        </div>
        <BottomNav />
      </div>
    </PanelProvider>
  );
}

function useRebookCount() {
  return useQuery({ queryKey: ["rebook"], queryFn: () => api.getRebookSuggestions(7) }).data?.length ?? 0;
}

function Sidebar() {
  const { data } = usePanelData();
  const { data: account } = useAccount();
  const role = useRole();
  const rebook = useRebookCount();

  return (
    <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col gap-6 overflow-y-auto border-r border-line bg-surface/70 p-5 backdrop-blur lg:flex">
      <Link to="/" className="flex items-center rounded-2xl border border-line bg-surface px-4 py-3">
        <Logo />
      </Link>

      <div className="rounded-2xl bg-soft px-4 py-3">
        <p className="text-xs text-muted">Negocio</p>
        <p className="truncate font-semibold">{data?.business.name ?? "…"}</p>
        {account && (
          <p className="mt-1 truncate text-xs text-muted" title={account.user.email}>
            {account.user.name} · {ROLE_LABEL[role]}
          </p>
        )}
        <BusinessSwitcher className="mt-3" />
      </div>

      <nav className="space-y-1">
        <p className="px-3 pb-2 text-xs font-medium tracking-wider text-subtle uppercase">Día a día</p>
        {NAV.map((item) => (
          <Link key={item.to} to={item.to} activeOptions={{ exact: item.exact }} className={navLinkClass}>
            <item.icon className="size-5" />
            <span className="flex-1">{item.label}</span>
            {item.badge === "rebook" && rebook > 0 && (
              <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-[oklch(0.22_0.03_262)]">
                {rebook}
              </span>
            )}
          </Link>
        ))}
      </nav>

      <nav className="space-y-1">
        <p className="px-3 pb-2 text-xs font-medium tracking-wider text-subtle uppercase">Configuración</p>
        {CONFIG.map((item) => (
          <Link key={item.to} to={item.to} className={navLinkClass}>
            <item.icon className="size-5" />
            <span className="flex-1">{item.label}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-auto space-y-1 border-t border-line pt-4">
        {data && (
          <Link
            to="/$slug"
            params={{ slug: data.business.slug }}
            target="_blank"
            className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-hover hover:text-fg"
          >
            <ExternalLink className="size-4" /> Página de reservas
          </Link>
        )}
        <SessionActions itemClass="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-muted hover:bg-hover hover:text-fg [&_svg]:size-4" />
      </div>
    </aside>
  );
}

function TopBar() {
  const { data } = usePanelData();
  const { mode, palette } = useTheme();
  const { data: account } = useAccount();
  const who = account?.user.name ?? data?.staff.find((s) => s.role === "owner")?.name;

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 bg-bg/80 px-4 py-3 backdrop-blur sm:px-6 lg:static lg:bg-transparent lg:px-10 lg:py-5 lg:backdrop-blur-none">
      <Link to="/panel" className="flex min-w-0 items-center gap-2 lg:hidden">
        <Logo iconOnly />
        <span className="truncate font-semibold">{data?.business.name}</span>
      </Link>
      <div className="hidden lg:block" />
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          title={palette === "inti" ? "Probar paleta verde azulado" : "Volver a tinta + ámbar"}
          aria-label="Cambiar paleta de colores"
          onClick={() => setPalette(palette === "inti" ? "teal" : "inti")}
        >
          <Palette />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={mode === "dark" ? "Usar modo claro" : "Usar modo oscuro"}
          onClick={() => setThemeMode(mode === "dark" ? "light" : "dark")}
        >
          {mode === "dark" ? <Sun /> : <Moon />}
        </Button>
        {who && <Avatar name={who} className="ml-1 bg-inverse text-inverse-fg" />}
      </div>
    </header>
  );
}

function BottomNav() {
  const rebook = useRebookCount();
  const { data } = usePanelData();
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const inConfig = CONFIG.some((c) => pathname.startsWith(c.to));

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      {NAV.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          activeOptions={{ exact: item.exact }}
          className={cn(
            "group relative flex flex-col items-center gap-1 py-2.5 text-[0.7rem] font-medium text-subtle",
            "data-[status=active]:text-fg",
          )}
        >
          <span className="grid h-7 w-12 place-items-center rounded-full transition group-data-[status=active]:bg-accent group-data-[status=active]:text-accent-fg">
            <item.icon className="size-5" />
          </span>
          {item.label}
          {item.badge === "rebook" && rebook > 0 && (
            <span className="absolute top-1.5 right-[calc(50%-1.6rem)] grid size-4 place-items-center rounded-full bg-brand text-[0.6rem] font-bold text-[oklch(0.22_0.03_262)]">
              {rebook}
            </span>
          )}
        </Link>
      ))}
      <button
        onClick={() => setMoreOpen(true)}
        className={cn(
          "flex flex-col items-center gap-1 py-2.5 text-[0.7rem] font-medium",
          inConfig ? "text-fg" : "text-subtle",
        )}
      >
        <span className={cn("grid h-7 w-12 place-items-center rounded-full", inConfig && "bg-accent text-accent-fg")}>
          <Menu className="size-5" />
        </span>
        Más
      </button>

      <Dialog open={moreOpen} onClose={() => setMoreOpen(false)} side="right" title="Más opciones">
        <BusinessSwitcher className="mb-4" />
        <nav className="space-y-1">
          {CONFIG.map((item) => (
            <Link key={item.to} to={item.to} className={navLinkClass} onClick={() => setMoreOpen(false)}>
              <item.icon className="size-5" />
              <span className="flex-1">{item.label}</span>
              <ChevronRight className="size-4 opacity-50" />
            </Link>
          ))}
          <div className="my-3 border-t border-line" />
          {data && (
            <Link to="/$slug" params={{ slug: data.business.slug }} target="_blank" className={navLinkClass}>
              <ExternalLink className="size-5" /> <span className="flex-1">Página de reservas</span>
            </Link>
          )}
          <SessionActions itemClass={cn(navLinkClass, "w-full [&_svg]:size-5")} onDone={() => setMoreOpen(false)} />
        </nav>
      </Dialog>
    </nav>
  );
}

export const ROLE_LABEL: Record<StaffRole, string> = { owner: "Dueño", admin: "Administrador", staff: "Profesional" };

/**
 * Shown only when the account belongs to several businesses (its own plus one
 * it was invited to, for example). Switching clears cached data so nothing from
 * the previous business is shown.
 */
function BusinessSwitcher({ className }: { className?: string }) {
  const { data: account } = useAccount();
  const membership = useMembership();
  const qc = useQueryClient();
  const navigate = useNavigate();
  if (isDemo() || !account || account.businesses.length < 2) return null;
  return (
    <div className={className}>
      <Select
        aria-label="Cambiar de negocio"
        value={membership?.id}
        onChange={(e) => {
          selectBusiness(e.target.value);
          qc.clear();
          void navigate({ to: "/panel" });
        }}
        className="h-9 text-sm"
      >
        {account.businesses.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name} · {ROLE_LABEL[b.role]}
          </option>
        ))}
      </Select>
    </div>
  );
}

/** Sign out (real account) or reset / leave the demo. */
function SessionActions({ itemClass, onDone }: { itemClass: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();

  if (isDemo()) {
    return (
      <>
        <button
          className={itemClass}
          onClick={() => {
            resetDemoData();
            void qc.invalidateQueries();
            onDone?.();
          }}
        >
          <RotateCcw /> <span className="flex-1 text-left">Reiniciar datos demo</span>
        </button>
        {/* The demo-only build has nothing else to go to. */}
        {!DEMO_ONLY && (
          <button
            className={itemClass}
            onClick={() => {
              setDemo(false);
              qc.clear();
              onDone?.();
              void navigate({ to: "/" });
            }}
          >
            <LogOut /> <span className="flex-1 text-left">Salir del demo</span>
          </button>
        )}
      </>
    );
  }

  return (
    <button
      className={itemClass}
      onClick={async () => {
        await authClient.signOut();
        qc.clear();
        onDone?.();
        await navigate({ to: "/entrar", search: {} });
      }}
    >
      <LogOut /> <span className="flex-1 text-left">Cerrar sesión</span>
    </button>
  );
}

/** Persistent demo notice, so nobody mistakes sample data for their own. */
function DemoBanner() {
  return (
    <div
      role="note"
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-inverse px-4 py-2 text-center text-sm text-inverse-fg"
    >
      <span>Estás viendo un negocio de ejemplo. Los cambios se guardan solo en este navegador.</span>
      {!DEMO_ONLY && (
        <Link to="/registro" className="font-semibold text-brand underline underline-offset-2 dark:text-inverse-fg">
          Crear mi negocio
        </Link>
      )}
    </div>
  );
}

/** Notice for users who can view settings but not change them (staff role). */
export function ReadOnlyNote() {
  return (
    <p role="note" className="rounded-2xl border border-line bg-soft px-4 py-3 text-sm text-muted">
      Solo el dueño o un administrador puede hacer cambios aquí. Tú puedes consultar la información.
    </p>
  );
}

/** Page header: large title, subtitle and actions. */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between lg:mb-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1.5 text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
