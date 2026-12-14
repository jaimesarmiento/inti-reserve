import type { Page } from "@playwright/test";
import { expect, expectAccessible, test } from "./fixtures";

/** Slot buttons ("10:45 a. m."): tells them apart from day and navigation buttons. */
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

test.describe("Public booking page", () => {
  test("a customer books without an account, end to end", async ({ page }) => {
    await page.goto("/barberia-inti");
    await expect(page.getByRole("heading", { name: "Barbería Inti", level: 1 })).toBeVisible();
    await expectAccessible(page, "choose a service");

    await page.getByRole("button", { name: /Corte clásico/ }).click();
    await expect(page.getByRole("heading", { name: "¿Con quién?" })).toBeVisible();
    await expectAccessible(page, "choose a staff member");

    await page.getByRole("button", { name: /Diego/ }).click();
    await expect(page.getByRole("heading", { name: "Elige día y hora" })).toBeVisible();
    await expect(slots(page).first()).toBeVisible();
    await expectAccessible(page, "choose a slot");

    const time = await pickFirstSlot(page);
    await expect(page.getByRole("heading", { name: "Tus datos" })).toBeVisible();
    // The notifications consent is never pre-checked (explicit consent, Peru's Law 29733).
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    await expectAccessible(page, "customer details");

    await fillDetailsAndConfirm(page, "Cliente E2E", "12345");
    await expect(page.getByText("Ingresa un celular válido")).toBeVisible();

    await page.getByLabel("Celular (WhatsApp)").fill("987 111 222");
    await page.getByRole("button", { name: "Confirmar reserva" }).click();

    await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();
    await expect(page.getByText("Martes, 24 de noviembre")).toBeVisible();
    await expect(page.getByText(new RegExp(`^${time} \\(45 min\\)$`))).toBeVisible();
    await expectAccessible(page, "confirmation");
  });

  test("a service with a deposit stays pending and explains how to pay with Yape", async ({ page }) => {
    await chooseServiceAndStaff(page, /Corte \+ barba/, /Cualquier profesional/);
    await pickFirstSlot(page);
    await fillDetailsAndConfirm(page, "Cliente Adelanto", "987 333 444");

    await expect(page.getByRole("heading", { name: "¡Casi listo!" })).toBeVisible();
    await expect(page.getByText(/Paga el adelanto de S\/\s?10\.00/)).toBeVisible();
    await expect(page.getByText("Esto es una demostración: no hagas ningún pago.")).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", /^https:\/\/wa\.me\/51/);
  });

  test("the demo asks deposits only from new customers, and says until when", async ({ page }) => {
    await chooseServiceAndStaff(page, /Corte \+ barba/, /Cualquier profesional/);
    await pickFirstSlot(page);
    await expect(page.getByText(/Si es tu primera visita, este servicio pide un adelanto/)).toBeVisible();
    await fillDetailsAndConfirm(page, "Cliente Nuevo", "987 444 555");

    await expect(page.getByRole("heading", { name: "¡Casi listo!" })).toBeVisible();
    await expect(page.getByText(/Envíalo antes de las .+; si no, el horario se libera/)).toBeVisible();
    await expectAccessible(page, "confirmation with a deposit due");
  });

  test("a returning customer without no-shows books without a deposit", async ({ page }) => {
    await chooseServiceAndStaff(page, /Corte \+ barba/, /Cualquier profesional/);
    await pickFirstSlot(page);
    // Luis Quispe has come before and never missed a booking.
    await fillDetailsAndConfirm(page, "Luis Quispe", "987 654 300");
    await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();
    await expect(page.getByText(/Paga el adelanto/)).toHaveCount(0);
  });

  test("a customer who missed a booking pays the deposit again", async ({ page }) => {
    await chooseServiceAndStaff(page, /Corte \+ barba/, /Cualquier profesional/);
    await pickFirstSlot(page);
    // Renzo Huamán missed a booking last week.
    await fillDetailsAndConfirm(page, "Renzo Huamán", "987 654 321");
    await expect(page.getByRole("heading", { name: "¡Casi listo!" })).toBeVisible();
  });

  test("a booked slot is no longer offered", async ({ page }) => {
    await chooseServiceAndStaff(page, /Corte clásico/, /Diego/);
    const taken = await pickFirstSlot(page);
    await fillDetailsAndConfirm(page, "Primera Persona", "987 555 666");
    await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();

    // Someone else looks for the same service, staff member and day.
    await chooseServiceAndStaff(page, /Corte clásico/, /Diego/);
    await expect(slots(page).first()).toBeVisible();
    await expect(page.getByRole("button", { name: taken, exact: true })).toHaveCount(0);
  });
});
