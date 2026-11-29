import { expect, expectAccessible, test } from "./fixtures";

test.describe("Privacy (Law 29733)", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`/privacidad explains who handles the data and how to exercise rights (${scheme} mode)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/privacidad");
      await expect(page.getByRole("heading", { name: "Política de privacidad", level: 1 })).toBeVisible();
      for (const section of ["Quién es responsable de tus datos", "Para qué los usamos", "Tus derechos"]) {
        await expect(page.getByRole("heading", { name: section, level: 2 })).toBeVisible();
      }
      await expectAccessible(page, `/privacidad in ${scheme} mode`);
    });
  }

  test("the booking form informs before collecting and links to the policy", async ({ page }) => {
    await page.goto("/barberia-inti");
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await page.getByRole("button", { name: /Diego/ }).click();
    await page
      .getByRole("button", { name: /^\d{1,2}:\d{2}\s[ap]\.\s?m\.$/ })
      .first()
      .click();

    // Consent to reminders stays unchecked by default; the notice is always there.
    await expect(page.getByRole("checkbox", { name: /me envíe recordatorios/ })).not.toBeChecked();
    await expect(page.getByText(/usará tu nombre y celular para gestionar tu cita/)).toBeVisible();
    await expect(page.getByRole("link", { name: "política de privacidad" })).toHaveAttribute("href", "/privacidad");
  });

  test("a customer opts out of reminders from their booking link", async ({ page }) => {
    // demo-bkg-19 belongs to Miguel Rojas, who agreed to reminders.
    await page.goto("/cita/demo-bkg-19");
    const toggle = page.getByRole("switch", { name: "Recibir recordatorios y avisos de Barbería Inti" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("status").filter({ hasText: "ya no recibirás" })).toBeVisible();
    await expectAccessible(page, "booking page after opting out");
  });

  test("the customers screen manages consent and erasure", async ({ page }) => {
    await page.goto("/panel/clientes");
    await page.getByRole("button", { name: "Privacidad de Luis Quispe" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Privacidad de Luis Quispe" });
    await expect(dialog.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    await expectAccessible(page, "customer privacy dialog");

    await dialog.getByRole("button", { name: "Borrar datos" }).click();
    await dialog.getByRole("button", { name: "Sí, borrar los datos de Luis Quispe" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Se borraron los datos personales de Luis Quispe.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Privacidad de Luis Quispe" })).toHaveCount(0);
  });
});
