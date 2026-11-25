import { Hono } from "hono";
import { requireAuth, requireBusiness, type PanelEnv } from "../../middleware/session";
import { agendaRoutes } from "./agenda";
import { configRoutes } from "./config";
import { customerRoutes } from "./customers";

/**
 * Rutas del panel del negocio. Todas exigen sesión y pertenecer al negocio;
 * cada consulta corre con el negocio activo fijado para RLS (withTenant).
 */
export const panelRoutes = new Hono<PanelEnv>()
  .use(requireAuth, requireBusiness)
  .route("/", agendaRoutes)
  .route("/", configRoutes)
  .route("/", customerRoutes);
