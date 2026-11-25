/**
 * App mode: "real" (API with an account) or "demo" (simulated data in the
 * browser, to show the product without signing up). Turned on at /demo and off
 * when leaving the demo or signing in.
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
