import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

/**
 * Reloj fijo: martes 24 de noviembre de 2026, 9:00 a. m. en Lima.
 * Los datos de demostración se generan relativos a "hoy", así que fijar la hora
 * hace que la agenda, la disponibilidad y "Por volver" sean siempre iguales.
 * Los temporizadores siguen corriendo con normalidad (setFixedTime, no install).
 */
export const NOW = new Date("2026-11-24T14:00:00.000Z");
export const TODAY = "2026-11-24";

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(NOW);
    await use(page);
  },
});

export { expect };

/** Revisa la página con axe (WCAG 2.0/2.1/2.2, niveles A y AA) y falla si hay violaciones. */
export async function expectAccessible(page: Page, context: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  // Un elemento por línea, con el motivo concreto: así el fallo en la CI dice qué corregir.
  const summary = results.violations.flatMap((v) =>
    v.nodes.map(
      (n) =>
        `${v.id} (${v.impact}) ${n.target.join(" ")} :: ${(n.failureSummary ?? "").replace(/\s+/g, " ").slice(0, 220)}`,
    ),
  );
  expect(summary, `Violaciones de accesibilidad en ${context}`).toEqual([]);
}
