import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, RouterProvider, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BookingPage } from "./routes/booking";
import { HomePage } from "./routes/home";
import { PanelPage } from "./routes/panel";
import "./index.css";

const rootRoute = createRootRoute({ component: () => <Outlet /> });

const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: HomePage });
const panelRoute = createRoute({ getParentRoute: () => rootRoute, path: "/panel", component: PanelPage });
export const bookingRoute = createRoute({ getParentRoute: () => rootRoute, path: "/$slug", component: BookingPage });

const router = createRouter({ routeTree: rootRoute.addChildren([indexRoute, panelRoute, bookingRoute]) });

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
