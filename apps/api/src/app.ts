import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { auth } from "./auth";
import { pgErrorCode } from "./db/client";
import { accountRoutes } from "./routes/account";
import { manageRoutes } from "./routes/manage";
import { invitationRoutes } from "./routes/invitations";
import { panelRoutes } from "./routes/panel";
import { publicRoutes } from "./routes/public";

import { lastEmailTo, mailTransport } from "./lib/mailer";
import { webOrigins } from "./lib/origins";

export const app = new Hono();

if (process.env.NODE_ENV !== "test") app.use(logger());

app
  .use(secureHeaders())
  // credentials: the session travels in an httpOnly cookie.
  .use("/api/*", cors({ origin: webOrigins, credentials: true }))
  .get("/api/health", (c) => c.json({ ok: true, service: "inti-reserve-api" }))
  .on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw))
  .route("/api/public", publicRoutes)
  .route("/api/account", accountRoutes)
  .route("/api/invitations", invitationRoutes)
  .route("/api/bookings", manageRoutes)
  .route("/api/panel", panelRoutes);

// Only with the in-memory mail transport (tests and e2e), never in production:
// lets the e2e tests open the links the API emailed.
if (mailTransport === "memory" && process.env.NODE_ENV !== "production") {
  app.get("/api/dev/emails/latest", (c) => {
    const email = lastEmailTo(c.req.query("to") ?? "");
    return email ? c.json(email) : c.json({ error: "No hay correos para esa dirección" }, 404);
  });
}

app.notFound((c) => c.json({ error: "Ruta no encontrada" }, 404));

app.onError((err, c) => {
  // Data errors that reach Postgres are client errors, not server errors.
  const code = pgErrorCode(err);
  if (code === "22P02") return c.json({ error: "Identificador inválido" }, 400);
  if (code === "23503") return c.json({ error: "Referencia a un registro que no existe" }, 400);
  console.error(err);
  return c.json({ error: "Error interno" }, 500);
});

export type AppType = typeof app;
