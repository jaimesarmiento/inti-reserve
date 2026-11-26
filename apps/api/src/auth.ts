import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "./db/client";
import * as schema from "./db/schema";

import { RESET_PASSWORD_TTL_MINUTES, passwordResetEmail } from "./lib/emails";
import { sendEmail } from "./lib/mailer";
import { webOrigins } from "./lib/origins";

/**
 * Reset link on the web app, for the origin the request came from when it is
 * trusted. The token travels in the fragment (#), which browsers never send to
 * servers or leak in the Referer header.
 */
function resetPasswordUrl(token: string, request?: Request) {
  const origin = request?.headers.get("origin");
  const base = origin && webOrigins.includes(origin) ? origin : webOrigins[0];
  return `${base}/nueva-clave#token=${encodeURIComponent(token)}`;
}

/**
 * Panel authentication with Better Auth: email and password accounts,
 * sessions in Postgres and an httpOnly cookie.
 *
 * Better Auth only knows who the user is. Which business they belong to, and
 * with which role, is decided by our `staff` table (user_id column): see
 * `middleware/session.ts`.
 */
export const auth = betterAuth({
  appName: "Inti Reserve",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  basePath: "/api/auth",
  // Development and tests use a fixed secret; production must define its own.
  secret: process.env.BETTER_AUTH_SECRET ?? "dev-secret-solo-para-desarrollo-local-0000",
  trustedOrigins: webOrigins,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: RESET_PASSWORD_TTL_MINUTES * 60,
    // A new password signs out every device, in case someone else had access.
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, token }, request) => {
      // Not awaited: answering at the same speed whether or not the email
      // exists keeps accounts from being discovered by timing.
      void sendEmail(
        passwordResetEmail({ to: user.email, name: user.name, url: resetPasswordUrl(token, request) }),
      ).catch((err: unknown) => console.error("[mail] password reset email failed", err));
    },
  },
  // Reset tokens are stored hashed, like invitation tokens.
  verification: { storeIdentifier: "hashed" },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh the session once a day
  },
  advanced: {
    cookiePrefix: "inti",
    useSecureCookies: process.env.NODE_ENV === "production",
  },
  // Rate limit on auth routes (brute force). Also active in development;
  // only disabled in tests, which register several accounts in a row.
  rateLimit: { enabled: process.env.NODE_ENV !== "test", window: 60, max: 30 },
  telemetry: { enabled: false },
});

export type AuthSession = typeof auth.$Infer.Session;
