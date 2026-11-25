/**
 * Frontend origins trusted by the API (CORS and Better Auth's CSRF
 * protection). WEB_ORIGIN accepts a comma-separated list, e.g. development and
 * e2e tests: "http://localhost:5173,http://localhost:4173".
 */
export const webOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
