import { expect, test } from "@playwright/test";
import { expectAccessible } from "./fixtures";

/**
 * The public demo build (vite build --mode demo): no backend behind it, no
 * fixed clock and no localStorage setup. Everything must work with the
 * simulated data only.
 */
test.describe("Demo-only build", () => {
  test.beforeEach(async ({ page }) => {
    // Nothing may reach an API: there is none in this deployment.
    await page.route("**/api/**", (route) => route.abort());
  });

  test("the home offers the panel and the booking page, not accounts", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Entrar" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Crear mi negocio" })).toHaveCount(0);
    await page.getByRole("link", { name: "Ver el panel del negocio" }).click();
    await expect(page.getByRole("heading", { name: "Hola, Carlos", level: 1 })).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: "negocio de ejemplo" })).toBeVisible();
    await expectAccessible(page, "demo-only panel");
  });

  test("the public booking page works when opened directly", async ({ page }) => {
    await page.goto("/barberia-inti");
    await expect(page.getByRole("heading", { name: "Barbería Inti", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await page.getByRole("button", { name: /Diego/ }).click();
    await page
      .getByRole("button", { name: /^\d{1,2}:\d{2}\s[ap]\.\s?m\.$/ })
      .first()
      .click();
    await page.getByLabel("Nombre").fill("Visita Portafolio");
    await page.getByLabel("Celular (WhatsApp)").fill("987 111 000");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();
    await expect(page.getByRole("heading", { name: /¡Reserva confirmada!|¡Casi listo!/ })).toBeVisible();
  });

  for (const path of ["/entrar", "/registro", "/recuperar", "/alta", "/invitacion/abc"]) {
    test(`${path} explains it needs the full version`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Disponible en la versión completa", level: 1 })).toBeVisible();
      await expect(page.getByRole("link", { name: "Ver el panel de ejemplo" })).toHaveAttribute("href", "/panel");
    });
  }

  test("the notice page is accessible", async ({ page }) => {
    await page.goto("/registro");
    await expect(page.getByRole("heading", { name: "Disponible en la versión completa" })).toBeVisible();
    await expectAccessible(page, "demo-only notice");
  });
});
