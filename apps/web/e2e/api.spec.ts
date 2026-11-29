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

test("the owner invites a professional, who joins from the link with read-only access", async ({
  page,
  browser,
  isMobile,
}) => {
  test.skip(isMobile, "The full flow is tested on desktop.");

  // 1. The owner (signed up in the previous test) adds a professional and invites them.
  await page.goto("/entrar");
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("clave-e2e-segura-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Hola, Rosa", level: 1 })).toBeVisible();

  await page.goto("/panel/equipo");
  await page.getByRole("button", { name: "Agregar profesional" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel(/^Nombre/).fill("Pablo E2E");
  await form.getByLabel(/^Rol/).selectOption({ label: "Profesional" });
  await form.getByRole("button", { name: "Agregar" }).click();
  await expect(form).toBeHidden();

  const pablo = page.getByRole("region", { name: /^Pablo E2E/ });
  await pablo.getByRole("button", { name: "Invitar al panel" }).click();
  const invite = page.getByRole("dialog", { name: "Invitar a Pablo E2E" });
  await invite.getByRole("button", { name: "Crear enlace" }).click();
  const link = await invite.getByLabel(/^Enlace de invitación/).inputValue();
  expect(link).toMatch(/\/invitacion\/[A-Za-z0-9_-]{43}$/);
  await invite.getByRole("button", { name: "Listo" }).click();
  await expect(pablo.getByText(/^Invitación pendiente/)).toBeVisible();

  // 2. Pablo opens the link in his own browser and creates an account from it.
  const context = await browser.newContext();
  const guest = await context.newPage();
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: /^Únete a Salón/, level: 1 })).toBeVisible();
  await expectAccessible(guest, "/invitacion with a real invitation");
  await expect(guest.getByLabel("Tu nombre")).toHaveValue("Pablo E2E");
  await guest.getByLabel("Correo").fill(`e2e-${run}-pablo@inti-reserve.test`);
  await guest.getByLabel("Contraseña", { exact: true }).fill("clave-e2e-segura-456");
  await guest.getByRole("button", { name: "Crear cuenta y unirme" }).click();

  // 3. He lands in the panel of that business, with the staff role (read-only settings).
  await expect(guest.getByRole("heading", { name: "Hola, Pablo", level: 1 })).toBeVisible();
  await guest.goto("/panel/servicios");
  await expect(guest.getByRole("note")).toContainText("Solo el dueño o un administrador");

  // 4. The link was single-use.
  await guest.goto(link);
  await expect(guest.getByRole("heading", { name: "Invitación no disponible", level: 1 })).toBeVisible();
  await context.close();

  // 5. The owner now sees that Pablo has panel access.
  await page.reload();
  await expect(pablo.getByText("Con acceso al panel")).toBeVisible();
});

test("the owner resets a forgotten password from the emailed link", async ({ page, request, isMobile }) => {
  test.skip(isMobile, "The full flow is tested on desktop.");

  await page.goto("/entrar");
  await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click();
  await page.getByLabel("Correo").fill(email);
  await page.getByRole("button", { name: "Enviar enlace" }).click();
  await expect(page.getByRole("heading", { name: "Revisa tu correo", level: 1 })).toBeVisible();

  // The API keeps emails in memory during the e2e tests (MAIL_TRANSPORT=memory).
  const sent = await request.get(`http://localhost:3000/api/dev/emails/latest?to=${encodeURIComponent(email)}`);
  expect(sent.ok()).toBe(true);
  const link = /https?:\/\/\S+\/nueva-clave#token=\S+/.exec((await sent.json()).text)?.[0];
  expect(link).toBeDefined();

  await page.goto(link!);
  await page.getByLabel("Nueva contraseña").fill("clave-e2e-nueva-789");
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(page.getByRole("heading", { name: "Contraseña actualizada", level: 1 })).toBeVisible();

  // The old password no longer works; the new one does.
  await page.getByRole("link", { name: "Entrar" }).click();
  await page.getByLabel("Correo").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill("clave-e2e-segura-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("alert")).toHaveText("Correo o contraseña incorrectos.");
  await page.getByLabel("Contraseña", { exact: true }).fill("clave-e2e-nueva-789");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Hola, Rosa", level: 1 })).toBeVisible();

  // The link worked only once.
  await page.goto(link!);
  await page.getByLabel("Nueva contraseña").fill("otra-clave-000");
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(page.getByRole("heading", { name: "El enlace ya no sirve", level: 1 })).toBeVisible();
});

test("a customer reschedules and cancels from the signed link", async ({ page, isMobile }) => {
  test.skip(isMobile, "The full flow is tested on desktop.");
  const slotButton = /^\d{1,2}:\d{2}\s[ap]\.\s?m\.$/;

  // Book on the public page of the business created in the first test.
  await page.goto(`/${slug}`);
  await page.getByRole("button", { name: /Corte E2E/ }).click();
  const days = page.locator("section button").filter({ hasNotText: ":" });
  for (let i = 1; i < 8 && (await page.getByRole("button", { name: slotButton }).count()) === 0; i++) {
    await days.nth(i).click();
    await page.waitForTimeout(300);
  }
  await page.getByRole("button", { name: slotButton }).first().click();
  await page.getByLabel("Nombre").fill("Clienta Enlace E2E");
  await page.getByLabel("Celular (WhatsApp)").fill("987 222 999");
  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await page.getByRole("link", { name: "Gestionar mi cita" }).click();

  // The link is signed: 66 base64url characters.
  await expect(page).toHaveURL(/\/cita\/[A-Za-z0-9_-]{66}$/);
  await expect(page.getByText("Tu cita está confirmada")).toBeVisible();

  await page.getByRole("button", { name: "Cambiar fecha u hora" }).click();
  await page.getByRole("button", { name: slotButton }).last().click();
  await page.getByRole("button", { name: "Confirmar cambio" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Listo: tu cita ahora es el" })).toBeVisible();

  await page.getByRole("button", { name: "Cancelar cita" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sí, cancelar" }).click();
  await expect(page.getByText("Esta cita fue cancelada")).toBeVisible();

  // An altered link finds nothing.
  const url = page.url();
  await page.goto(url.slice(0, -1) + (url.endsWith("A") ? "B" : "A"));
  await expect(page.getByRole("heading", { name: "Enlace no válido", level: 1 })).toBeVisible();
});
