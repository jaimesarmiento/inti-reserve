import { isDemo } from "../mode";
import { demoApi } from "./demo";
import { realApi } from "./real";
import type { DataApi } from "./types";

/**
 * Punto de entrada de datos para las pantallas. Delega en la API real o en la
 * demo según el modo activo, en el momento de cada llamada: las pantallas no
 * necesitan saber cuál usan.
 */
export const api = new Proxy({} as DataApi, {
  get: (_target, method) => Reflect.get(isDemo() ? demoApi : realApi, method),
});

export { accountApi } from "./real";
export { resetDemoData } from "./demo";
export * from "./types";
