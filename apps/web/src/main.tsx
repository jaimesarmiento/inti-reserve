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
// Direct import (not from lib/api) so the public page loads neither the demo nor the panel.
import { accountApi } from "./lib/api/real";
import { ApiError, UnauthorizedError } from "./lib/api/types";
import { DEMO_ONLY, isDemo, setDemo } from "./lib/mode";
import { applyTheme } from "./lib/theme";
import type { AgendaSearch, AgendaView } from "./routes/panel/agenda";
import "./index.css";

applyTheme();

/*
 * Every screen is lazy-loaded: whoever opens the public booking page (the most
 * common case, on a customer's phone) never downloads the panel.
 */

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // 4xx errors (no session, forbidden, not found) do not improve with retries.
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
    },
  },
});

interface RouterContext {
  queryClient: QueryClient;
}

/**
 * Requires an account with a business. No session → /entrar (then back here);
 * session but no business → /alta. The demo mode has no account.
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

/**
 * Screens that need a real account. The demo-only build has no backend, so it
 * shows a notice there instead (and never downloads those screens).
 */
const DemoOnlyScreen = lazyRouteComponent(() => import("./routes/demo-only"), "DemoOnlyPage");
const accountScreen = <C,>(real: C): C => (DEMO_ONLY ? (DemoOnlyScreen as C) : real);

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

// ---- Account: login, sign-up, onboarding and demo ----

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/entrar",
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof s.redirect === "string" ? s.redirect : undefined,
  }),
  component: accountScreen(lazyRouteComponent(() => import("./routes/auth"), "LoginPage")),
});

const signupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/registro",
  component: accountScreen(lazyRouteComponent(() => import("./routes/auth"), "SignupPage")),
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/recuperar",
  component: accountScreen(lazyRouteComponent(() => import("./routes/password"), "ForgotPasswordPage")),
});

/** The token arrives in the fragment (#token=…), never in the path or query. */
const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/nueva-clave",
  component: accountScreen(lazyRouteComponent(() => import("./routes/password"), "ResetPasswordPage")),
});

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/alta",
  beforeLoad: async ({ context, location }) => {
    if (DEMO_ONLY) return;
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
  component: accountScreen(lazyRouteComponent(() => import("./routes/auth"), "OnboardingPage")),
});

/** /demo turns on the simulated data and opens the panel, without an account. */
const demoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/demo",
  beforeLoad: ({ context }) => {
    setDemo(true);
    context.queryClient.clear();
    throw redirect({ to: "/panel" });
  },
});

/** Invitation link: always uses the real API (the demo has no accounts). */
const invitationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invitacion/$token",
  beforeLoad: ({ context }) => {
    if (isDemo()) {
      setDemo(false);
      context.queryClient.clear();
    }
  },
  component: accountScreen(lazyRouteComponent(() => import("./routes/invitation"), "InvitationPage")),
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
    component: lazyRouteComponent(() => import("./routes/panel/customers"), "CustomersPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/por-volver",
    component: lazyRouteComponent(() => import("./routes/panel/rebook"), "RebookPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/servicios",
    component: lazyRouteComponent(() => import("./routes/panel/services"), "ServicesPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/equipo",
    component: lazyRouteComponent(() => import("./routes/panel/team"), "TeamPage"),
  }),
  createRoute({
    getParentRoute: () => panelRoute,
    path: "/ajustes",
    component: lazyRouteComponent(() => import("./routes/panel/settings"), "SettingsPage"),
  }),
] as const;

/** A customer manages their own booking. Demo links ("demo-…") open the demo data. */
const manageBookingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/cita/$code",
  beforeLoad: ({ params, context }) => {
    const demo = params.code.startsWith("demo-");
    if (demo !== isDemo()) {
      setDemo(demo);
      context.queryClient.clear();
    }
  },
  component: lazyRouteComponent(() => import("./routes/manage-booking"), "ManageBookingPage"),
});

const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/privacidad",
  component: lazyRouteComponent(() => import("./routes/privacy"), "PrivacyPage"),
});

const bookingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/$slug",
  component: lazyRouteComponent(() => import("./routes/booking"), "BookingPage"),
});

const router = createRouter({
  routeTree: rootRoute.addChildren([
    indexRoute,
    loginRoute,
    signupRoute,
    forgotPasswordRoute,
    resetPasswordRoute,
    onboardingRoute,
    demoRoute,
    invitationRoute,
    manageBookingRoute,
    privacyRoute,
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
