import { describe, expect, it } from "vitest";
import { signingSecret } from "./secrets";

const strong = "q7Zk2mVx9LpR4tWc8NsB1yHd6FjG3aEu";
const production = (env: Record<string, string>) => ({ NODE_ENV: "production", ...env });

describe("signingSecret", () => {
  it("falls back to a fixed value only outside production", () => {
    expect(signingSecret(["BETTER_AUTH_SECRET"], { NODE_ENV: "development" })).toBeTruthy();
    expect(() => signingSecret(["BETTER_AUTH_SECRET"], production({}))).toThrow("BETTER_AUTH_SECRET is not set");
  });

  it.each([
    "dev-secret-solo-para-desarrollo-local-0000",
    "cambia-este-secreto-en-produccion",
    "ci-secret-no-usar-en-produccion-000000000000",
  ])("refuses in production the published value %s", (value) => {
    expect(() => signingSecret(["BETTER_AUTH_SECRET"], production({ BETTER_AUTH_SECRET: value }))).toThrow(
      "published in the repository",
    );
  });

  it("refuses a short secret in production, without printing it", () => {
    const read = () => signingSecret(["BETTER_AUTH_SECRET"], production({ BETTER_AUTH_SECRET: "too-short-value" }));
    expect(read).toThrow("shorter than 32 characters");
    expect(read).not.toThrow("too-short-value");
  });

  it("uses the first variable that is set", () => {
    const names: [string, string] = ["BOOKING_LINK_SECRET", "BETTER_AUTH_SECRET"];
    expect(signingSecret(names, production({ BETTER_AUTH_SECRET: strong }))).toBe(strong);
    expect(
      signingSecret(names, production({ BOOKING_LINK_SECRET: `${strong}-links`, BETTER_AUTH_SECRET: strong })),
    ).toBe(`${strong}-links`);
  });
});
