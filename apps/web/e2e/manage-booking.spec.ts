import { expect, expectAccessible, test } from "./fixtures";

/** Slot buttons ("10:45 a. m."). */
const slotButton = /^\d{1,2}:\d{2}\s[ap]\.\s?m\.$/;

test.describe("A customer manages their own booking", () => {
  test("books, then reschedules and cancels from their link", async ({ page }) => {
    // Book online (demo data).
    await page.goto("/barberia-inti");
    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await page.getByRole("button", { name: /Diego/ }).click();
    await page.getByRole("button", { name: slotButton }).first().click();
    await page.getByLabel("Nombre").fill("Clienta Enlace");
    await page.getByLabel("Celular (WhatsApp)").fill("987 777 888");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();
    await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();

    // The confirmation links to the booking's own page.
    await page.getByRole("link", { name: "Gestionar mi cita" }).click();
    await expect(page).toHaveURL(/\/cita\/demo-bkg-/);
    await expect(page.getByRole("heading", { name: "Tu cita", level: 1 })).toBeVisible();
    await expect(page.getByText("Tu cita está confirmada")).toBeVisible();
    await expectAccessible(page, "managed booking");

    // Reschedule: pick another day and the first time offered.
    await page.getByRole("button", { name: "Cambiar fecha u hora" }).click();
    await expect(page.getByRole("heading", { name: "Elige el nuevo horario" })).toBeVisible();
    const days = page.locator("section[aria-labelledby='reschedule-title'] button").filter({ hasNotText: ":" });
    await days.nth(2).click();
    const slot = page.getByRole("button", { name: slotButton }).first();
    const time = (await slot.textContent())!.trim();
    await slot.click();
    await page.getByRole("button", { name: "Confirmar cambio" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Listo: tu cita ahora es el" })).toBeVisible();
    await expect(page.getByText(time, { exact: true })).toBeVisible();

    // Cancel, after confirming in a dialog.
    await page.getByRole("button", { name: "Cancelar cita" }).click();
    const dialog = page.getByRole("dialog", { name: "¿Cancelar tu cita?" });
    await expect(dialog.getByRole("button", { name: "No, mantenerla" })).toBeFocused();
    await expectAccessible(page, "cancel dialog");
    await dialog.getByRole("button", { name: "Sí, cancelar" }).click();

    await expect(page.getByText("Esta cita fue cancelada")).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Tu cita fue cancelada" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancelar cita" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Reservar otra cita" })).toHaveAttribute("href", "/barberia-inti");
  });

  test("the page is accessible in dark mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/cita/demo-bkg-20");
    await expect(page.getByText("Tu cita está confirmada")).toBeVisible();
    await expectAccessible(page, "managed booking in dark mode");
  });

  test("an unknown link explains what to do", async ({ page }) => {
    await page.goto("/cita/demo-bkg-no-existe");
    await expect(page.getByRole("heading", { name: "Enlace no válido", level: 1 })).toBeVisible();
    await expectAccessible(page, "invalid booking link");
  });
});
