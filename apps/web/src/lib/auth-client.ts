import { createAuthClient } from "better-auth/react";

/**
 * Better Auth client. Uses the app's own origin (in development Vite proxies
 * /api to the backend), so the session cookie is first-party.
 */
export const authClient = createAuthClient({
  baseURL: typeof window === "undefined" ? "http://localhost:5173" : window.location.origin,
  basePath: "/api/auth",
});

/** Spanish messages for the Better Auth errors users see. */
export function authErrorMessage(error: { code?: string; message?: string; status?: number } | null): string {
  switch (error?.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "Correo o contraseña incorrectos.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "Ya existe una cuenta con ese correo. Inicia sesión.";
    case "PASSWORD_TOO_SHORT":
      return "La contraseña debe tener al menos 8 caracteres.";
    case "INVALID_EMAIL":
      return "Ese correo no es válido.";
    case "PASSWORD_TOO_LONG":
      return "La contraseña no puede tener más de 128 caracteres.";
    case "INVALID_TOKEN":
      return "El enlace venció o ya se usó. Pide uno nuevo.";
  }
  if (error?.status === 429) return "Demasiados intentos. Espera un minuto e inténtalo de nuevo.";
  return "No pudimos completar la acción. Inténtalo de nuevo.";
}
