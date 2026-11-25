import type { Page } from "@playwright/test";
import { apiTest as test, expect, expectAccessible } from "./fixtures";

/**
 * Full flow against the real API (Hono + Postgres), as a new business would
 * live it: sign up → onboarding → service → who performs it → a customer books
 * on the public page → the booking shows up in the agenda.
 *
 * Needs the API on :3000 with a migrated Postgres (E2E_API=1). In CI it runs in
 * its own job; locally: `pnpm db:migrate` and `E2E_API=1 pnpm test:e2e`.
 */
test.skip(!process.env.E2E_API, "Needs the API and Postgres (E2E_API=1).");
// A single long flow with shared state: not split across projects or workers.
test.describe.configure({ mode: "serial" });

const run = Math.random().toString(36).slice(2, 8);
const email = `e2e-${run}@inti-reserve.test`;
const slug = `e2e-${run}-salon`;

async function fieldInDialog(page: Page, label: RegExp) {
  return page.getByRole("dialog").getByLabel(label);
}

test("a new business signs up, sets itself up and gets its first booking", async ({ page, isMobile }) => {
  test.skip(isMobile, "The full flow is tested on desktop; mobile is covered by the prototype tests.");

  // 1. Without a session, the panel asks to sign in.
  await page.goto("/panel");
  await expect(page).toHaveURL(/\/entrar\?redirect=%2Fpanel/);

  // 2. Sign up.
  await page.goto("/registro");
  await page.getByLabel("Tu nombre").fill("Rosa E2E");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("clave-e2e-segura-123");
  await page.getByRole("button", { name: "Continuar" }).click();

  // 3. Onboarding: the slug is suggested from the business name.
  await expect(page.getByRole("heading", { name: "Tu negocio", level: 1 })).toBeVisible();
  await expectAccessible(page, "/alta");
  await page.getByLabel(/^Nombre del negocio/).fill(`Salón ${run}`);
  const slugInput = page.getByLabel(/^Dirección de tu página/);
  await slugInput.fill(slug);
  await expect(page.getByText("Disponible")).toBeVisible();
  await page.getByRole("button", { name: "Crear mi negocio" }).click();

  // 4. Empty panel with the getting-started guide.
  await expect(page.getByRole("heading", { name: "Hola, Rosa", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primeros pasos" })).toBeVisible();
  await expectAccessible(page, "home of a new business");

  // 5. First service.
  await page.goto("/panel/servicios");
  await page.getByRole("button", { name: "Crear mi primer servicio" }).click();
  await (await fieldInDialog(page, /^Nombre/)).fill("Corte E2E");
  await (await fieldInDialog(page, /^Duración/)).fill("45");
  await (await fieldInDialog(page, /^Precio/)).fill("30");
  await page.getByRole("dialog").getByRole("button", { name: "Crear servicio" }).click();
  await expect(page.getByRole("heading", { name: "Corte E2E" })).toBeVisible();

  // 6. The owner performs the service (initial hours are Monday to Saturday, 10:00–19:00).
  await page.goto("/panel/equipo");
  await page.getByRole("button", { name: "Editar datos" }).click();
  await page
    .getByRole("dialog")
    .getByRole("checkbox", { name: /Corte E2E/ })
    .check();
  await page.getByRole("dialog").getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByText("Corte E2E", { exact: true })).toBeVisible();

  // 7. A customer books the first free slot on the public page.
  await page.goto(`/${slug}`);
  await page.getByRole("button", { name: /Corte E2E/ }).click();
  const daysWithSlots = page.getByRole("button", { name: /^\d{1,2}:\d{2}\s[ap]\.\s?m\.$/ });
  // If no slots are left today, try the following days.
  for (let i = 1; i < 8 && (await daysWithSlots.count()) === 0; i++) {
    await page.locator("section button").filter({ hasNotText: ":" }).nth(i).click();
    await page.waitForTimeout(300);
  }
  const time = (await daysWithSlots.first().textContent())!.trim();
  await daysWithSlots.first().click();
  await page.getByLabel("Nombre").fill("Clienta E2E");
  await page.getByLabel("Celular (WhatsApp)").fill("987 222 333");
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await expect(page.getByRole("heading", { name: "¡Reserva confirmada!" })).toBeVisible();
  await expect(page.getByText(new RegExp(`^${time} \\(45 min\\)$`))).toBeVisible();

  // 8. The booking shows up in the business agenda (List view: next two weeks).
  await page.goto("/panel/agenda?view=list");
  await expect(page.getByRole("button", { name: /Clienta E2E/ })).toBeVisible();
  await expectAccessible(page, "agenda with real data");
});
