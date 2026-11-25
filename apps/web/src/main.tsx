import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  isRedirect,
  lazyRouteComponent,
  redirect,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Import directo (no desde lib/api): así la página pública no carga la demo ni el panel.
import { accountApi } from "./lib/api/real";
import { ApiError, UnauthorizedError } from "./lib/api/types";
import { isDemo, setDemo } from "./lib/mode";
import { applyTheme } from "./lib/theme";
import type { AgendaSearch, AgendaView } from "./routes/panel/agenda";
import "./index.css";

applyTheme();

/*
 * Cada pantalla se carga bajo demanda: quien abre la página pública de reservas
 * (el caso más frecuente, desde el celular del cliente) no descarga el panel.
 */

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Los errores 4xx (sin sesión, sin permiso, no existe) no mejoran reintentando.
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
    },
  },
});

interface RouterContext {
  queryClient: QueryClient;
}

/**
 * Exige una cuenta con negocio. Sin sesión → /entrar (y luego vuelve aquí);
 * con sesión pero sin negocio → /alta. En el modo demo no hay cuenta.
 */
async function requireBusinessAccount(queryClient: QueryClient, href: string) {
  try {
    const me = await queryClient.ensureQueryData({ queryKey: ["me"], queryFn: accountApi.me });
    if (me.businesses.length === 0) throw redirect({ to: "/alta" });
  } catch (err) {
    if (isRedirect(err)) throw err;
    if (err instanceof UnauthorizedError) throw redirect({ to: "/entrar", search: { redirect: href } });
    throw err;
  }
}

const rootRoute = createRootRouteWithContext<RouterContext>()({ component: () => <Outlet /> });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: lazyRouteComponent(() => import("./routes/home"), "HomePage"),
});

const panelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/panel",
  beforeLoad: ({ context, location }) =>
    isDemo() ? undefined : requireBusinessAccount(context.queryClient, location.href),
  component: lazyRouteComponent(() => import("./components/panel/shell"), "PanelLayout"),
});

// ---- Cuenta: entrar, registro, alta del negocio y demo ----

const entrarRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entrar",
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof s.redirect === "string" ? s.redirect : undefined,
  }),
  component: lazyRouteComponent(() => import("./routes/auth"), "EntrarPage"),
});

const registroRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/registro",
  component: lazyRouteComponent(() => import("./routes/auth"), "RegistroPage"),
});

const altaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/alta",
  beforeLoad: async ({ context, location }) => {
    setDemo(false);
    try {
      const me = await context.queryClient.ensureQueryData({ queryKey: ["me"], queryFn: accountApi.me });
      if (me.businesses.length > 0) throw redirect({ to: "/panel" });
    } catch (err) {
      if (isRedirect(err)) throw err;
      if (err instanceof UnauthorizedError) throw redirect({ to: "/entrar", search: { redirect: location.href } });
      throw err;
    }
  },
  component: lazyRouteComponent(() => import("./routes/auth"), "AltaPage"),
});

/** /demo activa los datos simulados y abre el panel, sin cuenta. */
const demoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/demo",
  beforeLoad: ({ context }) => {
    setDemo(true);
    context.queryClient.clear();
    throw redirect({ to: "/panel" });
  },
});

const VIEWS: AgendaView[] = ["day", "week", "month", "list"];

const panelChildren = [
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/",
    component: lazyRouteComponent(() => import("./routes/panel/dashboard"), "DashboardPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/agenda",
    component: lazyRouteComponent(() => import("./routes/panel/agenda"), "AgendaPage"),
    validateSearch: (s: Record<string, unknown>): AgendaSearch => ({
      view: VIEWS.includes(s.view as AgendaView) ? (s.view as AgendaView) : undefined,
      date: typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : undefined,
      staff: typeof s.staff === "string" ? s.staff : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/clientes",
    component: lazyRouteComponent(() => import("./routes/panel/clientes"), "ClientesPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/por-volver",
    component: lazyRouteComponent(() => import("./routes/panel/por-volver"), "PorVolverPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/servicios",
    component: lazyRouteComponent(() => import("./routes/panel/servicios"), "ServiciosPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/equipo",
    component: lazyRouteComponent(() => import("./routes/panel/equipo"), "EquipoPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/ajustes",
    component: lazyRouteComponent(() => import("./routes/panel/ajustes"), "AjustesPage"),
  }),
] as const;

const bookingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/$slug",
  component: lazyRouteComponent(() => import("./routes/booking"), "BookingPage"),
});

const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute,
    entrarRoute,
    registroRoute,
    altaRoute,
    demoRoute,
    panelRoute.addChildren([...panelChildren]),
    bookingRoute,
  ]),
  context: { queryClient },
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
