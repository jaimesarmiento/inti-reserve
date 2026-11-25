import { expect, expectAccessible, test } from "./fixtures";

/** Account screens do not call the API on load, so they are audited without a backend. */
test.describe("Login and sign-up: accessibility", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`/entrar and /registro (${scheme} mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });

      await page.goto("/entrar");
      await expect(page.getByRole("heading", { name: "Entrar", level: 1 })).toBeVisible();
      await expectAccessible(page, `/entrar in ${scheme} mode`);

      await page.goto("/registro");
      await expect(page.getByRole("heading", { name: "Crea tu cuenta", level: 1 })).toBeVisible();
      await expectAccessible(page, `/registro in ${scheme} mode`);
    });
  }

  test("show/hide password is announced with aria-pressed", async ({ page }) => {
    await page.goto("/entrar");
    const toggle = page.getByRole("button", { name: "Mostrar contraseña" });
    await toggle.click();
    await expect(page.getByRole("button", { name: "Ocultar contraseña" })).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("Home page", () => {
  test("offers creating a business, trying the demo and signing in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Crear mi negocio" })).toHaveAttribute("href", "/registro");
    await expect(page.getByRole("link", { name: "Probar la demo" })).toHaveAttribute("href", "/demo");
    await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();
    await expectAccessible(page, "home page");
  });

  test("/demo opens the sample panel with a visible notice", async ({ page }) => {
    await page.goto("/demo");
    await expect(page).toHaveURL(/\/panel$/);
    await expect(page.getByRole("note").filter({ hasText: "negocio de ejemplo" })).toBeVisible();
  });
});
