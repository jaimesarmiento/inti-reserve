import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { applyTheme } from "./lib/theme";
import type { AgendaSearch, AgendaView } from "./routes/panel/agenda";
import "./index.css";

applyTheme();

/*
 * Cada pantalla se carga bajo demanda: quien abre la página pública de reservas
 * (el caso más frecuente, desde el celular del cliente) no descarga el panel.
 */

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: lazyRouteComponent(() => import("./routes/home"), "HomePage"),
});

const panelRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/panel",
  component: lazyRouteComponent(() => import("./components/panel/shell"), "PanelLayout"),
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
  routeTree: rootRoute.addChildren([indexRoute, panelRoute.addChildren([...panelChildren]), bookingRoute]),
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
