import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

/**
 * Fixed clock: Tuesday, November 24, 2026, 9:00 a.m. in Lima.
 * Demo data is generated relative to "today", so pinning the time keeps the
 * agenda, availability and rebooking suggestions stable.
 * Timers keep running normally (setFixedTime, not install).
 */
export const NOW = new Date("2026-11-24T14:00:00.000Z");
export const TODAY = "2026-11-24";

/** Prototype tests: demo mode (simulated data) and a fixed clock. No API needed. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(NOW);
    // Before the app loads, as if the user had come in through /demo.
    await page.addInitScript(() => localStorage.setItem("inti-reserve:mode", "demo"));
    await use(page);
  },
});

/**
 * Tests against the real API (Hono + Postgres). No fixed clock: the API computes
 * availability with the server's real time. Only run with E2E_API=1.
 */
export const apiTest = base;

export { expect };

/** Audits the page with axe (WCAG 2.0/2.1/2.2, levels A and AA) and fails on any violation. */
export async function expectAccessible(page: Page, context: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  // One element per line with its concrete reason, so a CI failure says what to fix.
  const summary = results.violations.flatMap((v) =>
    v.nodes.map(
      (n) =>
        `${v.id} (${v.impact}) ${n.target.join(" ")} :: ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 220)}`,
    ),
  );
  expect(summary, `Accessibility violations in ${context}`).toEqual([]);
}
