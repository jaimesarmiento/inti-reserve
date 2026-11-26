import type { Page } from "@playwright/test";
import { expect, expectAccessible, test } from "./fixtures";

/** Stubs a Better Auth endpoint so these screens need no backend. */
async function stubAuth(page: Page, path: string, status: number, body: unknown) {
  await page.route(`**/api/auth/${path}`, (route) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }),
  );
}

test.describe("Password recovery", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`/recuperar and /nueva-clave are accessible (${scheme} mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await stubAuth(page, "request-password-reset", 200, { status: true });

      await page.goto("/entrar");
      await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
      await expect(page.getByRole("heading", { name: "Recupera tu acceso", level: 1 })).toBeVisible();
      await expectAccessible(page, `/recuperar in ${scheme} mode`);

      await page.getByLabel("Correo").fill("rosa@example.com");
      await page.getByRole("button", { name: "Enviar enlace" }).click();
      await expect(page.getByRole("heading", { name: "Revisa tu correo", level: 1 })).toBeVisible();
      await expect(page.getByRole("status")).toContainText("rosa@example.com");
      await expectAccessible(page, `reset email sent in ${scheme} mode`);

      await page.goto("/nueva-clave#token=abc");
      await expect(page.getByRole("heading", { name: "Crea una nueva contraseña", level: 1 })).toBeVisible();
      await expectAccessible(page, `/nueva-clave in ${scheme} mode`);
    });
  }

  test("the token is removed from the address bar", async ({ page }) => {
    await page.goto("/nueva-clave#token=abc");
    await expect(page.getByRole("heading", { name: "Crea una nueva contraseña", level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/nueva-clave$/);
  });

  test("a link without a token explains what to do", async ({ page }) => {
    await page.goto("/nueva-clave");
    await expect(page.getByRole("heading", { name: "Enlace no válido", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir un enlace nuevo" })).toHaveAttribute("href", "/recuperar");
    await expectAccessible(page, "/nueva-clave without a token");
  });

  test("an expired or used link asks for a new one", async ({ page }) => {
    await stubAuth(page, "reset-password", 400, { code: "INVALID_TOKEN", message: "Invalid token" });
    await page.goto("/nueva-clave#token=used");
    await page.getByLabel("Nueva contraseña").fill("clave-nueva-456");
    await page.getByRole("button", { name: "Guardar contraseña" }).click();
    await expect(page.getByRole("heading", { name: "El enlace ya no sirve", level: 1 })).toBeVisible();
  });
});
