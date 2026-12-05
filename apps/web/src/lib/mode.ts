/**
 * App mode: "real" (API with an account) or "demo" (simulated data in the
 * browser, to show the product without signing up). Turned on at /demo and off
 * when leaving the demo or signing in.
 */
const KEY = "inti-reserve:mode";

/**
 * Demo-only build (`vite build --mode demo`, VITE_DEMO_ONLY=true): a public,
 * backend-less deployment for the portfolio. It always uses the simulated data,
 * and screens that need an account show a notice instead. The real build (the
 * pilot) does not set it and is unaffected.
 */
export const DEMO_ONLY = import.meta.env.VITE_DEMO_ONLY === "true";

export function isDemo(): boolean {
  if (DEMO_ONLY) return true;
  try {
    return localStorage.getItem(KEY) === "demo";
  } catch {
    return false;
  }
}

export function setDemo(on: boolean) {
  // The demo-only build cannot leave the demo: there is no API behind it.
  if (DEMO_ONLY) return;
  if (on) localStorage.setItem(KEY, "demo");
  else localStorage.removeItem(KEY);
}
