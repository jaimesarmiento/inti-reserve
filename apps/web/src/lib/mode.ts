/**
 * Modo de la app: "real" (API con cuenta) o "demo" (datos simulados en el
 * navegador, para mostrar el producto sin registrarse). Se activa en /demo y
 * se desactiva al salir del demo o al ir a iniciar sesión.
 */
const KEY = "inti-reserve:mode";

export function isDemo(): boolean {
  try {
    return localStorage.getItem(KEY) === "demo";
  } catch {
    return false;
  }
}

export function setDemo(on: boolean) {
  if (on) localStorage.setItem(KEY, "demo");
  else localStorage.removeItem(KEY);
}
