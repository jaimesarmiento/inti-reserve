import { createAuthClient } from "better-auth/react";

/**
 * Cliente de Better Auth. Usa el mismo origen que la app (en desarrollo Vite
 * reenvía /api al backend), así la cookie de sesión es de primera parte.
 */
export const authClient = createAuthClient({
  baseURL: typeof window === "undefined" ? "http://localhost:5173" : window.location.origin,
  basePath: "/api/auth",
});

/** Mensajes en español para los errores de Better Auth que ve el usuario. */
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
  }
  if (error?.status === 429) return "Demasiados intentos. Espera un minuto e inténtalo de nuevo.";
  return "No pudimos completar la acción. Inténtalo de nuevo.";
}
