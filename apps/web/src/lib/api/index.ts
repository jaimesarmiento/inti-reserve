import { isDemo } from "../mode";
import { demoApi } from "./demo";
import { realApi } from "./real";
import type { DataApi } from "./types";

/**
 * Data entry point for screens. Delegates to the real API or the demo based on
 * the active mode, at call time: screens never need to know which one they use.
 */
export const api = new Proxy({} as DataApi, {
  get: (_target, method) => Reflect.get(isDemo() ? demoApi : realApi, method),
});

export { accountApi } from "./real";
export { resetDemoData } from "./demo";
export * from "./types";
