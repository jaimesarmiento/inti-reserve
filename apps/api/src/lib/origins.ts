/**
 * Orígenes del frontend en los que confía la API (CORS y protección CSRF de
 * Better Auth). WEB_ORIGIN admite varios separados por comas, p. ej. el de
 * desarrollo y el de los tests e2e: "http://localhost:5173,http://localhost:4173".
 */
export const webOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
