import { like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "./db/client";
import { user, verification } from "./db/schema";
import { lastEmailTo } from "./lib/mailer";
import { webOrigins } from "./lib/origins";
import { RUN, anonymous, signUp } from "./test/http";

/**
 * Password reset through Better Auth, with the in-memory mail transport.
 * Skipped without DATABASE_URL.
 */
describe.skipIf(!process.env.DATABASE_URL)("password reset", () => {
  const OLD_PASSWORD = "clave-de-prueba-123";
  const NEW_PASSWORD = "clave-nueva-456";

  afterAll(async () => {
    await db.delete(user).where(like(user.email, `%-${RUN}@inti-reserve.test`));
  });

  const requestReset = (email: string) =>
    anonymous().json<{ status: boolean }>("POST", "/api/auth/request-password-reset", { email });

  const signIn = (email: string, password: string) =>
    anonymous().request("POST", "/api/auth/sign-in/email", { email, password });

  /** Token from the last reset email sent to that address. */
  function tokenFromEmail(email: string) {
    const sent = lastEmailTo(email);
    expect(sent).toBeDefined();
    const match = /\/nueva-clave#token=([^\s"&]+)/.exec(sent!.text);
    expect(match).not.toBeNull();
    return decodeURIComponent(match![1]!);
  }

  it("emails a link to the web app with the token in the fragment", async () => {
    const account = await signUp("reset-link");
    const res = await requestReset(account.email);

    expect(res.status).toBe(200);
    const sent = lastEmailTo(account.email)!;
    expect(sent.subject).toBe("Cambia tu contraseña de Inti Reserve");
    expect(sent.text).toContain(`${webOrigins[0]}/nueva-clave#token=`);
    expect(sent.html).toContain('lang="es"');
  });

  it("stores the reset token hashed, never in plain text", async () => {
    const account = await signUp("reset-hash");
    await requestReset(account.email);
    const token = tokenFromEmail(account.email);

    const rows = await db.select({ identifier: verification.identifier }).from(verification);
    expect(rows.some((r) => r.identifier.includes(token))).toBe(false);
  });

  it("answers the same for an unknown email and sends nothing", async () => {
    const email = `nobody-${RUN}@inti-reserve.test`;
    const res = await requestReset(email);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe(true);
    expect(lastEmailTo(email)).toBeUndefined();
  });

  it("changes the password, signs out every session and works only once", async () => {
    const account = await signUp("reset-flow");
    await requestReset(account.email);
    const token = tokenFromEmail(account.email);

    const reset = await anonymous().json("POST", "/api/auth/reset-password", { token, newPassword: NEW_PASSWORD });
    expect(reset.status).toBe(200);

    // The session opened before the reset no longer works.
    expect((await account.json("GET", "/api/account/me")).status).toBe(401);
    expect((await signIn(account.email, OLD_PASSWORD)).status).toBe(401);
    expect((await signIn(account.email, NEW_PASSWORD)).status).toBe(200);

    const again = await anonymous().json<{ code: string }>("POST", "/api/auth/reset-password", {
      token,
      newPassword: "otra-clave-789",
    });
    expect(again.status).toBe(400);
    expect(again.body.code).toBe("INVALID_TOKEN");
  });

  it("rejects an invalid token and a too-short password", async () => {
    const bad = await anonymous().json<{ code: string }>("POST", "/api/auth/reset-password", {
      token: "not-a-real-token",
      newPassword: NEW_PASSWORD,
    });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("INVALID_TOKEN");

    const account = await signUp("reset-short");
    await requestReset(account.email);
    const short = await anonymous().json<{ code: string }>("POST", "/api/auth/reset-password", {
      token: tokenFromEmail(account.email),
      newPassword: "corta",
    });
    expect(short.status).toBe(400);
    expect(short.body.code).toBe("PASSWORD_TOO_SHORT");
  });
});
