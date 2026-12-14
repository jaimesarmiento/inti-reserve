/**
 * Signing secrets. This repository is public, so its development values are
 * known to everyone: with them, anyone could forge sessions or customer links.
 * Production therefore refuses to start without its own secrets.
 */

const DEV_SECRET = "dev-secret-solo-para-desarrollo-local-0000";
/** Values published in this repository (here, in .env.example and in the CI workflow). */
const PUBLISHED = new Set([
  DEV_SECRET,
  "cambia-este-secreto-en-produccion",
  "ci-secret-no-usar-en-produccion-000000000000",
]);
const MIN_LENGTH = 32;

type Env = Record<string, string | undefined>;

/**
 * Value of the first variable that is set. Outside production it falls back to
 * a fixed development secret; in production it throws if the secret is missing,
 * published in the repository or too short.
 */
export function signingSecret(names: [string, ...string[]], env: Env = process.env): string {
  const name = names.find((n) => env[n]) ?? names[0];
  const value = env[name];
  if (env.NODE_ENV !== "production") return value ?? DEV_SECRET;

  const problem = !value
    ? "is not set"
    : PUBLISHED.has(value)
      ? "uses a development value published in the repository"
      : value.length < MIN_LENGTH
        ? `is shorter than ${MIN_LENGTH} characters`
        : undefined;
  if (problem) {
    throw new Error(
      `${name} ${problem}. Generate one with: ` +
        `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`,
    );
  }
  return value!;
}
