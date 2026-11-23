import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { publicRoutes } from "./routes/public";

export const app = new Hono()
  .use(logger())
  .use(secureHeaders())
  .use("/api/*", cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173" }))
  .get("/api/health", (c) => c.json({ ok: true, service: "inti-reserve-api" }))
  .route("/api/public", publicRoutes);

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Error interno" }, 500);
});

export type AppType = typeof app;
