import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "./db/client";
import * as schema from "./db/schema";

const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";

/**
 * Autenticación del panel con Better Auth: cuentas con correo y contraseña,
 * sesiones en Postgres y cookie httpOnly.
 *
 * Better Auth solo sabe quién es el usuario. A qué negocio pertenece y con
 * qué rol lo decide nuestra tabla `staff` (columna user_id): ver
 * `middleware/session.ts`.
 */
export const auth = betterAuth({
  appName: "Inti Reserve",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  basePath: "/api/auth",
  // En desarrollo y tests se usa un secreto fijo; en producción es obligatorio definirlo.
  secret: process.env.BETTER_AUTH_SECRET ?? "dev-secret-solo-para-desarrollo-local-0000",
  trustedOrigins: [webOrigin],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 días
    updateAge: 60 * 60 * 24, // renueva la sesión una vez al día
  },
  advanced: {
    cookiePrefix: "inti",
    useSecureCookies: process.env.NODE_ENV === "production",
  },
  // Límite de intentos en las rutas de autenticación (fuerza bruta). Activo también en desarrollo;
  // solo se apaga en los tests, que registran varias cuentas seguidas.
  rateLimit: { enabled: process.env.NODE_ENV !== "test", window: 60, max: 30 },
  telemetry: { enabled: false },
});

export type AuthSession = typeof auth.$Infer.Session;
