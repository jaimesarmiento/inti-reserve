import { Hono } from "hono";
import { requireAuth, requireBusiness, type PanelEnv } from "../../middleware/session";
import { agendaRoutes } from "./agenda";
import { configRoutes } from "./config";
import { customerRoutes } from "./customers";
import { teamRoutes } from "./team";

/**
 * Business panel routes. All require a session and membership in the business;
 * every query runs with the active business set for RLS (withTenant).
 */
export const panelRoutes = new Hono<PanelEnv>()
  .use(requireAuth, requireBusiness)
  .route("/", agendaRoutes)
  .route("/", configRoutes)
  .route("/", customerRoutes)
  .route("/", teamRoutes);
