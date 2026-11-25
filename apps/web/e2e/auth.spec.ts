import { expect, expectAccessible, test } from "./fixtures";

/** Pantallas de cuenta: no llaman a la API al cargar, así que se auditan sin backend. */
test.describe("Entrar y registro: accesibilidad", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`/entrar y /registro (${scheme === "light" ? "claro" : "oscuro"})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });

      await page.goto("/entrar");
      await expect(page.getByRole("heading", { name: "Entrar", level: 1 })).toBeVisible();
      await expectAccessible(page, `/entrar en modo ${scheme}`);

      await page.goto("/registro");
      await expect(page.getByRole("heading", { name: "Crea tu cuenta", level: 1 })).toBeVisible();
      await expectAccessible(page, `/registro en modo ${scheme}`);
    });
  }

  test("mostrar u ocultar la contraseña se anuncia con aria-pressed", async ({ page }) => {
    await page.goto("/entrar");
    const toggle = page.getByRole("button", { name: "Mostrar contraseña" });
    await toggle.click();
    await expect(page.getByRole("button", { name: "Ocultar contraseña" })).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("Portada", () => {
  test("ofrece crear un negocio, probar la demo y entrar", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Crear mi negocio" })).toHaveAttribute("href", "/registro");
    await expect(page.getByRole("link", { name: "Probar la demo" })).toHaveAttribute("href", "/demo");
    await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();
    await expectAccessible(page, "portada");
  });

  test("/demo abre el panel de ejemplo con un aviso visible", async ({ page }) => {
    await page.goto("/demo");
    await expect(page).toHaveURL(/\/panel$/);
    await expect(page.getByRole("note").filter({ hasText: "negocio de ejemplo" })).toBeVisible();
  });
});
