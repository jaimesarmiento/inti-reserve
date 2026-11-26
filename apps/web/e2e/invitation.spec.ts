import type { Page } from "@playwright/test";
import { expect, expectAccessible, test } from "./fixtures";

const TOKEN = "a".repeat(43);

/** Stubs the invitation preview (and "not signed in") so the page needs no backend. */
async function stubInvitation(page: Page, preview: { status: number; body: unknown }) {
  await page.route(`**/api/invitations/${TOKEN}`, (route) =>
    route.fulfill({ status: preview.status, contentType: "application/json", body: JSON.stringify(preview.body) }),
  );
  await page.route("**/api/account/me", (route) =>
    route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: "No session" }) }),
  );
}

test.describe("Team: inviting to the panel (demo)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`the invite dialog is accessible (${scheme} mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/panel/equipo");
      const diego = page.getByRole("region", { name: /^Diego/ });
      await diego.getByRole("button", { name: "Invitar al panel" }).click();

      const dialog = page.getByRole("dialog", { name: "Invitar a Diego" });
      await expect(dialog.getByRole("button", { name: "Crear enlace" })).toBeFocused();
      await dialog.getByRole("button", { name: "Crear enlace" }).click();
      await expect(dialog.getByLabel(/^Enlace de invitación/)).toHaveValue(/\/invitacion\/[A-Za-z0-9_-]{43}$/);
      await expectAccessible(page, `invite dialog in ${scheme} mode`);

      await dialog.getByRole("button", { name: "Listo" }).click();
      await expect(diego.getByText(/^Invitación pendiente/)).toBeVisible();
    });
  }
});

test.describe("Invitation page", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`a valid link offers to create an account (${scheme} mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await stubInvitation(page, {
        status: 200,
        body: {
          invitation: {
            businessName: "Barbería Inti",
            staffName: "Diego",
            role: "staff",
            expiresAt: "2026-12-01T14:00:00.000Z",
          },
        },
      });
      await page.goto(`/invitacion/${TOKEN}`);
      await expect(page.getByRole("heading", { name: "Únete a Barbería Inti", level: 1 })).toBeVisible();
      await expect(page.getByText(/como profesional/)).toBeVisible();
      await expect(page.getByLabel("Tu nombre")).toHaveValue("Diego");
      await expect(page.getByRole("link", { name: /Entra para aceptar/ })).toHaveAttribute(
        "href",
        `/entrar?redirect=%2Finvitacion%2F${TOKEN}`,
      );
      await expectAccessible(page, `/invitacion in ${scheme} mode`);
    });
  }

  test("a used link explains why it no longer works", async ({ page }) => {
    await stubInvitation(page, {
      status: 410,
      body: { error: "Esta invitación ya fue usada.", code: "USED" },
    });
    await page.goto(`/invitacion/${TOKEN}`);
    await expect(page.getByRole("heading", { name: "Invitación no disponible", level: 1 })).toBeVisible();
    await expect(page.getByText("Esta invitación ya fue usada.")).toBeVisible();
    await expectAccessible(page, "used invitation");
  });
});
