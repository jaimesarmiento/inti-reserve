import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, RouterProvider, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PanelLayout } from "./components/panel/shell";
import { applyTheme } from "./lib/theme";
import { BookingPage } from "./routes/booking";
import { HomePage } from "./routes/home";
import { AgendaPage, type AgendaSearch, type AgendaView } from "./routes/panel/agenda";
import { ClientesPage } from "./routes/panel/clientes";
import { DashboardPage } from "./routes/panel/dashboard";
import { PorVolverPage } from "./routes/panel/por-volver";
import "./index.css";

applyTheme();

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: HomePage });

const panelRoute = createRoute({ getParentRoute: () => rootRoute, path: "/panel", component: PanelLayout });
const dashboardRoute = createRoute({ getParentRoute: () => panelRoute, path: "/", component: DashboardPage });
const VIEWS: AgendaView[] = ["day", "week", "month", "list"];
const agendaRoute = createRoute({
  getParentRoute: () => panelRoute,
  path: "/agenda",
  component: AgendaPage,
  validateSearch: (s: Record<string, unknown>): AgendaSearch => ({
    view: VIEWS.includes(s.view as AgendaView) ? (s.view as AgendaView) : undefined,
    date: typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : undefined,
    staff: typeof s.staff === "string" ? s.staff : undefined,
  }),
});
const clientesRoute = createRoute({ getParentRoute: () => panelRoute, path: "/clientes", component: ClientesPage });
const porVolverRoute = createRoute({ getParentRoute: () => panelRoute, path: "/por-volver", component: PorVolverPage });

const bookingRoute = createRoute({ getParentRoute: () => rootRoute, path: "/$slug", component: BookingPage });

const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute,
    panelRoute.addChildren([dashboardRoute, agendaRoute, clientesRoute, porVolverRoute]),
    bookingRoute,
  ]),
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
