import type { Page } from "@playwright/test";
import { expect, expectAccessible, test } from "./fixtures";

/** Botones de horario ("10:45 a. m."): los distingue de los botones de día y de navegación. */
const slots = (page: Page) => page.getByRole("button", { name: /^\d{1,2}:\d{2}\sp?a?\.\s?m\.$/ });

async function pickFirstSlot(page: Page): Promise<string> {
  const first = slots(page).first();
  await expect(first).toBeVisible();
  const label = (await first.textContent())!.trim();
  await first.click();
  return label;
}

async function chooseServiceAndStaff(page: Page, service: RegExp, staff: RegExp) {
  await page.goto("/barberia-inti");
  await page.getByRole("button", { name: service }).click();
  await page.getByRole("button", { name: staff }).click();
  await expect(page.getByRole("heading", { name: "Elige día y hora" })).toBeVisible();
}

async function fillDetailsAndConfirm(page: Page, name: string, phone: string) {
  await page.getByLabel("Nombre").fill(name);
  await page.getByLabel("Celular (WhatsApp)").fill(phone);
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
}

test.describe("Página pública de reservas", () => {
  test("un cliente reserva sin cuenta, de principio a fin", async ({ page }) => {
    await page.goto("/barberia-inti");
    await expect(page.getByRole("heading", { name: "Barbería Inti", level: 1 })).toBeVisible();
    await expectAccessible(page, "elegir servicio");

    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await expect(page.getByRole("heading", { name: "¿Con quién?" })).toBeVisible();
    await expectAccessible(page, "elegir profesional");

    await page.getByRole("button", { name: /Diego/ }).click();
    await expect(page.getByRole("heading", { name: "Elige día y hora" })).toBeVisible();
    await expect(slots(page).first()).toBeVisible();
    await expectAccessible(page, "elegir horario");

    const time = await pickFirstSlot(page);
    await expect(page.getByRole("heading", { name: "Tus datos" })).toBeVisible();
    // El permiso de avisos nunca viene marcado (consentimiento expreso, Ley 29733).
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    await expectAccessible(page, "datos del cliente");

    await fillDetailsAndConfirm(page, "Cliente E2E", "12345");
    await expect(page.getByText("Ingresa un celular válido")).toBeVisible();

    await page.getByLabel("Celular (WhatsApp)").fill("987 111 222");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();

    await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();
    await expect(page.getByText("Martes, 24 de noviembre")).toBeVisible();
    await expect(page.getByText(new RegExp(`^${time} \\(45 min\\)$`))).toBeVisible();
    await expectAccessible(page, "confirmación");
  });

  test("un servicio con adelanto queda pendiente e indica cómo pagar por Yape", async ({ page }) => {
    await chooseServiceAndStaff(page, /Corte \+ barba/, /Cualquier profesional/);
    await pickFirstSlot(page);
    await fillDetailsAndConfirm(page, "Cliente Adelanto", "987 333 444");

    await expect(page.getByRole("heading", { name: "¡Casi listo!" })).toBeVisible();
    await expect(page.getByText(/Paga el adelanto de S\/\s?10\.00/)).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", /^https:\/\/wa\.me\/51/);
  });

  test("un horario ya reservado deja de ofrecerse", async ({ page }) => {
    await chooseServiceAndStaff(page, /Corte clásico/, /Diego/);
    const taken = await pickFirstSlot(page);
    await fillDetailsAndConfirm(page, "Primera Persona", "987 555 666");
    await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();

    // Otra persona busca el mismo servicio, profesional y día.
    await chooseServiceAndStaff(page, /Corte clásico/, /Diego/);
    await expect(slots(page).first()).toBeVisible();
    await expect(page.getByRole("button", { name: taken, exact: true })).toHaveCount(0);
  });
});
